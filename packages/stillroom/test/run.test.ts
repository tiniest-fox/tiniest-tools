import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { runTake } from '../src/experiment/run.ts'
import { loadExperiment } from '../src/experiment/load.ts'
import { EXPERIMENT, node, repoWith, sink } from './support.ts'

const at = { experiment: 'mite', phase: 'label', take: 'take-1' }

const FILE_EXHIBIT = `
const fs = require('node:fs'), path = require('node:path')
fs.writeFileSync(path.join(process.env.STILLROOM_EXHIBITS, 'out.csv'), 'cwd\\n' + process.cwd() + '\\n')
console.log('take', process.env.STILLROOM_TAKE)
console.log('inputs', fs.readdirSync(process.env.STILLROOM_INPUTS).join(','))
console.log('unbuffered', process.env.PYTHONUNBUFFERED)
`

describe('run', () => {
  it('runs from the repository root, reads STILLROOM_INPUTS, files exhibits through STILLROOM_EXHIBITS, and keeps the run', async () => {
    const root = repoWith(EXPERIMENT)
    const out = sink()
    const result = await runTake({
      root,
      at,
      argv: node(FILE_EXHIBIT),
      stdout: out.stream,
      stderr: sink().stream,
    })
    const take = path.join(root, '.experiments/mite/label/take-1')
    assert.equal(result.n, 2)
    assert.equal(result.record.exit, 0)
    assert.equal(fs.readFileSync(path.join(take, 'exhibits/out.csv'), 'utf8'), `cwd\n${root}\n`)
    assert.match(out.text(), new RegExp(`take ${take}`))
    assert.match(out.text(), /inputs prompt.json/)
    assert.match(out.text(), /unbuffered 1/)
    const record: unknown = JSON.parse(fs.readFileSync(path.join(take, 'runs/2/run.json'), 'utf8'))
    assert.ok(typeof record === 'object' && record !== null)
    assert.equal(
      'commit' in record && typeof record.commit === 'string' && record.commit.length,
      40,
    )
    assert.equal('dirty' in record && record.dirty, false)
    assert.ok('finished' in record && typeof record.finished === 'string')
    assert.equal(fs.readFileSync(path.join(take, 'runs/2/stdout.log'), 'utf8'), out.text())
  })

  it("replaces the exhibits on a re-run and keeps each run's record and output", async () => {
    const root = repoWith(EXPERIMENT)
    const quiet = { stdout: sink().stream, stderr: sink().stream }
    await runTake({ root, at, argv: node(FILE_EXHIBIT), ...quiet })
    const failed = await runTake({
      root,
      at,
      argv: node('console.error("boom"); process.exit(3)'),
      ...quiet,
    })
    assert.equal(failed.record.exit, 3)
    const take = loadExperiment(path.join(root, '.experiments/mite'), 'mite')
      .view.phases.at(0)
      ?.takes.at(0)
    assert.ok(take !== undefined)
    assert.deepEqual(
      take.runs.map((r) => [r.n, r.exit]),
      [
        [1, 0],
        [2, 0],
        [3, 3],
      ],
    )
    // The latest run filed nothing, so the take has no exhibits: none of the earlier ones stay.
    assert.deepEqual(take.exhibits, [])
    assert.equal(
      fs.readFileSync(path.join(root, '.experiments/mite/label/take-1/runs/3/stderr.log'), 'utf8'),
      'boom\n',
    )
  })

  it('keeps a command that cannot start as a failed run', async () => {
    const root = repoWith(EXPERIMENT)
    const err = sink()
    const result = await runTake({
      root,
      at,
      argv: ['no-such-command-here'],
      stdout: sink().stream,
      stderr: err.stream,
    })
    assert.notEqual(result.record.exit, 0)
    assert.ok(result.record.finished !== null)
    assert.match(err.text(), /could not start/)
  })

  it('refuses a take that does not exist', () => {
    const root = repoWith(EXPERIMENT)
    assert.throws(
      () =>
        runTake({
          root,
          at: { ...at, take: 'nope' },
          argv: ['true'],
          stdout: sink().stream,
          stderr: sink().stream,
        }),
      /stillroom take/,
    )
  })
})
