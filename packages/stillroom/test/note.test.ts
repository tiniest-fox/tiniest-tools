import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { loadExperiment } from '../src/experiment/load.ts'
import { appendNote } from '../src/experiment/note.ts'
import { EXPERIMENT, repoWith } from './support.ts'

const at = { experiment: 'mite', phase: 'label', take: 'take-1' }

describe('note', () => {
  it('appends each note with its time and the latest run, and the take reads them oldest first', () => {
    const root = repoWith({
      ...EXPERIMENT,
      'mite/label/take-1/runs/2/run.json': '{}',
      'mite/label/take-1/runs/10/run.json': '{}',
    })
    appendNote(root, at, 'first', new Date('2026-10-01T09:00:00Z'))
    const noted = appendNote(root, at, '- a list\n- of two\n', new Date('2026-10-01T10:00:00Z'))
    assert.equal(noted.run, 10)
    // The fixture's take already holds one note; these two follow it.
    const lines = fs.readFileSync(noted.file, 'utf8').trim().split('\n')
    assert.equal(lines.length, 3)
    const { view, problems } = loadExperiment(path.join(root, '.experiments/mite'), 'mite')
    const notes = view.phases.at(0)?.takes.at(0)?.notes ?? []
    assert.deepEqual(
      notes.map((n) => [n.run, n.text]),
      [
        [null, 'Labelled 3 stories by hand.'],
        [10, 'first'],
        [10, '- a list\n- of two'],
      ],
    )
    assert.deepEqual(
      problems.filter((p) => (p.where ?? '').endsWith('notes.jsonl')),
      [],
    )
  })

  it('refuses an empty note and a take that does not exist', () => {
    const root = repoWith(EXPERIMENT)
    assert.throws(() => appendNote(root, at, '  \n'), /says something/)
    assert.throws(() => appendNote(root, { ...at, take: 'take-9' }, 'x'), /does not exist/)
  })

  it('refuses a note dated before the one above it, a line that is not a note, and a notes.md', () => {
    const root = repoWith({
      ...EXPERIMENT,
      'mite/label/take-1/notes.jsonl':
        '{"at":"2026-10-02T00:00:00Z","run":null,"text":"later"}\n{"at":"2026-10-01T00:00:00Z","run":null,"text":"earlier"}\nnot json\n',
      'mite/label/take-1/notes.md': 'old notes\n',
    })
    const { problems } = loadExperiment(path.join(root, '.experiments/mite'), 'mite')
    const said = problems.map((p) => `${p.level} ${p.where ?? ''} ${p.message}`)
    const has = (re: RegExp): void =>
      assert.ok(
        said.some((s) => re.test(s)),
        `${re} in\n${said.join('\n')}`,
      )
    has(/^error mite\/label\/take-1\/notes.jsonl line 2: earlier than the note above it/)
    has(/^error mite\/label\/take-1\/notes.jsonl line 3: not JSON/)
    has(/^error mite\/label\/take-1\/notes.md retired: notes are appended with `stillroom note`/)
  })
})
