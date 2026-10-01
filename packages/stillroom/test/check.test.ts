import assert from 'node:assert/strict'
import path from 'node:path'
import { it } from 'node:test'
import { checkExperiment } from '../src/experiment/check.ts'
import { EXPERIMENT, repoWith } from './support.ts'

const check = (files: Record<string, string>) => {
  const root = repoWith(files)
  return checkExperiment(path.join(root, '.experiments/mite'), 'mite')
}

it('reads the sample experiment with nothing to say but the empty phase', () => {
  const { view, problems } = check(EXPERIMENT)
  assert.deepEqual(problems, [])
  assert.equal(view.phases.at(0)?.record, 'take-1')
  assert.equal(view.phases.at(0)?.takes.at(0)?.exhibits.at(0)?.format, 'csv')
  assert.equal(view.phases.at(0)?.takes.at(0)?.lenses['stories.csv']?.at(0)?.sort?.dir, 'desc')
})

it('names every problem by file, and keeps reading past each', () => {
  const { view, problems } = check({
    ...EXPERIMENT,
    'mite/label/phase.yaml': 'title: Label\nrecord: take-9\nextra: 1\n',
    'mite/label/take-1/take.yaml': 'reads: [score/none]\n',
    'mite/label/take-1/note.md': '',
    'mite/label/take-1/lenses.yaml':
      'stories.csv:\n  - {id: a, name: A, where: [{col: readres, op: gt, value: 1}]}\n  - {id: a, name: B, where: [{col: readers, op: eq}]}\nother.csv: []\n',
    'mite/glossary.yaml':
      '- {term: story, definition: x}\n- {term: tale, aliases: [Story], definition: y}\n',
    'mite/stray/phase.yaml': 'title: Stray\n',
  })
  const said = problems.map((p) => `${p.level} ${p.where ?? ''} ${p.message}`)
  const has = (re: RegExp): void =>
    assert.ok(
      said.some((s) => re.test(s)),
      `${re} in\n${said.join('\n')}`,
    )
  has(/^error mite\/label\/phase.yaml .*extra/)
  has(/^warning mite\/stray .*not in experiment.yaml/)
  has(/^error mite\/label\/take-1\/take.yaml reads: no take "score\/none"/)
  has(/^error mite\/label\/take-1\/lenses.yaml .*compares against a value/)
  has(/^error mite\/glossary.yaml "Story" is claimed/)
  // The phase file failed, so its record is not read; the take note beside it still is.
  assert.equal(view.phases.at(0)?.takes.at(0)?.note, '')
})

it('warns about a lens naming a column its exhibit lacks, and an exhibit the run did not file', () => {
  const { problems } = check({
    ...EXPERIMENT,
    'mite/label/take-1/lenses.yaml':
      'stories.csv:\n  - {id: a, name: A, where: [{col: readres, op: gt, value: 1}]}\nother.csv: []\n',
  })
  assert.deepEqual(
    problems.map((p) => [p.level, p.message]),
    [
      ['warning', 'other.csv: the latest run filed no such exhibit'],
      ['warning', 'stories.csv: lens a names column "readres", which the file does not have'],
    ],
  )
})

it('says a run with no finish recorded is one, never that it is running', () => {
  const { problems } = check({
    ...EXPERIMENT,
    'mite/label/take-1/runs/2/run.json':
      '{"command":"x","commit":null,"dirty":null,"started":"2026-10-01T11:00:00Z"}',
  })
  assert.deepEqual(
    problems.map((p) => [p.level, p.where, p.message]),
    [['note', 'mite/label/take-1/runs/2', 'no finish recorded: killed, or still running']],
  )
})
