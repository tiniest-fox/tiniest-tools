import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { runTake } from '../src/experiment/run.ts'
import { loadExperiment } from '../src/experiment/load.ts'
import { EXPERIMENT, repoWith, sink } from './support.ts'

const at = { experiment: 'mite', phase: 'score', take: 'take-1' }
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
    const result = await runTake({ root, at, stdout: out.stream, stderr: err.stream })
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
        Array.from({ length: 12 }, (_, i) => ({ i: i + 1, sq: (i + 1) ** 2, _from: i + 1 })),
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

  it('samples the same rows on every run, and the take reads as a trial on them', async () => {
    const root = repoWith({
      ...FILES,
      [`${TAKE}/pipeline.yaml`]: `inputs:
  numbers: inputs/numbers.jsonl
steps:
  - sample: numbers
    limit: 4
    writes: picked
`,
    })
    await runTake({ root, at, ...quiet() })
    const first = lines(root, 'picked.jsonl')
    fs.writeFileSync(path.join(root, '.experiments', TAKE, 'helper.mjs'), '// forces a re-run\n')
    await runTake({ root, at, ...quiet() })
    assert.deepEqual(outcomes(root, 2), ['picked ran 2'])
    assert.deepEqual(lines(root, 'picked.jsonl'), first)
    assert.equal(first.length, 4)
    const take = loadExperiment(path.join(root, '.experiments/mite'), 'mite').view.phases.at(1)
      ?.takes[0]
    assert.ok(take !== undefined)
    assert.equal(take.scope, 'trial')
    assert.equal(take.scopeNote, '4 of 12 rows of numbers')
  })

  it('samples an input under its own name, so the full take only deletes the step', async () => {
    const counted = `inputs:
  numbers: inputs/numbers.jsonl
steps:
  - script: ${node('size.mjs')}
    reads: numbers
    writes: size
`
    const root = repoWith({
      ...FILES,
      [`${TAKE}/size.mjs`]: `let t = ''
for await (const c of process.stdin) t += c
console.log(JSON.stringify({ n: JSON.parse(t).inputs.numbers.rows.length }))
`,
      [`${TAKE}/pipeline.yaml`]: counted.replace(
        'steps:\n',
        'steps:\n  - {sample: numbers, limit: 4, writes: numbers}\n',
      ),
    })
    const scope = () =>
      loadExperiment(path.join(root, '.experiments/mite'), 'mite').view.phases.at(1)?.takes[0]
    assert.equal((await runTake({ root, at, ...quiet() })).record.exit, 0)
    assert.deepEqual(lines(root, 'size.jsonl'), [{ n: 4 }])
    assert.equal(lines(root, 'numbers.jsonl').length, 4)
    assert.equal(scope()?.scope, 'trial')
    assert.equal(scope()?.scopeNote, '4 of 12 rows of numbers')

    fs.writeFileSync(path.join(root, '.experiments', TAKE, 'pipeline.yaml'), counted)
    assert.equal((await runTake({ root, at, ...quiet() })).record.exit, 0)
    assert.deepEqual(lines(root, 'size.jsonl'), [{ n: 12 }])
    assert.ok(!fs.existsSync(path.join(root, '.experiments', TAKE, 'exhibits/numbers.jsonl')))
    assert.equal(scope()?.scope, 'full')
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
      runTake({ root, at: { ...at, phase: 'label' }, ...quiet() }),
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
