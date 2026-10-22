import assert from 'node:assert/strict'
import path from 'node:path'
import { describe, it } from 'node:test'
import { mergeBase } from '@tiniestfox/kit/diff'
import { folderFiles, loadRecord } from '../src/record/load.ts'
import type { MarginRecord } from '../src/record/model.ts'
import { staleness } from '../src/ref/stale.ts'
import { commitEdit, featureApp, git, lines, scratchRepo, tmpDir, writeRecord } from './support.ts'

function record(): MarginRecord {
  const result = loadRecord(folderFiles(writeRecord(path.join(tmpDir('record'), 'r'))))
  if (!result.ok) throw new Error('the fixture record does not load')
  return result.record
}

const rangesOf = (r: MarginRecord): string[] =>
  r.groups.flatMap((g) => [
    ...g.pieces.flatMap((p) =>
      (p.ranges ?? []).map((x) => `${p.path} ${x.range.side} ${x.range.from}-${x.range.to}`),
    ),
    ...g.notes.map((n) => `note ${n.range.from}-${n.range.to}`),
    ...g.concerns.map((c) => `concern ${c.range.from}`),
  ])

describe('staleness', () => {
  it('keeps a record fresh at a head that changes no named line and adds no hunk', () => {
    const { repo, base, head } = scratchRepo()
    // util.ts 1 sits in the hunk around the removed util 3, and no range names it.
    const now = commitEdit(repo, 'src/util.ts', (old) =>
      old.map((l) => (l === 'util 1' ? 'util 1, edited' : l)),
    )
    const result = staleness(repo, record(), { head, base }, { head: now, base })
    assert.equal(result.fresh, true)
  })

  it('carries ranges through a rebase that moves their lines without changing their text', () => {
    const { repo, base, head } = scratchRepo()
    const header = ['// header 1', '// header 2', '// header 3', '// header 4', '// header 5']
    git(repo, ['checkout', '-q', 'main'])
    commitEdit(repo, 'src/app.ts', (old) => [...header, ...old])
    git(repo, ['checkout', '-q', '-b', 'rebased'])
    const now = commitEdit(repo, 'src/app.ts', () => [...header, ...featureApp(lines(60, 'app'))])
    commitEdit(repo, 'src/util.ts', (old) => old.filter((l) => l !== 'util 3'))
    git(repo, ['rm', '-q', 'docs/gone.md'])
    git(repo, ['commit', '-q', '-m', 'gone'])
    commitEdit(repo, 'src/new.ts', () => lines(4, 'new'))
    const tip = git(repo, ['rev-parse', 'HEAD'])
    assert.notEqual(now, tip)
    const result = staleness(
      repo,
      record(),
      { head, base },
      { head: tip, base: mergeBase(repo, 'main', tip) },
    )
    assert.equal(result.fresh, true)
    assert.deepEqual(rangesOf(result.record), [
      'src/app.ts new 8-12',
      'src/app.ts new 24-29',
      'note 10-11',
      'concern 26',
      'src/util.ts old 3-3',
      'src/app.ts new 10-10',
    ])
  })

  it('reports a named line that was edited, and where the record names it', () => {
    const { repo, base, head } = scratchRepo()
    const now = commitEdit(repo, 'src/app.ts', (old) =>
      old.map((l) => (l === 'added 1' ? 'added 1, edited' : l)),
    )
    const result = staleness(repo, record(), { head, base }, { head: now, base })
    assert.equal(result.fresh, false)
    assert.deepEqual(
      result.reasons.map((r) => `${r.where} ${r.message}`),
      [
        'core.md:6 src/app.ts 19-24 changed since the record was written',
        'core.md:14 src/app.ts 21 changed since the record was written',
      ],
    )
  })

  it('reports a hunk the record has never seen', () => {
    const { repo, base, head } = scratchRepo()
    const now = commitEdit(repo, 'src/app.ts', (old) =>
      old.map((l) => (l === 'app 50' ? 'app 50, new' : l)),
    )
    const result = staleness(repo, record(), { head, base }, { head: now, base })
    assert.equal(result.fresh, false)
    assert.deepEqual(result.reasons, [
      {
        kind: 'hunk',
        where: 'src/app.ts:49',
        message: "a change at src/app.ts:49 is not in the record's diff",
      },
    ])
  })

  it('reports a record whose head is not in the repository as stale, rather than failing', () => {
    const { repo, base, head } = scratchRepo()
    const gone = 'f'.repeat(40)
    const result = staleness(repo, record(), { head: gone, base }, { head, base })
    assert.equal(result.fresh, false)
    assert.deepEqual(
      result.reasons.map((r) => [r.kind, r.where]),
      [['missing', `Head: ${gone.slice(0, 10)}`]],
    )
  })
})
