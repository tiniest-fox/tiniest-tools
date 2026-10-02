import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { after, before, describe, it } from 'node:test'
import { loadExperiment } from '../src/experiment/load.ts'
import { runTake } from '../src/experiment/run.ts'
import { EXPERIMENT, repoWith, sink } from './support.ts'

const SECRET = 'sk-test-0123456789abcdef'
const KEY = 'STILLROOM_TEST_KEY'
/** A secret that URL-encoding changes, as a base64 key would be. */
const PROBE = 'ab+cd/ef==:gh'
const PROBE_KEY = 'STILLROOM_TEST_PROBE'

/** What the server was sent, in order. */
const seen: { url: string; auth: string; body: unknown }[] = []
/** How many more times `/flaky` answers 429 before it answers. */
let flaky = 0

/**
 * Answers every call with what it was sent, the key included, so a test can show stillroom
 * masks a secret a server echoes back. `/flaky` is busy until `flaky` runs out; `/bad` refuses.
 */
const server = http.createServer((req, res) => {
  let text = ''
  req.on('data', (c: Buffer) => (text += c.toString('utf8')))
  req.on('end', () => {
    const body: unknown = text === '' ? null : JSON.parse(text)
    const url = req.url ?? ''
    seen.push({ url, auth: req.headers.authorization ?? '', body })
    if (url.startsWith('/flaky') && flaky > 0) {
      flaky--
      res.writeHead(429, { 'retry-after': '0' }).end('busy')
      return
    }
    // The url quoted as a server would: with its percent-escapes lowered, to show case is no hiding place.
    const quoted = url.replace(/%[0-9A-F]{2}/g, (e) => e.toLowerCase())
    if (url.startsWith('/echo') && url.includes('busy') && flaky > 0) {
      flaky--
      res.writeHead(429, { 'retry-after': '0' }).end(`busy: ${quoted}`)
      return
    }
    if (url.startsWith('/echo') && url.includes('refuse')) {
      res.writeHead(404, { 'content-type': 'application/json' }).end(JSON.stringify({ quoted }))
      return
    }
    if (url.startsWith('/bad')) {
      res.writeHead(400, { 'content-type': 'application/json' }).end('{"error":"no"}')
      return
    }
    res
      .writeHead(200, { 'content-type': 'application/json' })
      .end(JSON.stringify({ got: body, url, auth: req.headers.authorization }))
  })
})
let base = ''

before(async () => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address: AddressInfo | string | null = server.address()
  assert.ok(typeof address === 'object' && address !== null)
  base = `http://127.0.0.1:${address.port}`
  process.env[KEY] = SECRET
  process.env[PROBE_KEY] = PROBE
})
after(() => {
  server.close()
  delete process.env[KEY]
  delete process.env[PROBE_KEY]
})

const ROWS = [
  { id: 'a', code: 'say "hi"\n', n: 1, meta: { tags: ['x', 'y'] } },
  { id: 'b', code: '{"not": spliced}', n: 2, meta: { tags: [] } },
]

const PIPELINE = `inputs:
  rows: inputs/rows.jsonl
steps:
  - call: request.yaml
    reads: rows
    writes: calls
`

const request = (url: string, extra = ''): string => `url: ${base}${url}
headers:
  Authorization: Bearer {{env.${KEY}}}
${extra}body:
  code: '{{code}}'
  n: '{{n}}'
  tags: '{{meta.tags}}'
  note: 'row {{id}}'
`

function experiment(takes: Record<string, string>): string {
  const files: Record<string, string> = { ...EXPERIMENT }
  for (const [take, req] of Object.entries(takes)) {
    files[`mite/score/${take}/take.yaml`] = 'label: calls\n'
    files[`mite/score/${take}/pipeline.yaml`] = PIPELINE
    files[`mite/score/${take}/request.yaml`] = req
    files[`mite/score/${take}/inputs/rows.jsonl`] = ROWS.map((r) => JSON.stringify(r)).join('\n')
  }
  return repoWith(files)
}

const at = (take: string) => ({ experiment: 'mite', phase: 'score', take })
const quiet = () => ({ stdout: sink().stream, stderr: sink().stream })

const calls = (root: string, take: string): Record<string, unknown>[] =>
  fs
    .readFileSync(path.join(root, '.experiments/mite/score', take, 'exhibits/calls.jsonl'), 'utf8')
    .trim()
    .split('\n')
    .map((l) => {
      const value: unknown = JSON.parse(l)
      assert.ok(typeof value === 'object' && value !== null && !Array.isArray(value))
      return Object.fromEntries(Object.entries(value))
    })

/** Every file under `dir` whose contents hold `text`. */
function holding(dir: string, text: string): string[] {
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => path.join(e.parentPath, e.name))
    .filter((f) => fs.readFileSync(f, 'utf8').includes(text))
}

describe('call', () => {
  it('sends each row as a structured body, logs every call, reuses the cache across takes, and writes no secret', async () => {
    const root = experiment({ 'take-1': request('/judge'), 'take-2': request('/judge') })
    seen.length = 0
    const first = await runTake({ root, at: at('take-1'), ...quiet() })
    assert.equal(first.record.exit, 0)
    // Whole values arrive as the row's values, quotes and all; text inside a string is text.
    // Sent in parallel, so in either order.
    const sent = seen.map((s) => JSON.stringify(s.body)).toSorted()
    assert.deepEqual(sent, [
      JSON.stringify({ code: 'say "hi"\n', n: 1, tags: ['x', 'y'], note: 'row a' }),
      JSON.stringify({ code: '{"not": spliced}', n: 2, tags: [], note: 'row b' }),
    ])
    assert.ok(seen.every((s) => s.auth === `Bearer ${SECRET}`))
    const log = calls(root, 'take-1')
    const one = log.at(0)
    assert.ok(one !== undefined)
    assert.deepEqual(
      log.map((c) => [c['_from'], c['url'], c['status'], c['cached']]),
      [
        [1, `${base}/judge`, 200, false],
        [2, `${base}/judge`, 200, false],
      ],
    )
    assert.deepEqual(one['body'], {
      code: 'say "hi"\n',
      n: 1,
      tags: ['x', 'y'],
      note: 'row a',
    })
    // The server echoed the key back; the log has the placeholder instead.
    assert.deepEqual(one['response'], {
      got: { code: 'say "hi"\n', n: 1, tags: ['x', 'y'], note: 'row a' },
      url: '/judge',
      auth: `Bearer {{env.${KEY}}}`,
    })
    assert.equal(typeof one['ms'], 'number')

    // Another take sending the same requests is answered from the experiment's cache.
    seen.length = 0
    const second = await runTake({ root, at: at('take-2'), ...quiet() })
    assert.equal(second.record.exit, 0)
    assert.equal(seen.length, 0)
    assert.deepEqual(
      calls(root, 'take-2').map((c) => c['cached']),
      [true, true],
    )
    assert.deepEqual(holding(path.join(root, '.experiments'), SECRET), [])
  })

  it('writes no form of a secret the url carries encoded, when a server echoes the url back', async () => {
    const probe = (
      query: string,
    ): string => `url: ${base}/echo/{{id}}?key={{env.${PROBE_KEY}}}&${query}
headers:
  X-Probe: '{{env.${PROBE_KEY}}}'
body:
  id: '{{id}}'
`
    const root = experiment({ 'take-1': probe('busy=1'), 'take-2': probe('refuse=1') })
    flaky = 1
    seen.length = 0
    const ok = await runTake({ root, at: at('take-1'), ...quiet() })
    assert.equal(ok.record.exit, 0)
    // The secret really was sent encoded, so the echo had it to give back.
    assert.ok(seen.some((s) => s.url.includes(encodeURIComponent(PROBE))))
    await runTake({ root, at: at('take-2'), ...quiet() })
    const refused = calls(root, 'take-2')
    assert.match(
      String(refused[0]?.['_error']),
      /HTTP 404: .*key=\{\{env\.STILLROOM_TEST_PROBE\}\}/,
    )
    assert.match(
      fs.readFileSync(path.join(root, '.experiments/mite/score/take-1/runs/1/stderr.log'), 'utf8'),
      /calls: row \d: HTTP 429: "busy: .*key=\{\{env\.STILLROOM_TEST_PROBE\}\}/,
    )
    const encoded = encodeURIComponent(PROBE)
    for (const form of [
      PROBE,
      encoded,
      encoded.toLowerCase(),
      JSON.stringify(PROBE).slice(1, -1),
    ]) {
      assert.deepEqual(holding(path.join(root, '.experiments'), form), [], form)
    }
  })

  it('retries a busy server, makes a refused call an error row, and never caches a failure', async () => {
    const root = experiment({ 'take-1': request('/flaky'), 'take-2': request('/bad') })
    flaky = 2
    const err = sink()
    const busy = await runTake({
      root,
      at: at('take-1'),
      stdout: sink().stream,
      stderr: err.stream,
    })
    assert.equal(busy.record.exit, 0)
    assert.deepEqual(
      calls(root, 'take-1').map((c) => c['status']),
      [200, 200],
    )
    assert.match(err.text(), /^calls: row \d: HTTP 429: "busy"; sending again in 0s$/m)

    seen.length = 0
    await runTake({ root, at: at('take-2'), ...quiet() })
    const bad = calls(root, 'take-2')
    assert.deepEqual(
      bad.map((c) => [c['id'], c['_from'], c['_error']]),
      [
        ['a', 1, 'HTTP 400: {"error":"no"}'],
        ['b', 2, 'HTTP 400: {"error":"no"}'],
      ],
    )
    // A 400 is not worth sending again in the same run, and is sent again on the next.
    assert.equal(seen.length, 2)
    fs.writeFileSync(path.join(root, '.experiments/mite/score/take-2/helper.mjs'), '// re-run\n')
    await runTake({ root, at: at('take-2'), ...quiet() })
    assert.equal(seen.length, 4)
  })

  it('sends every time with cache: none, and makes a row missing a placeholder an error row', async () => {
    const root = experiment({
      'take-1': request('/judge', 'cache: none\n'),
      'take-2': request('/judge/{{missing}}'),
    })
    seen.length = 0
    await runTake({ root, at: at('take-1'), ...quiet() })
    fs.writeFileSync(path.join(root, '.experiments/mite/score/take-1/helper.mjs'), '// re-run\n')
    await runTake({ root, at: at('take-1'), ...quiet() })
    assert.equal(seen.length, 4)
    assert.deepEqual(
      calls(root, 'take-1').map((c) => c['cached']),
      [false, false],
    )

    await runTake({ root, at: at('take-2'), ...quiet() })
    assert.deepEqual(
      calls(root, 'take-2').map((c) => c['_error']),
      ['the row has no missing', 'the row has no missing'],
    )
  })

  it('fails the step before sending anything when a secret it names is not set', async () => {
    const root = experiment({
      'take-1': request('/judge').replace(`env.${KEY}`, 'env.STILLROOM_TEST_UNSET'),
    })
    seen.length = 0
    const result = await runTake({ root, at: at('take-1'), ...quiet() })
    assert.equal(result.record.exit, 1)
    assert.equal(seen.length, 0)
    assert.match(JSON.stringify(result.record.steps), /env.STILLROOM_TEST_UNSET is not set/)
  })

  it('copies the columns a step keeps into its call log, from the cache too, and refuses one the log has', async () => {
    const root = experiment({ 'take-1': request('/judge'), 'take-2': request('/judge') })
    const kept = PIPELINE.replace('writes: calls\n', 'writes: calls\n    keep: [id, absent]\n')
    for (const take of ['take-1', 'take-2']) {
      fs.writeFileSync(path.join(root, '.experiments/mite/score', take, 'pipeline.yaml'), kept)
    }
    for (const take of ['take-1', 'take-2']) {
      // oxlint-disable-next-line eslint/no-await-in-loop
      await runTake({ root, at: at(take), ...quiet() })
      assert.deepEqual(
        calls(root, take).map((c) => [c['_from'], c['id'], c['absent'], c['cached']]),
        [
          [1, 'a', null, take === 'take-2'],
          [2, 'b', null, take === 'take-2'],
        ],
      )
    }
    fs.writeFileSync(
      path.join(root, '.experiments/mite/score/take-1/pipeline.yaml'),
      PIPELINE.replace('writes: calls\n', 'writes: calls\n    keep: [id, status]\n'),
    )
    const { problems } = loadExperiment(path.join(root, '.experiments/mite'), 'mite')
    assert.ok(
      problems.some(
        (p) =>
          p.message ===
          'steps.0.keep: status is a call log column already; rename it in the step before',
      ),
    )
  })

  it('refuses a request file check cannot use, naming the key', () => {
    const root = experiment({ 'take-1': `url: ${base}/judge\ncache: forever\nheader: {}\n` })
    const { problems } = loadExperiment(path.join(root, '.experiments/mite'), 'mite')
    const said = problems.map((p) => p.message).join('\n')
    assert.match(said, /steps\.0\.call: request\.yaml: cache: cache is none, or a lifetime/)
    assert.match(said, /request\.yaml: .*header/)
  })
})
