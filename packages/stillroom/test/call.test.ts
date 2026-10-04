import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { after, before, describe, it } from 'node:test'
import { checkExperiment } from '../src/experiment/check.ts'
import { loadExperiment } from '../src/experiment/load.ts'
import { runTake } from '../src/experiment/run.ts'
import { runLogOf } from '../src/serve/log.ts'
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
    if ((url.startsWith('/flaky') || url.startsWith('/tokens')) && flaky > 0) {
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
    // `/tokens` answers with its token counts where an API keeps them: the row's n, times 100.
    const n = typeof body === 'object' && body !== null && 'n' in body ? Number(body.n) : 0
    const usage = url.startsWith('/tokens')
      ? { usage: { input_tokens: n * 100, output_tokens: 7 } }
      : {}
    res
      .writeHead(200, { 'content-type': 'application/json' })
      .end(JSON.stringify({ got: body, url, auth: req.headers.authorization, ...usage }))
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
    files[`mite/score/${take}/take.yaml`] = 'created: 2026-10-01T00:00:00.000Z\n'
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
    const refused = calls(root, 'take-2').at(0)
    assert.ok(refused !== undefined)
    assert.equal(refused['_error'], 'HTTP 404')
    assert.match(JSON.stringify(refused['response']), /key=\{\{env\.STILLROOM_TEST_PROBE\}\}/)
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
    // The status is a column a lens can filter on, and what the server said is its response.
    assert.deepEqual(
      bad.map((c) => [c['id'], c['_from'], c['_error'], c['status'], c['response']]),
      [
        ['a', 1, 'HTTP 400', 400, { error: 'no' }],
        ['b', 2, 'HTTP 400', 400, { error: 'no' }],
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

  it('logs the original call’s ms on a cache hit, and an empty ms for an entry that kept none', async () => {
    const root = experiment({
      'take-1': request('/judge'),
      'take-2': request('/judge'),
      'take-3': request('/judge'),
    })
    await runTake({ root, at: at('take-1'), ...quiet() })
    await runTake({ root, at: at('take-2'), ...quiet() })
    const sent = calls(root, 'take-1').map((c) => c['ms'])
    assert.ok(sent.every((ms) => typeof ms === 'number'))
    assert.deepEqual(
      calls(root, 'take-2').map((c) => [c['cached'], c['ms']]),
      sent.map((ms) => [true, ms]),
    )
    // An entry written before entries kept a time still answers, with no time to give.
    const cache = path.join(root, '.experiments/mite/.responses')
    for (const name of fs.readdirSync(cache)) {
      const file = path.join(cache, name)
      const entry: unknown = JSON.parse(fs.readFileSync(file, 'utf8'))
      assert.ok(typeof entry === 'object' && entry !== null)
      fs.writeFileSync(file, JSON.stringify({ ...entry, ms: undefined }))
    }
    await runTake({ root, at: at('take-3'), ...quiet() })
    assert.deepEqual(
      calls(root, 'take-3').map((c) => [c['cached'], c['ms']]),
      [
        [true, null],
        [true, null],
      ],
    )
  })

  it('sends each row repeat times, one line per send with _repeat, never from the cache or into it', async () => {
    const root = experiment({ 'take-1': request('/judge'), 'take-2': request('/judge') })
    fs.writeFileSync(
      path.join(root, '.experiments/mite/score/take-1/pipeline.yaml'),
      `${PIPELINE}    repeat: 3\n`,
    )
    seen.length = 0
    const run = await runTake({ root, at: at('take-1'), ...quiet() })
    assert.equal(run.record.exit, 0)
    assert.equal(seen.length, 6)
    assert.deepEqual(
      calls(root, 'take-1').map((c) => [c['_from'], c['_repeat'], c['cached'], c['attempts']]),
      [
        [1, 1, false, 1],
        [1, 2, false, 1],
        [1, 3, false, 1],
        [2, 1, false, 1],
        [2, 2, false, 1],
        [2, 3, false, 1],
      ],
    )
    // Nothing was cached, so a take sending each row once sends it.
    seen.length = 0
    await runTake({ root, at: at('take-2'), ...quiet() })
    assert.equal(seen.length, 2)
    assert.ok(calls(root, 'take-2').every((c) => !('_repeat' in c)))
  })

  it('writes a url a row holds as it is, and encodes a value that fills its path', async () => {
    const root = experiment({
      'take-1': request('').replace(`url: ${base}`, "url: '{{whole}}'"),
      'take-2': request('').replace(`url: ${base}`, "url: '{{origin}}/judge/{{id}}'"),
    })
    const rows = [
      { id: 'a/b', whole: `${base}/judge?id=a`, origin: base, code: '', n: 1, meta: { tags: [] } },
    ]
    for (const take of ['take-1', 'take-2']) {
      fs.writeFileSync(
        path.join(root, '.experiments/mite/score', take, 'inputs/rows.jsonl'),
        rows.map((r) => JSON.stringify(r)).join('\n'),
      )
    }
    seen.length = 0
    await runTake({ root, at: at('take-1'), ...quiet() })
    await runTake({ root, at: at('take-2'), ...quiet() })
    assert.deepEqual(
      seen.map((s) => s.url),
      ['/judge?id=a', '/judge/a%2Fb'],
    )
    assert.deepEqual(
      [...calls(root, 'take-1'), ...calls(root, 'take-2')].map((c) => c['url']),
      [`${base}/judge?id=a`, `${base}/judge/a%2Fb`],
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

  it('records how many times each call was sent, and the token counts where the request file says they are', async () => {
    const tokens = 'tokens: {in: usage.input_tokens, out: usage.output_tokens}\n'
    const root = experiment({
      'take-1': request('/tokens', tokens),
      'take-2': request('/tokens', tokens),
      'take-3': request('/judge'),
      'take-4': request('/bad'),
      'take-5': request('/tokens', 'tokens: {in: usage.nowhere}\n'),
    })
    flaky = 1
    await runTake({ root, at: at('take-1'), ...quiet() })
    // One of the two rows met the busy answer and was sent again.
    assert.deepEqual(
      calls(root, 'take-1')
        .map((c) => [c['_from'], c['tokens_in'], c['tokens_out']])
        .toSorted((a, b) => Number(a[0]) - Number(b[0])),
      [
        [1, 100, 7],
        [2, 200, 7],
      ],
    )
    assert.deepEqual(
      calls(root, 'take-1')
        .map((c) => Number(c['attempts']))
        .toSorted((a, b) => a - b),
      [1, 2],
    )
    // Answered from the cache: sent no times, and the counts read from the cached response.
    await runTake({ root, at: at('take-2'), ...quiet() })
    assert.deepEqual(
      calls(root, 'take-2').map((c) => [c['attempts'], c['tokens_in'], c['cached']]),
      [
        [0, 100, true],
        [0, 200, true],
      ],
    )
    // A request that names no token count has no columns for them.
    await runTake({ root, at: at('take-3'), ...quiet() })
    const plain = calls(root, 'take-3')
    assert.deepEqual(
      plain.map((c) => c['attempts']),
      [1, 1],
    )
    assert.ok(plain.every((c) => !('tokens_in' in c) && !('tokens_out' in c)))
    // A refused call is an error row that says how many times it was sent.
    await runTake({ root, at: at('take-4'), ...quiet() })
    assert.deepEqual(
      calls(root, 'take-4').map((c) => [c['_error'], c['attempts']]),
      [
        ['HTTP 400', 1],
        ['HTTP 400', 1],
      ],
    )
    // A path the response does not have is an empty count, and only the named one is a column.
    await runTake({ root, at: at('take-5'), ...quiet() })
    assert.deepEqual(
      calls(root, 'take-5').map((c) => [c['tokens_in'], 'tokens_out' in c]),
      [
        [null, false],
        [null, false],
      ],
    )
  })

  it('refuses a request file check cannot use, naming the key', () => {
    const root = experiment({
      'take-1': `url: ${base}/judge\ncache: forever\nheader: {}\ntokens: {in: "usage[0]"}\n`,
      'take-2': `url: ${base}/judge\ntokens: {}\n`,
    })
    const { problems } = loadExperiment(path.join(root, '.experiments/mite'), 'mite')
    const said = problems.map((p) => p.message).join('\n')
    assert.match(said, /steps\.0\.call: request\.yaml: cache: cache is none, or a lifetime/)
    assert.match(said, /request\.yaml: .*header/)
    assert.match(said, /request\.yaml: tokens\.in: a token count is a dotted path/)
    assert.match(said, /request\.yaml: tokens: tokens names in, out or both/)
  })
})

/** The agent's MCP reads, filed under `inputs/`: one with no time, one that failed. */
const READS = [
  { url: 'mcp://sentry/search_events', body: { q: 'slow' }, status: 'ok', response: [1], ms: 900 },
  {
    url: 'mcp://sentry/get_resource',
    body: { id: 7 },
    status: 'ok',
    response: { id: 7 },
    ms: null,
  },
  { url: 'mcp://sentry/search_issues', body: {}, _error: 'timed out' },
]

/** A take whose script step passes `inputs/reads.jsonl` through as a recorded call log. */
function recordedTake(reads: readonly unknown[]): string {
  return repoWith({
    ...EXPERIMENT,
    'mite/score/take-1/take.yaml': 'created: 2026-10-01T00:00:00.000Z\n',
    'mite/score/take-1/pipeline.yaml': `inputs:
  reads: inputs/reads.jsonl
steps:
  - script: node $STILLROOM_TAKE/pass.mjs
    reads: reads
    writes: mcp_calls
    recorded: true
`,
    'mite/score/take-1/pass.mjs': `let t = ''
process.stdin.on('data', (c) => (t += c))
process.stdin.on('end', () => {
  for (const row of JSON.parse(t).inputs.reads.rows) console.log(JSON.stringify(row))
})
`,
    'mite/score/take-1/inputs/reads.jsonl': reads.map((r) => JSON.stringify(r)).join('\n'),
  })
}

describe('a recorded call log', () => {
  it('passes the agent’s reads through, and draws them as calls marked recorded', async () => {
    const root = recordedTake(READS)
    const run = await runTake({ root, at: at('take-1'), ...quiet() })
    assert.equal(run.record.exit, 0)
    assert.equal(run.record.steps?.at(0)?.recorded, true)
    const take = path.join(root, '.experiments/mite/score/take-1')
    const segment = runLogOf(take, 1).segments.at(0)
    assert.ok(segment !== undefined)
    assert.equal(segment.recorded, true)
    assert.deepEqual(segment.lines, [])
    const c = segment.calls
    assert.ok(c !== null)
    assert.deepEqual([c.calls, c.cached, c.errors, c.status, c.msEmpty], [3, 0, 1, { ok: 2 }, 1])
    assert.equal(c.ms?.max, 900)
    const problems = checkExperiment(path.join(root, '.experiments/mite'), 'mite').problems
    assert.deepEqual(
      problems.filter((p) => p.message.includes('recorded')),
      [],
    )
  })

  it('fails the step on a line that is not a call, and check names a malformed line on file', async () => {
    const root = recordedTake([READS[0], { url: 'mcp://sentry/x', ms: 'slow', response: 1 }])
    const run = await runTake({ root, at: at('take-1'), ...quiet() })
    assert.equal(run.record.exit, 1)
    assert.equal(
      run.record.steps?.at(0)?.error,
      'a recorded call log\'s line 2 ms is milliseconds, or null, not "slow"',
    )

    const exhibit = path.join(root, '.experiments/mite/score/take-1/exhibits/mcp_calls.jsonl')
    fs.mkdirSync(path.dirname(exhibit), { recursive: true })
    fs.writeFileSync(exhibit, `${JSON.stringify(READS[0])}\n{"body": {}}\n`)
    const problems = checkExperiment(path.join(root, '.experiments/mite'), 'mite').problems
    assert.deepEqual(
      problems
        .filter((p) => p.where?.endsWith('mcp_calls.jsonl') === true)
        .map((p) => [p.level, p.message]),
      [['error', 'a recorded call log: line 2 has no url, which says what was called']],
    )
  })

  it('refuses recorded on anything but true', () => {
    const root = recordedTake(READS)
    const file = path.join(root, '.experiments/mite/score/take-1/pipeline.yaml')
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('recorded: true', 'recorded: yes'))
    const problems = loadExperiment(path.join(root, '.experiments/mite'), 'mite').problems
    assert.ok(problems.some((p) => p.message.includes('recorded is true, or left out')))
  })
})
