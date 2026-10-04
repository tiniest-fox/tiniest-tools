import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { after, before, describe, it } from 'node:test'
import { hashText } from '../src/experiment/hash.ts'
import { profilesOf } from '../src/exhibit/profile.ts'
import { loadExperiment } from '../src/experiment/load.ts'
import type { TakeView } from '../src/experiment/model.ts'
import { PAGE_DIST } from '../src/lib/paths.ts'
import { changesOf, fileDiffOf } from '../src/serve/changes.ts'
import { highlightedOf } from '../src/serve/file.ts'
import { callSummaryOf, runLogOf } from '../src/serve/log.ts'
import { createServer } from '../src/serve/server.ts'
import { EXPERIMENT, repoWith, snapshot } from './support.ts'

const CALLS = [
  {
    _from: 1,
    id: 'a',
    url: 'https://example.com',
    body: { id: 'a' },
    status: 200,
    response: { usage: { input_tokens: 100, output_tokens: 7 } },
    cached: false,
    ms: 120,
    attempts: 2,
    tokens_in: 100,
    tokens_out: 7,
  },
  {
    _from: 2,
    id: 'b',
    url: 'https://example.com',
    body: { id: 'b' },
    status: 200,
    response: { usage: { input_tokens: 200, output_tokens: 9 } },
    cached: true,
    ms: 1,
    attempts: 0,
    tokens_in: 200,
    tokens_out: 9,
  },
]
const CALL_LOG = `${CALLS.map((c) => JSON.stringify(c)).join('\n')}\n`

const PIPELINE = `inputs:
  rows: inputs/rows.jsonl
steps:
  - script: node $STILLROOM_TAKE/prepare.mjs
    reads: rows
    writes: prepared
  - call: request.yaml
    reads: prepared
    writes: calls
  - script: node $STILLROOM_TAKE/parse.mjs
    reads: calls
    writes: judgments
`

const step = (
  writes: string,
  kind: string,
  outcome: string,
  made: number | null,
  more: Record<string, unknown> = {},
) => ({
  writes,
  kind,
  outcome,
  fingerprint: 'f',
  inputs: { [kind === 'call' ? 'prepared' : writes === 'prepared' ? 'rows' : 'calls']: 'h' },
  made,
  output: writes === 'calls' ? hashText(CALL_LOG) : 'o',
  rows: 2,
  errors: 0,
  ...more,
})

const run = (steps: unknown[]) =>
  JSON.stringify({
    command: 'stillroom run mite/score/take-1',
    commit: null,
    started: '2026-10-01T10:00:00.000Z',
    finished: '2026-10-01T10:00:05.000Z',
    exit: 0,
    signal: null,
    steps,
  })

const STDERR = `loading the pipeline
prepared: reading 2 rows
calls: row 1: HTTP 429: "busy"; sending again in 1s
judgments: file:///x/parse.mjs:3
judgments:   throw new Error('bad')
judgments:   ^
judgments:
judgments: Error: bad
judgments:     at file:///x/parse.mjs:3:9
judgments:     at ModuleJob.run (node:internal/modules/esm/module_job:569:25)
`

const PARSE = 'const a = 1\nconst b = 2\nconst c = 3\nconst d = 4\nconst e = 5\n'

/** Two judge takes: take-2 changes parse.mjs, drops kit.md and adds new.md; take-3 is take-2 again. */
const JUDGE = {
  ...EXPERIMENT,
  'mite/score/take-1/take.yaml': 'created: 2026-10-01T00:00:00Z\nintent: judge\n',
  'mite/score/take-1/pipeline.yaml': PIPELINE,
  'mite/score/take-1/request.yaml':
    'url: https://example.com\ntokens: {in: usage.input_tokens, out: usage.output_tokens}\nbody: {id: "{{id}}"}\n',
  'mite/score/take-1/prepare.mjs': '// prepare\n',
  'mite/score/take-1/parse.mjs': PARSE,
  'mite/score/take-1/inputs/rows.jsonl': '{"id": "a"}\n{"id": "b"}\n',
  'mite/score/take-1/inputs/kit.md': '# The kit\n',
  'mite/score/take-1/notes.jsonl': '{"at":"2026-10-01T00:00:00Z","run":1,"text":"one"}\n',
  'mite/score/take-1/exhibits/calls.jsonl': CALL_LOG,
  'mite/score/take-1/runs/1/run.json': run([
    step('prepared', 'script', 'ran', 1),
    step('calls', 'call', 'ran', 1),
    step('judgments', 'script', 'failed', null, { error: 'exited 1', rows: null }),
  ]),
  'mite/score/take-1/runs/1/stderr.log': STDERR,
  'mite/score/take-1/runs/1/stdout.log':
    'prepared   ran · 2 rows\ncalls      ran · 2 rows\njudgments  failed: exited 1\n',
  'mite/score/take-1/runs/2/run.json': run([
    step('prepared', 'script', 'reused', 1),
    step('calls', 'call', 'reused', 1),
    step('judgments', 'script', 'ran', 2),
  ]),
  'mite/score/take-1/runs/2/stdout.log':
    'prepared   reused from run 1\ncalls      reused from run 1\njudgments  ran · 2 rows\n',
  'mite/score/take-2/take.yaml':
    'created: 2026-10-02T00:00:00Z\nfrom: score/take-1\nintent: judge again\n',
  'mite/score/take-2/pipeline.yaml': PIPELINE,
  'mite/score/take-2/request.yaml':
    'url: https://example.com\ntokens: {in: usage.input_tokens, out: usage.output_tokens}\nbody: {id: "{{id}}"}\n',
  'mite/score/take-2/prepare.mjs': '// prepare\n',
  'mite/score/take-2/parse.mjs': PARSE.replace('const c = 3', 'const c = 30').concat(
    'const f = 6\n',
  ),
  'mite/score/take-2/inputs/rows.jsonl': '{"id": "a"}\n{"id": "b"}\n',
  'mite/score/take-2/inputs/new.md': 'one\ntwo\n',
  'mite/score/take-2/notes.jsonl': '{"at":"2026-10-02T00:00:00Z","run":null,"text":"two"}\n',
}

const TAKE_3 = Object.fromEntries(
  Object.entries(JUDGE)
    .filter(([k]) => k.startsWith('mite/score/take-2/'))
    .map(([k, v]) => [
      k.replace('take-2', 'take-3'),
      k.endsWith('take.yaml')
        ? 'created: 2026-10-03T00:00:00Z\nfrom: score/take-2\nintent: the same\n'
        : k.endsWith('notes.jsonl')
          ? '{"at":"2026-10-03T00:00:00Z","run":null,"text":"notes differ, and are not counted"}\n'
          : v,
    ]),
)

describe('the Bench routes', () => {
  const root = repoWith({ ...JUDGE, ...TAKE_3 })
  const dir = path.join(root, '.experiments/mite')
  const server = createServer({ dir, name: 'mite', pageDir: PAGE_DIST })
  let base = ''
  before(async () => {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const address: AddressInfo | string | null = server.address()
    base = `http://127.0.0.1:${typeof address === 'object' && address !== null ? address.port : 0}`
  })
  after(() => server.close())

  const view = () => loadExperiment(dir, 'mite').view
  const takeAt = (address: string): TakeView => {
    const found = view()
      .phases.flatMap((p) => p.takes)
      .find((t) => t.path === address)
    assert.ok(found !== undefined, address)
    return found
  }

  /**
   * What a route answers, checked against the function it is drawn from: the assertions below
   * are made on the function's typed value, and this shows the route sends exactly that.
   */
  async function served<T>(url: string, value: T): Promise<T> {
    const res = await fetch(base + url)
    assert.equal(res.status, 200, url)
    assert.deepEqual(await res.json(), JSON.parse(JSON.stringify(value)))
    return value
  }

  it('changes nothing, and refuses a file that is not the take’s own', async () => {
    const was = snapshot(root)
    const routes = [
      '/api/profile?take=label/take-1&exhibit=stories.csv',
      '/api/profile?take=score/take-1&exhibit=calls.jsonl',
      '/api/profile?take=score/take-1&input=rows.jsonl',
      '/api/file?take=score/take-1&file=parse.mjs',
      '/api/file?take=score/take-1&file=take.yaml',
      '/api/file?take=score/take-1&file=../take-2/parse.mjs',
      '/api/changes?take=score/take-2',
      '/api/diff?take=score/take-2&since=score/take-1&file=parse.mjs',
      '/api/diff?take=score/take-2&since=score/take-1&file=notes.jsonl',
      '/api/diff?take=score/take-2&since=score/nope&file=parse.mjs',
      '/api/log?take=score/take-1&run=1',
      '/api/log?take=score/take-1&run=9',
    ]
    const statuses = await Promise.all(routes.map(async (r) => (await fetch(base + r)).status))
    assert.deepEqual(statuses, [200, 200, 200, 200, 404, 404, 200, 200, 404, 404, 200, 404])
    assert.deepEqual(snapshot(root), was)
  })

  it('profiles every column of a table over every row', async () => {
    const p = await served(
      '/api/profile?take=label/take-1&exhibit=stories.csv',
      profilesOf(path.join(dir, 'label/take-1/exhibits/stories.csv'), 'csv'),
    )
    assert.equal(p.total, 3)
    assert.deepEqual(
      p.columns.map((c) => [c.col, c.kind, c.empty]),
      [
        ['story', 'category', 0],
        ['readers', 'number', 0],
        ['note', 'category', 1],
      ],
    )
    const readers = p.columns[1]
    assert.ok(readers?.kind === 'number')
    assert.deepEqual([readers.spread.min, readers.spread.max, readers.spread.mean], [1, 5, 3])
    const calls = await served(
      '/api/profile?take=score/take-1&exhibit=calls.jsonl',
      profilesOf(path.join(dir, 'score/take-1/exhibits/calls.jsonl'), 'jsonl'),
    )
    assert.deepEqual(
      calls.columns.map((c) => [c.col, c.kind]),
      [
        ['_from', 'number'],
        ['id', 'category'],
        ['url', 'category'],
        ['body', 'nested'],
        ['status', 'number'],
        ['response', 'nested'],
        ['cached', 'bool'],
        ['ms', 'number'],
        ['attempts', 'number'],
        ['tokens_in', 'number'],
        ['tokens_out', 'number'],
      ],
    )
  })

  it('sends a file of the take as lines of runs', async () => {
    const f = await served(
      '/api/file?take=score/take-1&file=parse.mjs',
      highlightedOf(path.join(dir, 'score/take-1/parse.mjs'), 'parse.mjs'),
    )
    assert.equal(f.path, 'parse.mjs')
    assert.equal(f.lines.length, 5)
    // Coloured by the kit's highlighter, each run with its hue.
    assert.deepEqual(f.lines[0], [
      { text: 'const', hue: 'keyword' },
      { text: ' ', hue: null },
      { text: 'a', hue: 'constant' },
      { text: ' ', hue: null },
      { text: '=', hue: 'keyword' },
      { text: ' ', hue: null },
      { text: '1', hue: 'constant' },
    ])
    assert.equal(f.cut, null)
  })

  it('counts each change since another take the same as the diff it opens, and = for a take with the same files', async () => {
    const take3 = takeAt('score/take-3')
    const take1 = takeAt('score/take-1')
    const changes = await served('/api/changes?take=score/take-3', changesOf(dir, view(), take3))
    assert.equal(changes.baseline, 'score/take-2')
    assert.deepEqual(
      changes.since.map((s) => [s.take, s.added, s.removed, s.same]),
      [
        ['score/take-1', 4, 2, false],
        ['score/take-2', 0, 0, true],
      ],
    )
    const since1 = changes.since[0]
    assert.ok(since1 !== undefined)
    assert.deepEqual(since1.files, {
      'pipeline.yaml': { status: 'same', added: 0, removed: 0 },
      'inputs/rows.jsonl': { status: 'same', added: 0, removed: 0 },
      'inputs/kit.md': { status: 'removed', added: 0, removed: 1 },
      'prepare.mjs': { status: 'same', added: 0, removed: 0 },
      'request.yaml': { status: 'same', added: 0, removed: 0 },
      'parse.mjs': { status: 'changed', added: 2, removed: 1 },
      'inputs/new.md': { status: 'added', added: 2, removed: 0 },
    })
    for (const [file, change] of Object.entries(since1.files)) {
      // oxlint-disable-next-line eslint/no-await-in-loop
      const d = await served(
        `/api/diff?take=score/take-3&since=score/take-1&file=${encodeURIComponent(file)}`,
        fileDiffOf(dir, take3, take1, file),
      )
      assert.deepEqual(
        [d.status, d.added, d.removed],
        [change.status, change.added, change.removed],
      )
      const lines = d.hunks.flat()
      assert.equal(lines.filter((l) => l.kind === 'add').length, d.added)
      assert.equal(lines.filter((l) => l.kind === 'del').length, d.removed)
    }
    const parse = fileDiffOf(dir, take3, take1, 'parse.mjs')
    assert.deepEqual(parse.hunks, [
      [
        { kind: 'same', text: 'const a = 1', old: 1, new: 1 },
        { kind: 'same', text: 'const b = 2', old: 2, new: 2 },
        { kind: 'del', text: 'const c = 3', old: 3, new: null },
        { kind: 'add', text: 'const c = 30', old: null, new: 3 },
        { kind: 'same', text: 'const d = 4', old: 4, new: 4 },
        { kind: 'same', text: 'const e = 5', old: 5, new: 5 },
        { kind: 'add', text: 'const f = 6', old: null, new: 6 },
      ],
    ])
  })

  it('cuts a run’s output into one segment per step, hiding a call step’s lines behind its summary', async () => {
    const take1 = path.join(dir, 'score/take-1')
    const log = await served('/api/log?take=score/take-1&run=1', runLogOf(take1, 1))
    assert.deepEqual(
      log.segments.map((s) => [
        s.step,
        s.outcome,
        s.reads,
        s.lines.map((l) => [l.stream, l.kind, l.text]),
      ]),
      [
        [null, null, [], [['stderr', 'plain', 'loading the pipeline']]],
        [
          'prepared',
          'ran',
          ['rows'],
          [
            ['stderr', 'plain', 'reading 2 rows'],
            ['stdout', 'plain', 'prepared   ran · 2 rows'],
          ],
        ],
        ['calls', 'ran', ['prepared'], []],
        [
          'judgments',
          'failed',
          ['calls'],
          [
            ['stderr', 'where', 'file:///x/parse.mjs:3'],
            ['stderr', 'plain', "  throw new Error('bad')"],
            ['stderr', 'caret', '  ^'],
            ['stderr', 'blank', ''],
            ['stderr', 'error', 'Error: bad'],
            ['stderr', 'frame', '    at file:///x/parse.mjs:3:9'],
            [
              'stderr',
              'internal',
              '    at ModuleJob.run (node:internal/modules/esm/module_job:569:25)',
            ],
            ['stdout', 'plain', 'judgments  failed: exited 1'],
          ],
        ],
      ],
    )
    assert.equal(log.segments[3]?.error, 'exited 1')
    // Each line keeps its number in the stream it came from.
    assert.deepEqual(
      log.segments[1]?.lines.map((l) => [l.stream, l.n]),
      [
        ['stderr', 2],
        ['stdout', 1],
      ],
    )
    const calls = log.segments[2]?.calls
    assert.ok(calls !== null && calls !== undefined)
    assert.deepEqual(
      [calls.calls, calls.cached, calls.errors, calls.status, calls.retried],
      [2, 1, 0, { 200: 2 }, [1]],
    )
    assert.deepEqual(calls.ms?.total, 120)
    assert.deepEqual(
      [calls.tokensIn?.min, calls.tokensIn?.max, calls.tokensIn?.total, calls.tokensOut?.total],
      [100, 200, 300, 16],
    )
    // Run 2 reused the call log run 1 made: its call step has the margin and no blocks.
    const second = await served('/api/log?take=score/take-1&run=2', runLogOf(take1, 2))
    assert.deepEqual(
      second.segments.map((s) => [s.step, s.made, s.calls === null]),
      [
        ['prepared', 1, true],
        ['calls', 1, true],
        ['judgments', 2, true],
      ],
    )
  })
})

describe('a take’s counts', () => {
  const root = repoWith({ ...JUDGE, ...TAKE_3 })
  const dir = path.join(root, '.experiments/mite')

  it('counts each table exhibit’s rows and each lens’s, and numbers each exhibit by its step', async () => {
    const server = createServer({ dir, name: 'mite', pageDir: PAGE_DIST })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    const port = typeof address === 'object' && address !== null ? address.port : 0
    try {
      // Typed here: highlight.js brings the DOM lib, whose json() is any rather than unknown.
      const label: unknown = await (
        await fetch(`http://127.0.0.1:${port}/api/counts?take=label/take-1`)
      ).json()
      assert.deepEqual(label, { 'stories.csv': { rows: 3, lenses: { big: 2 } } })
      const score: unknown = await (
        await fetch(`http://127.0.0.1:${port}/api/counts?take=score/take-1`)
      ).json()
      assert.deepEqual(score, { 'calls.jsonl': { rows: 2, lenses: {} } })
    } finally {
      server.close()
    }
    const take = loadExperiment(dir, 'mite')
      .view.phases.flatMap((p) => p.takes)
      .find((t) => t.path === 'score/take-1')
    assert.deepEqual(
      take?.exhibits.map((e) => [e.name, e.step]),
      [['calls.jsonl', 2]],
    )
  })
})

describe('a call summary', () => {
  it('reads token counts from each response for a log written before the columns were, and says retries are unknown', () => {
    const old = CALLS.map(({ attempts: _a, tokens_in: _i, tokens_out: _o, ...rest }) => rest)
    const s = callSummaryOf(old, { in: 'usage.input_tokens', out: null })
    assert.equal(s.retried, null)
    assert.equal(s.tokensIn?.total, 300)
    assert.equal(s.tokensOut, null)
    assert.equal(callSummaryOf(old, null).tokensIn, null)
  })
})
