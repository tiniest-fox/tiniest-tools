import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { hunksOf } from '../src/git/hunks.ts'
import { indexHunks, resolveRef } from '../src/git/resolve.ts'
import { coverage } from '../src/record/coverage.ts'
import { loadRecord } from '../src/record/load.ts'
import { formatProblem } from '../src/record/problems.ts'
import { at, fixtureRepo, git, minimalRecord, tmpDir, writeRecord } from './support.ts'

describe('hunks', () => {
  const { repo, commit } = fixtureRepo()

  it('gives the same ids on every run, numbered per file', () => {
    const first = hunksOf(repo, commit)
    const second = hunksOf(repo, 'HEAD')
    assert.deepEqual(first, second)
    assert.deepEqual(
      first.hunks.map((h) => h.id),
      ['a.txt#1', 'a.txt#2', 'gone.txt#1', 'new.txt#1', 'src/b.txt#1'],
    )
  })

  it("is not moved by the user's diff config", () => {
    const plain = hunksOf(repo, commit)
    // A repo-level config that would merge the two a.txt hunks into one, and rename
    // detection that would pair the deleted and the new file.
    git(repo, ['config', 'diff.context', '30'])
    git(repo, ['config', 'diff.renames', 'true'])
    git(repo, ['config', 'diff.algorithm', 'patience'])
    try {
      assert.deepEqual(hunksOf(repo, commit), plain)
    } finally {
      git(repo, ['config', '--unset', 'diff.context'])
      git(repo, ['config', '--unset', 'diff.renames'])
      git(repo, ['config', '--unset', 'diff.algorithm'])
    }
  })

  it("matches what `git show` prints for each hunk's lines", () => {
    const shown = git(repo, [
      '-c',
      'diff.renames=false',
      'show',
      '--no-color',
      '--no-renames',
      '--unified=3',
      '--format=',
      commit,
    ])
    for (const hunk of hunksOf(repo, commit).hunks) {
      const body = hunk.lines.join('\n')
      assert.ok(shown.includes(body), `${hunk.id} not found verbatim in git show`)
      assert.ok(shown.includes(hunk.header), `${hunk.id} header not in git show`)
    }
  })

  it('diffs a root commit against the empty tree', () => {
    const root = git(repo, ['rev-list', '--max-parents=0', 'HEAD']).trim()
    const result = hunksOf(repo, root)
    assert.equal(result.parent, null)
    assert.deepEqual(
      result.hunks.map((h) => h.id),
      ['a.txt#1', 'gone.txt#1', 'src/b.txt#1'],
    )
  })

  it('resolves a slice over the printed lines and refuses one outside them', () => {
    const byId = indexHunks(hunksOf(repo, commit).hunks)
    const whole = resolveRef(byId, 'a.txt#1', null)
    assert.ok(whole.ok)
    assert.deepEqual(whole.extract.runs, [{ from: 1, lines: whole.extract.hunk.lines }])
    const slice = resolveRef(byId, 'a.txt#1', [{ from: 4, to: 5 }])
    assert.ok(slice.ok)
    assert.deepEqual(slice.extract.runs, [{ from: 4, lines: ['-a line 5', '+a line 5 changed'] }])
    const runs = resolveRef(byId, 'a.txt#1', [
      { from: 1, to: 1 },
      { from: 4, to: 5 },
    ])
    assert.ok(runs.ok)
    assert.deepEqual(
      runs.extract.runs.map((r) => [r.from, r.lines.length]),
      [
        [1, 1],
        [4, 2],
      ],
    )
    const outside = resolveRef(byId, 'a.txt#1', [{ from: 1, to: 99 }])
    assert.equal(outside.ok, false)
    assert.equal(resolveRef(byId, 'a.txt#9', null).ok, false)
  })

  it('names a commit that does not exist', () => {
    assert.throws(() => hunksOf(repo, 'nope'), /nope is not a commit/)
  })

  it('warns about every hunk no claim names, and fails a hunk id that does not resolve', () => {
    const record = minimalRecord(commit)
    at(at(record.claims, 1).claims ?? [], 0).code = ['a.txt#2:1-99', 'src/b.txt#4']
    const loaded = loadRecord(writeRecord(tmpDir('coverage'), record))
    assert.ok(loaded.ok)
    const problems = coverage(loaded.record, loaded.sources, hunksOf(repo, commit))
    assert.deepEqual(problems.filter((p) => p.level === 'error').map(formatProblem), [
      'two/two.a.md:5  code[0]: a.txt#2 has 8 lines; the slice 1-99 is outside them',
      'two/two.a.md:6  code[1]: no hunk src/b.txt#4 in this commit',
    ])
    const warnings = problems.filter((p) => p.level === 'warning').map(formatProblem)
    assert.equal(warnings.at(-1), '3 of 5 hunks uncovered, in 3 files')
    assert.ok(warnings.some((w) => w.startsWith('no claim names gone.txt#1')))
  })

  it('fails a record written against a different commit', () => {
    const loaded = loadRecord(writeRecord(tmpDir('commit'), minimalRecord('f'.repeat(40))))
    assert.ok(loaded.ok)
    assert.deepEqual(at(coverage(loaded.record, loaded.sources, hunksOf(repo, commit)), 0).at, {
      file: 'index.md',
      line: 3,
      path: 'commit',
    })
  })
})
