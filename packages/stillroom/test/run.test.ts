import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { runTake } from '../src/experiment/run.ts'
import { trialRows } from '../src/experiment/steps.ts'
import { loadExperiment } from '../src/experiment/load.ts'
import { EXPERIMENT, GOLD, repoWith, sink } from './support.ts'

const at = { experiment: 'mite', stage: 'score', take: 'take-1' }
const TAKE = 'mite/score/take-1'

/** A step's command: Node on a script in the take, the way an agent's step is written. */
const node = (script: string): string => `'"${process.execPath}" "$STILLROOM_TAKE/${script}"'`

const NUMBERS = Array.from({ length: 12 }, (_, i) => `{"i":${i + 1}}\n`).join('')

/**
 * A map worker that answers out of order, and on purpose: 3 is an error, 5 crashes the
 * worker, 6 is filtered out and 7 expands to two rows.
 */
const SQUARE = `
import readline from 'node:readline'
for await (const line of readline.createInterface({ input: process.stdin })) {
  const row = JSON.parse(line)
  await new Promise((r) => setTimeout(r, Math.random() * 15))
  if (row.i === 3) { console.log(JSON.stringify({ _error: 'three' })); continue }
  if (row.i === 5) process.exit(7)
  if (row.i === 6) { console.log('[]'); continue }
  if (row.i === 7) { console.log(JSON.stringify([{ i: 7, k: 'a' }, { i: 7, k: 'b' }])); continue }
  console.error('did ' + row.i)
  console.log(JSON.stringify([{ i: row.i, sq: row.i * row.i }]))
}
`

/** A map worker that answers one row and exits 0, so every row after the first finds it gone. */
const ONCE = `
import readline from 'node:readline'
const rl = readline.createInterface({ input: process.stdin })
rl.once('line', (line) => {
  const row = JSON.parse(line)
  process.stdout.write(JSON.stringify([{ i: row.i, sq: row.i * row.i }]) + '\\n', () => process.exit(0))
})
`

/** A map worker that answers every row but 5 and 6, on which it exits 7. */
const TWO_BAD = `
import readline from 'node:readline'
for await (const line of readline.createInterface({ input: process.stdin })) {
  const row = JSON.parse(line)
  if (row.i === 5 || row.i === 6) process.exit(7)
  console.log(JSON.stringify([{ i: row.i, sq: row.i * row.i }]))
}
`

/** A map worker that reads its row and exits 1 without answering. */
const DIE = `
import readline from 'node:readline'
readline.createInterface({ input: process.stdin }).once('line', () => process.exit(1))
`

/** A table step: counts what it was given, and says what type a CSV cell arrived as. */
const COUNT = `
let text = ''
for await (const c of process.stdin) text += c
const { inputs } = JSON.parse(text)
console.error('counting')
console.log(JSON.stringify({
  rows: inputs.squares.rows.length,
  errors: inputs.squares.errors.length,
  readers: inputs.stories.rows[0].readers,
  csv: inputs.stories.path.endsWith('stories.csv'),
}))
`

const PIPELINE = `inputs:
  numbers: inputs/numbers.jsonl
  stories: label/take-1/stories.csv
steps:
  - map: ${node('square.mjs')}
    reads: numbers
    writes: squares
    parallel: 4
  - script: ${node('count.mjs')}
    reads: [squares, stories]
    writes: counts
`

const FILES = {
  ...EXPERIMENT,
  [`${TAKE}/take.yaml`]: 'created: 2026-10-02T00:00:00.000Z\n',
  [`${TAKE}/pipeline.yaml`]: PIPELINE,
  [`${TAKE}/inputs/numbers.jsonl`]: NUMBERS,
  [`${TAKE}/square.mjs`]: SQUARE,
  [`${TAKE}/count.mjs`]: COUNT,
}

const quiet = () => ({ stdout: sink().stream, stderr: sink().stream })

const lines = (root: string, exhibit: string): unknown[] =>
  fs
    .readFileSync(path.join(root, '.experiments', TAKE, 'exhibits', exhibit), 'utf8')
    .trim()
    .split('\n')
    .map((l): unknown => JSON.parse(l))

function record(root: string, n: number): Record<string, unknown> {
  const value: unknown = JSON.parse(
    fs.readFileSync(path.join(root, '.experiments', TAKE, 'runs', String(n), 'run.json'), 'utf8'),
  )
  assert.ok(typeof value === 'object' && value !== null && !Array.isArray(value))
  return Object.fromEntries(Object.entries(value))
}

/** Each step as `<writes> <outcome> <made>`. */
function outcomes(root: string, n: number): string[] {
  const steps = record(root, n)['steps']
  assert.ok(Array.isArray(steps))
  return steps.map((s: unknown) => {
    assert.ok(typeof s === 'object' && s !== null && 'writes' in s && 'outcome' in s && 'made' in s)
    return `${String(s.writes)} ${String(s.outcome)} ${String(s.made)}`
  })
}

describe('run', () => {
  it('maps rows in parallel in input order, keeps failed rows as _error rows, and hands a table step its error rows apart', async () => {
    const root = repoWith(FILES)
    const err = sink()
    const out = sink()
    const result = await runTake({
      root,
      at,
      stdout: out.stream,
      stderr: err.stream,
    })
    assert.equal(result.record.exit, 0)
    assert.deepEqual(lines(root, 'squares.jsonl'), [
      { i: 1, sq: 1, _from: 1 },
      { i: 2, sq: 4, _from: 2 },
      { i: 3, _error: 'three', _from: 3 },
      { i: 4, sq: 16, _from: 4 },
      { i: 5, _error: 'the worker exited 7 on this row', _from: 5 },
      { i: 7, k: 'a', _from: 7 },
      { i: 7, k: 'b', _from: 7 },
      ...[8, 9, 10, 11, 12].map((i) => ({ i, sq: i * i, _from: i })),
    ])
    // The CSV's cells arrive as text, and the error rows are appended after the step's own.
    assert.deepEqual(lines(root, 'counts.jsonl'), [
      { rows: 10, errors: 2, readers: '5', csv: true },
      { i: 3, _error: 'three', _from: 3 },
      { i: 5, _error: 'the worker exited 7 on this row', _from: 5 },
    ])
    assert.deepEqual(outcomes(root, 1), ['squares ran 1', 'counts ran 1'])
    const log = fs.readFileSync(path.join(root, '.experiments', TAKE, 'runs/1/stderr.log'), 'utf8')
    assert.match(log, /^squares: did 1$/m)
    assert.match(log, /^counts: counting$/m)
    assert.match(out.text(), /^squares {2}ran · 10 rows, 2 errors$/m)
  })

  it('reuses every step on a second run with nothing changed, and names the run that made each output', async () => {
    const root = repoWith(FILES)
    await runTake({ root, at, ...quiet() })
    const before = lines(root, 'squares.jsonl')
    const again = await runTake({ root, at, ...quiet() })
    assert.equal(again.record.exit, 0)
    assert.deepEqual(outcomes(root, 2), ['squares reused 1', 'counts reused 1'])
    assert.deepEqual(lines(root, 'squares.jsonl'), before)
  })

  it('re-runs every step when any code file in the take changes', async () => {
    const root = repoWith(FILES)
    await runTake({ root, at, ...quiet() })
    fs.writeFileSync(path.join(root, '.experiments', TAKE, 'helper.mjs'), '// a shared helper\n')
    await runTake({ root, at, ...quiet() })
    assert.deepEqual(outcomes(root, 2), ['squares ran 2', 'counts ran 2'])
    // A note, a lens or the take's own record is not code.
    fs.writeFileSync(path.join(root, '.experiments', TAKE, 'note.md'), 'Squared them.\n')
    await runTake({ root, at, ...quiet() })
    assert.deepEqual(outcomes(root, 3), ['squares reused 2', 'counts reused 2'])
  })

  it('always runs a cache: never step, and reuses the steps after it when its output is the same', async () => {
    const root = repoWith({
      ...FILES,
      [`${TAKE}/pipeline.yaml`]: `steps:
  - script: "cat >/dev/null; echo '{\\"i\\": 2}'"
    writes: source
    cache: never
  - map: ${node('square.mjs')}
    reads: source
    writes: squares
`,
    })
    await runTake({ root, at, ...quiet() })
    await runTake({ root, at, ...quiet() })
    assert.deepEqual(outcomes(root, 2), ['source ran 2', 'squares reused 1'])
    assert.deepEqual(lines(root, 'squares.jsonl'), [{ i: 2, sq: 4, _from: 1 }])
  })

  it('fails a step on a stray stdout line, runs nothing after it, and removes their exhibits and any no step writes', async () => {
    const root = abc()
    const take = path.join(root, '.experiments', TAKE)
    await runTake({ root, at, ...quiet() })
    fs.mkdirSync(path.join(take, 'exhibits'), { recursive: true })
    fs.writeFileSync(path.join(take, 'exhibits/old.csv'), 'a\n1\n')
    fs.writeFileSync(path.join(take, 'b.mjs'), "console.log('warming up')\n")
    const result = await runTake({ root, at, ...quiet() })
    assert.equal(result.record.exit, 1)
    assert.deepEqual(fs.readdirSync(path.join(take, 'exhibits')), ['a.jsonl'])
    // b's change is a change to the take's code, so a runs again too.
    assert.deepEqual(outcomes(root, 2), ['a ran 2', 'b failed null', 'c not run null'])
    const steps = record(root, 2)['steps']
    assert.ok(Array.isArray(steps))
    assert.match(JSON.stringify(steps[1]), /not a JSON object: warming up/)
  })

  it('fails a map step whose workers crash three times in a row without answering', async () => {
    const root = repoWith({
      ...FILES,
      [`${TAKE}/pipeline.yaml`]: PIPELINE.replace(node('square.mjs'), "'exit 1'"),
    })
    const result = await runTake({ root, at, ...quiet() })
    assert.equal(result.record.exit, 1)
    assert.deepEqual(outcomes(root, 1), ['squares failed null', 'counts not run null'])
    assert.match(JSON.stringify(record(root, 1)['steps']), /3 workers in a row exited 1/)
  })

  it('gives every row a real answer from a worker that exits 0 after each one', async () => {
    const once = async (parallel: number): Promise<void> => {
      const root = repoWith({
        ...FILES,
        [`${TAKE}/once.mjs`]: ONCE,
        [`${TAKE}/pipeline.yaml`]: PIPELINE.replace(node('square.mjs'), node('once.mjs')).replace(
          'parallel: 4',
          `parallel: ${parallel}`,
        ),
      })
      const result = await runTake({ root, at, ...quiet() })
      assert.equal(result.record.exit, 0, `parallel: ${parallel}`)
      assert.deepEqual(
        lines(root, 'squares.jsonl'),
        Array.from({ length: 12 }, (_, i) => ({
          i: i + 1,
          sq: (i + 1) ** 2,
          _from: i + 1,
        })),
      )
    }
    // One lane, and four whose workers all end at once: neither may add up to a crash limit.
    await Promise.all([once(1), once(4)])
  })

  it('makes two adjacent rows that crash their workers two error rows, and does not fail the step', async () => {
    const root = repoWith({
      ...FILES,
      [`${TAKE}/two.mjs`]: TWO_BAD,
      [`${TAKE}/pipeline.yaml`]: PIPELINE.replace(node('square.mjs'), node('two.mjs')).replace(
        'parallel: 4',
        'parallel: 1',
      ),
    })
    const result = await runTake({ root, at, ...quiet() })
    assert.equal(result.record.exit, 0)
    const squares = lines(root, 'squares.jsonl')
    assert.deepEqual(squares.slice(4, 6), [
      { i: 5, _error: 'the worker exited 7 on this row', _from: 5 },
      { i: 6, _error: 'the worker exited 7 on this row', _from: 6 },
    ])
    assert.equal(squares.length, 12)
  })

  it('fails a map step whose one worker reads each row and exits 1 three times in a row', async () => {
    const root = repoWith({
      ...FILES,
      [`${TAKE}/die.mjs`]: DIE,
      [`${TAKE}/pipeline.yaml`]: PIPELINE.replace(node('square.mjs'), node('die.mjs')).replace(
        'parallel: 4',
        'parallel: 1',
      ),
    })
    const result = await runTake({ root, at, ...quiet() })
    assert.equal(result.record.exit, 1)
    assert.deepEqual(outcomes(root, 1), ['squares failed null', 'counts not run null'])
    assert.match(JSON.stringify(record(root, 1)['steps']), /3 workers in a row exited 1/)
  })

  it('keeps no dirty flag, and keeps the repository root out of stderr.log', async () => {
    const root = repoWith({
      ...FILES,
      [`${TAKE}/pipeline.yaml`]: `steps:\n  - script: ${node('trace.mjs')}\n    writes: traced\n`,
      [`${TAKE}/trace.mjs`]: `console.error(new Error('boom').stack)
console.error('cwd ' + process.cwd())
console.log('{}')
`,
    })
    const err = sink()
    await runTake({ root, at, stdout: sink().stream, stderr: err.stream })
    const record1 = record(root, 1)
    assert.ok(!('dirty' in record1))
    assert.equal(typeof record1['commit'], 'string')
    const log = fs.readFileSync(path.join(root, '.experiments', TAKE, 'runs/1/stderr.log'), 'utf8')
    assert.ok(!log.includes(root) && !log.includes(fs.realpathSync(root)), log)
    assert.match(log, /^traced: +at \.experiments\/mite\/score\/take-1\/trace\.mjs:1/m)
    assert.match(log, /^traced: cwd \.$/m)
  })

  it('refuses a take with no pipeline, an input that is not there, and a take that does not exist', async () => {
    const root = repoWith({
      ...FILES,
      [`${TAKE}/pipeline.yaml`]: PIPELINE.replace('inputs/numbers', 'inputs/missing'),
    })
    await assert.rejects(runTake({ root, at, ...quiet() }), /no inputs\/missing.jsonl/)
    await assert.rejects(
      runTake({ root, at: { ...at, stage: 'label' }, ...quiet() }),
      /no pipeline.yaml/,
    )
    await assert.rejects(
      runTake({ root, at: { ...at, take: 'nope' }, ...quiet() }),
      /stillroom take/,
    )
  })
})

const script = (name: string): string => `console.log(JSON.stringify({ step: '${name}' }))\n`

/** A take of three script steps, a then b then c, each writing one row. */
function abc(): string {
  const step = (name: string): string => `  - script: ${node(`${name}.mjs`)}\n    writes: ${name}\n`
  return repoWith({
    ...EXPERIMENT,
    [`${TAKE}/take.yaml`]: 'created: 2026-10-01T00:00:00.000Z\n',
    [`${TAKE}/pipeline.yaml`]: `steps:\n${step('a')}${step('b')}${step('c')}`,
    [`${TAKE}/a.mjs`]: script('a'),
    [`${TAKE}/b.mjs`]: script('b'),
    [`${TAKE}/c.mjs`]: script('c'),
  })
}

/** A table step that passes on every row of the one table it reads, and logs nothing. */
const PASS = `let t = ''
for await (const c of process.stdin) t += c
for (const { rows } of Object.values(JSON.parse(t).inputs)) for (const r of rows) console.log(JSON.stringify(r))
`

/** Counts the rows of `numbers` it was given. */
const SIZE = `let t = ''
for await (const c of process.stdin) t += c
console.log(JSON.stringify({ n: JSON.parse(t).inputs.numbers.rows.length }))
`

const scored = (root: string) =>
  loadExperiment(path.join(root, '.experiments/mite'), 'mite').view.stages.at(1)?.takes[0]

/** A trial over a table of three packages and two kinds, the way judge's candidates spread. */
const trial = (rows: number, by: readonly string[], size: number | null = null) =>
  trialRows(
    Array.from({ length: rows }, (_, i) => ({
      i,
      package: ['atelier', 'walkdown', 'stillroom'][i % 3],
      kind: i % 7 === 0 ? 'type' : 'function',
    })),
    { size: size === null ? null : { count: size }, by, seed: 1 },
  )

/** A step record as a run from before run kinds wrote it. */
const step = (writes: string, kind: string, rows: number, of?: number) => ({
  writes,
  kind,
  outcome: 'ran',
  fingerprint: 'f',
  inputs: { candidates: 'h' },
  made: 1,
  output: 'o',
  rows,
  errors: 0,
  ...(of === undefined ? {} : { of }),
})

describe('run kinds', () => {
  it('keeps 10% of the rows, at least one and no more than 25, by default', () => {
    assert.equal(trial(40, []).length, 4)
    assert.equal(trial(5, []).length, 1)
    assert.equal(trial(295, []).length, 25)
    assert.equal(trial(3, [], 10).length, 3)
  })

  it('spreads a trial across every value pair of its by columns, and picks the same rows each time', () => {
    const picked = trial(295, ['package', 'kind'])
    assert.equal(picked.length, 25)
    assert.deepEqual(picked, trial(295, ['package', 'kind']))
    const pairs = new Map<string, number>()
    for (const r of picked) {
      const k = `${String(r['package'])}/${String(r['kind'])}`
      pairs.set(k, (pairs.get(k) ?? 0) + 1)
    }
    // Three packages by two kinds: every pair, as evenly as 25 rows over six allows.
    assert.equal(pairs.size, 6)
    assert.ok(Math.max(...pairs.values()) - Math.min(...pairs.values()) <= 1, String([...pairs]))
    // In the table's own order.
    assert.deepEqual(
      picked.map((r) => r['i']),
      picked.map((r) => r['i']).toSorted((a, b) => Number(a) - Number(b)),
    )
  })

  it('cuts an input for a trial under its own name, and a full run then covers every row', async () => {
    const root = repoWith({
      ...FILES,
      [`${TAKE}/size.mjs`]: SIZE,
      [`${TAKE}/pipeline.yaml`]: `inputs:
  numbers: inputs/numbers.jsonl
rows: numbers
trial: {size: 4, seed: 3}
steps:
  - script: ${node('size.mjs')}
    reads: numbers
    writes: size
`,
    })
    const out = sink()
    const first = await runTake({
      root,
      at,
      kind: 'trial',
      stdout: out.stream,
      stderr: sink().stream,
    })
    assert.equal(first.record.exit, 0)
    assert.equal(first.record.kind, 'trial')
    assert.equal(first.record.command, 'stillroom run mite/score/take-1 --trial')
    assert.match(out.text(), /^numbers +trial · 4 of 12 rows$/m)
    assert.deepEqual(lines(root, 'size.jsonl'), [{ n: 4 }])
    const picked = lines(root, 'numbers.jsonl')
    assert.equal(picked.length, 4)
    assert.equal(scored(root)?.kind, 'trial')
    assert.equal(scored(root)?.cut, '4 of 12 rows of numbers')
    assert.equal(scored(root)?.runs.at(-1)?.kind, 'trial')

    fs.writeFileSync(path.join(root, '.experiments', TAKE, 'helper.mjs'), '// forces a re-run\n')
    await runTake({ root, at, kind: 'trial', ...quiet() })
    assert.deepEqual(outcomes(root, 2), ['numbers ran 2', 'size ran 2'])
    assert.deepEqual(lines(root, 'numbers.jsonl'), picked)

    assert.equal((await runTake({ root, at, ...quiet() })).record.kind, 'full')
    assert.deepEqual(lines(root, 'size.jsonl'), [{ n: 12 }])
    assert.ok(!fs.existsSync(path.join(root, '.experiments', TAKE, 'exhibits/numbers.jsonl')))
    assert.equal(scored(root)?.kind, 'full')
    assert.equal(scored(root)?.cut, null)
  })

  it('leaves no trial exhibit under a full run that is stopped partway', async () => {
    // b says it has started by writing a file, then waits long enough to be stopped.
    const SLOW = `import fs from 'node:fs'
let t = ''
for await (const c of process.stdin) t += c
fs.writeFileSync(process.env.STILLROOM_TAKE + '/started', '')
await new Promise((r) => setTimeout(r, 300))
for (const r of JSON.parse(t).inputs.a.rows) console.log(JSON.stringify(r))
`
    const take = path.join('.experiments', TAKE)
    const root = repoWith({
      ...FILES,
      [`${TAKE}/pass.mjs`]: PASS,
      [`${TAKE}/slow.mjs`]: SLOW,
      [`${TAKE}/pipeline.yaml`]: `inputs:
  numbers: inputs/numbers.jsonl
rows: numbers
trial: {size: 4}
steps:
  - {script: ${node('pass.mjs')}, reads: numbers, writes: a}
  - {script: ${node('slow.mjs')}, reads: a, writes: b}
  - {script: ${node('pass.mjs')}, reads: b, writes: c}
`,
    })
    const started = path.join(root, take, 'started')
    assert.equal((await runTake({ root, at, kind: 'trial', ...quiet() })).record.exit, 0)
    assert.deepEqual(
      ['numbers', 'a', 'b', 'c'].map((t) => lines(root, `${t}.jsonl`).length),
      [4, 4, 4, 4],
    )
    fs.rmSync(started)
    const full = runTake({ root, at, ...quiet() })
    while (!fs.existsSync(started)) {
      // oxlint-disable-next-line eslint/no-await-in-loop
      await new Promise((r) => setTimeout(r, 10))
    }
    // What Ctrl-C does: runTake's own handler stops the run and every child.
    process.emit('SIGINT', 'SIGINT')
    const stopped = await full
    assert.equal(stopped.record.signal, 'SIGINT')
    assert.equal(stopped.record.kind, 'full')
    assert.deepEqual(fs.readdirSync(path.join(root, take, 'exhibits')), ['a.jsonl'])
    assert.equal(lines(root, 'a.jsonl').length, 12)
  })

  const LABELLED = {
    ...GOLD,
    [`${TAKE}/take.yaml`]: 'label: pass\ncreated: 2026-10-02T00:00:00.000Z\n',
    [`${TAKE}/pass.mjs`]: PASS,
    [`${TAKE}/inputs/stories.jsonl`]: ['sleep', 'food', 'play', 'walk']
      .map((story) => `${JSON.stringify({ story })}\n`)
      .join(''),
    [`${TAKE}/gold.yaml`]: 'joins:\n  kept.jsonl: {gold: label/gold-1}\n',
    [`${TAKE}/pipeline.yaml`]: `inputs:
  stories: inputs/stories.jsonl
rows: prepared
steps:
  - script: ${node('pass.mjs')}
    reads: stories
    writes: prepared
  - script: ${node('pass.mjs')}
    reads: prepared
    writes: kept
`,
  }

  it('keeps for a labelled run exactly the gold keys the table has, both splits, and re-runs the cut step for a full run', async () => {
    const root = repoWith(LABELLED)
    const run = await runTake({ root, at, kind: 'labelled', ...quiet() })
    assert.equal(run.record.exit, 0)
    // The gold set labels sleep (tune), food (holdout) and rest, which no story is.
    assert.deepEqual(lines(root, 'kept.jsonl'), [{ story: 'sleep' }, { story: 'food' }])
    assert.equal(scored(root)?.cut, '2 of 4 rows of prepared')

    await runTake({ root, at, ...quiet() })
    assert.deepEqual(outcomes(root, 2), ['prepared ran 2', 'kept ran 2'])
    assert.equal(lines(root, 'kept.jsonl').length, 4)
    await runTake({ root, at, ...quiet() })
    assert.deepEqual(outcomes(root, 3), ['prepared reused 2', 'kept reused 2'])
  })

  it('fails a labelled run whose rows table lacks the gold key, naming the column', async () => {
    const root = repoWith({
      ...LABELLED,
      [`${TAKE}/inputs/stories.jsonl`]: '{"name":"sleep"}\n',
    })
    const run = await runTake({ root, at, kind: 'labelled', ...quiet() })
    assert.equal(run.record.exit, 1)
    assert.match(JSON.stringify(run.record.steps), /prepared has no \\"story\\" column/)
    assert.deepEqual(outcomes(root, 1), ['prepared failed null', 'kept not run null'])
  })

  it('refuses a cut run with no rows table, or a labelled run with no gold set', async () => {
    const root = repoWith(LABELLED)
    fs.writeFileSync(
      path.join(root, '.experiments', TAKE, 'pipeline.yaml'),
      LABELLED[`${TAKE}/pipeline.yaml`].replace('rows: prepared\n', ''),
    )
    await assert.rejects(runTake({ root, at, kind: 'trial', ...quiet() }), /names in rows/)
    fs.rmSync(path.join(root, '.experiments', TAKE, 'gold.yaml'))
    fs.writeFileSync(
      path.join(root, '.experiments', TAKE, 'pipeline.yaml'),
      LABELLED[`${TAKE}/pipeline.yaml`],
    )
    await assert.rejects(runTake({ root, at, kind: 'labelled', ...quiet() }), /joins to none/)
  })

  it('reads a run from before run kinds whose sample step cut rows as a trial', () => {
    const root = repoWith({
      ...FILES,
      [`${TAKE}/runs/1/run.json`]: JSON.stringify({
        command: 'stillroom run mite/score/take-1',
        commit: null,
        started: '2026-10-02T00:00:00.000Z',
        finished: '2026-10-02T00:00:01.000Z',
        exit: 0,
        signal: null,
        steps: [step('picked', 'sample', 30, 295), step('prepared', 'script', 30)],
      }),
    })
    const take = scored(root)
    assert.ok(take !== undefined)
    assert.equal(take.kind, 'trial')
    assert.equal(take.cut, '30 of 295 rows of candidates')
  })
})
