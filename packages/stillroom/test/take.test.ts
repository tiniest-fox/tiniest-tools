import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { scaffoldTake } from '../src/experiment/take.ts'
import { EXPERIMENT, GOLD, repoWith } from './support.ts'

const at = (take: string, phase = 'label') => ({ experiment: 'mite', phase, take })

describe('take', () => {
  it('copies code, inputs, lenses, how.md and gold.yaml forward, and leaves the note, exhibits and runs', () => {
    const root = repoWith({
      ...GOLD,
      'mite/label/take-1/how.md': 'An outline.\n',
    })
    const made = scaffoldTake(root, at('take-2'), { trial: true })
    assert.equal(made.from, 'label/take-1')
    assert.deepEqual(made.copied.toSorted(), [
      'code.py',
      'gold.yaml',
      'how.md',
      'inputs.yaml',
      'inputs/labels.csv',
      'inputs/prompt.json',
      'lenses.yaml',
    ])
    const dir = path.join(root, '.experiments/mite/label/take-2')
    assert.deepEqual(fs.readdirSync(dir).toSorted(), [
      'code.py',
      'gold.yaml',
      'how.md',
      'inputs',
      'inputs.yaml',
      'lenses.yaml',
      'take.yaml',
    ])
    const take = fs.readFileSync(path.join(dir, 'take.yaml'), 'utf8')
    assert.match(take, /^label: take-2$/m)
    assert.match(take, /^scope: trial$/m)
    assert.doesNotMatch(take, /first labels/)
  })

  it("copies from the phase's newest take, or the one --from names", () => {
    const root = repoWith(EXPERIMENT)
    scaffoldTake(root, at('take-2'), { trial: false, now: new Date('2026-10-02T00:00:00Z') })
    fs.writeFileSync(path.join(root, '.experiments/mite/label/take-2/new.py'), 'x')
    assert.equal(scaffoldTake(root, at('take-3'), { trial: false }).from, 'label/take-2')
    assert.equal(
      scaffoldTake(root, at('take-4'), { trial: false, from: 'take-1' }).from,
      'label/take-1',
    )
    assert.equal(
      scaffoldTake(root, at('a', 'score'), { trial: false, from: 'label/take-1' }).from,
      'label/take-1',
    )
  })

  it('starts empty in a new phase, ignores .experiments/, and never overwrites a take', () => {
    const root = repoWith({})
    const made = scaffoldTake(root, at('first', 'new'), { trial: false })
    assert.equal(made.from, null)
    assert.equal(
      fs.readFileSync(path.join(root, '.experiments/.gitignore'), 'utf8').trim().split('\n').at(-1),
      '*',
    )
    assert.throws(() => scaffoldTake(root, at('first', 'new'), { trial: false }), /already exists/)
    assert.throws(
      () => scaffoldTake(root, at('second', 'new'), { trial: false, from: 'nope' }),
      /no take/,
    )
  })
})
