import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { scaffoldTake } from '../src/experiment/take.ts'
import { EXPERIMENT, GOLD, repoWith } from './support.ts'

const at = (take: string, stage = 'label') => ({ experiment: 'mite', stage, take })

describe('take', () => {
  it('copies code, pipeline.yaml, inputs, lenses, files.yaml and gold.yaml forward, records where from, and leaves the note, exhibits and runs', () => {
    const root = repoWith({
      ...GOLD,
      'mite/label/take-1/pipeline.yaml': 'steps:\n  - {script: "true", writes: none}\n',
    })
    const made = scaffoldTake(root, at('take-2'), {})
    assert.equal(made.from, 'label/take-1')
    assert.deepEqual(made.copied.toSorted(), [
      'code.py',
      'files.yaml',
      'gold.yaml',
      'inputs/labels.csv',
      'inputs/prompt.json',
      'lenses.yaml',
      'pipeline.yaml',
    ])
    const dir = path.join(root, '.experiments/mite/label/take-2')
    assert.deepEqual(fs.readdirSync(dir).toSorted(), [
      'code.py',
      'files.yaml',
      'gold.yaml',
      'inputs',
      'lenses.yaml',
      'pipeline.yaml',
      'take.yaml',
    ])
    const take = fs.readFileSync(path.join(dir, 'take.yaml'), 'utf8')
    // A take's only words are its intent and verdict, written by the agent, so none is copied.
    assert.doesNotMatch(take, /^(label|changed):/m)
    assert.match(take, /^from: label\/take-1$/m)
    // What a take reads and its scope come from its pipeline, so take.yaml says neither.
    assert.doesNotMatch(take, /^(scope|reads)/m)
    assert.doesNotMatch(take, /label the stories by hand/)
  })

  it("copies from the stage's newest take, or the one --from names", () => {
    const root = repoWith(EXPERIMENT)
    scaffoldTake(root, at('take-2'), { now: new Date('2026-10-02T00:00:00Z') })
    fs.writeFileSync(path.join(root, '.experiments/mite/label/take-2/new.py'), 'x')
    assert.equal(scaffoldTake(root, at('take-3'), {}).from, 'label/take-2')
    assert.equal(scaffoldTake(root, at('take-4'), { from: 'take-1' }).from, 'label/take-1')
    assert.equal(
      scaffoldTake(root, at('a', 'score'), { from: 'label/take-1' }).from,
      'label/take-1',
    )
  })

  it('starts empty in a new stage, ignores .experiments/, and never overwrites a take', () => {
    const root = repoWith({})
    const made = scaffoldTake(root, at('first', 'new'), {})
    assert.equal(made.from, null)
    assert.deepEqual(
      fs
        .readFileSync(path.join(root, '.experiments/.gitignore'), 'utf8')
        .trim()
        .split('\n')
        .slice(1),
      ['*', '!stillroom.config.json'],
    )
    assert.throws(() => scaffoldTake(root, at('first', 'new'), {}), /already exists/)
    assert.throws(() => scaffoldTake(root, at('second', 'new'), { from: 'nope' }), /no take/)
  })
})
