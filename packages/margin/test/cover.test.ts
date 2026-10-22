import assert from 'node:assert/strict'
import path from 'node:path'
import { describe, it } from 'node:test'
import { changeKey } from '../src/record/code.ts'
import { cover } from '../src/record/cover.ts'
import { folderFiles, loadRecord } from '../src/record/load.ts'
import type { MarginRecord } from '../src/record/model.ts'
import { formatProblem } from '../src/record/problems.ts'
import { readCode } from '../src/ref/code.ts'
import { RECORD, scratchRepo, tmpDir, writeRecord } from './support.ts'

function loaded(files: Readonly<Record<string, string>>): MarginRecord {
  const result = loadRecord(folderFiles(writeRecord(path.join(tmpDir('record'), 'r'), files)))
  if (!result.ok) throw new Error(result.problems.map(formatProblem).join('\n'))
  return result.record
}

describe('cover', () => {
  const { repo, base, head } = scratchRepo()
  const code = readCode(repo, base, head, { paths: ['src/app.ts', 'src/new.ts', 'src/util.ts'] })

  it("reads the diff from the merge base: main's later file is not in it", () => {
    assert.deepEqual(code.changed, ['docs/gone.md', 'src/app.ts', 'src/new.ts', 'src/util.ts'])
  })

  it('reaches every changed line, with the lines no group names under Other', () => {
    const covered = cover(loaded(RECORD), code)
    assert.deepEqual(covered.problems, [])
    assert.deepEqual(
      covered.groups.map((g) => g.id),
      ['core', 'tidy', 'other'],
    )
    const shown = new Set(
      covered.groups.flatMap((g) =>
        g.pieces.flatMap((p) =>
          p.rows.flatMap((r) =>
            r.kind === 'line' && r.sign !== ' '
              ? [`${p.path}${r.sign}${r.sign === '+' ? r.new : r.old}`]
              : [],
          ),
        ),
      ),
    )
    for (const file of code.changed) {
      for (const r of code.files.get(file)?.rows ?? []) {
        const key = changeKey(r)
        if (key !== null) assert.ok(shown.has(`${file}${key}`), `${file} ${key} is reachable`)
      }
    }
    const other = covered.groups.at(-1)
    assert.equal(other?.other, true)
    assert.deepEqual(
      other.pieces.map((p) => p.path),
      ['docs/gone.md'],
    )
    assert.deepEqual(covered.uncovered, [{ path: 'docs/gone.md', lines: ['old 1-3'] }])
  })

  it('splits a file across groups, and a range keeps the removed lines beside it', () => {
    const covered = cover(loaded(RECORD), code)
    const tidy = covered.groups.find((g) => g.id === 'tidy')
    const app = tidy?.pieces.find((p) => p.path === 'src/app.ts')
    const lines = app?.rows.flatMap((r) => (r.kind === 'line' ? [`${r.sign}${r.text}`] : []))
    assert.deepEqual(lines, ['-app 5', '+app 5 changed'])
    const gap = app?.rows[0]
    assert.deepEqual(gap, { kind: 'gap', from: 1, to: 4, changedIn: [] })
    const core = covered.groups.find((g) => g.id === 'core')
    assert.deepEqual(
      core?.concerns.map((c) => [c.path, c.from]),
      [['src/app.ts', 21]],
    )
    // Lines 8-18 skipped between core's two ranges hold no change.
    const skipped = core.pieces[0]?.rows.find((r) => r.kind === 'gap' && r.from === 8)
    assert.deepEqual(skipped, { kind: 'gap', from: 8, to: 18, changedIn: [] })
  })

  it('names the file and line of a range that names no code, and of a note its group does not show', () => {
    const bad = {
      ...RECORD,
      'tidy.md': `---
title: Tidying
pieces:
  - path: src/util.ts
    reason: Drops a line.
    lines: [old 4, 90-95]
notes:
  - path: src/util.ts
    lines: 1-2
    text: Not shown here.
---
`,
    }
    const covered = cover(loaded(bad), code)
    assert.deepEqual(covered.problems.map(formatProblem), [
      'tidy.md:6  pieces[0].lines[0]: old 4 is not a removed line of src/util.ts: name a line the head still has by its number there',
      'tidy.md:6  pieces[0].lines[1]: src/util.ts has 9 lines at the head; 90-95 runs past them',
      'tidy.md:8  notes[0]: 1 of src/util.ts is in no piece of this group: a note is drawn beside lines its group shows',
    ])
  })
})
