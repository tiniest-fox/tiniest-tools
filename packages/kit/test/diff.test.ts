import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, it } from 'node:test'
import { diffHunks, fileAt, mergeBase, resolveCommit } from '../src/diff.ts'
import { linesOf, parseUnified } from '../src/hunk.ts'

const git = (repo: string, args: readonly string[]): string =>
  execFileSync(
    'git',
    ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args],
    {
      encoding: 'utf8',
    },
  ).trim()

describe('parseUnified', () => {
  it('reads a body by its counts, so a removed `-- note` is a line and not a file header', () => {
    const patch = [
      'diff --git a/q.sql b/q.sql',
      '--- a/q.sql',
      '+++ b/q.sql',
      '@@ -1,3 +1,3 @@',
      ' select 1;',
      '--- a note',
      '+++ a plus',
      ' select 2;',
      '\\ No newline at end of file',
      '',
    ].join('\n')
    const [hunk, ...rest] = parseUnified(patch)
    assert.deepEqual(rest, [])
    assert.equal(hunk?.id, 'q.sql#1')
    assert.deepEqual(hunk.lines, [' select 1;', '--- a note', '+++ a plus', ' select 2;'])
  })

  it('keeps a deleted file under its old path', () => {
    const patch = 'diff --git a/gone b/gone\n--- a/gone\n+++ /dev/null\n@@ -1,2 +0,0 @@\n-a\n-b\n'
    assert.deepEqual(
      parseUnified(patch).map((h) => [h.file, h.lines]),
      [['gone', ['-a', '-b']]],
    )
  })
})

describe('diff', () => {
  const repo = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kit-diff-')))
  git(repo, ['init', '-q', '-b', 'main'])
  fs.writeFileSync(path.join(repo, 'a.txt'), 'one\ntwo\n')
  git(repo, ['add', '-A'])
  git(repo, ['commit', '-q', '-m', 'one'])
  const fork = resolveCommit(repo, 'HEAD')
  git(repo, ['checkout', '-q', '-b', 'topic'])
  fs.writeFileSync(path.join(repo, 'a.txt'), 'one\nTWO\n')
  git(repo, ['commit', '-q', '-am', 'topic'])
  git(repo, ['checkout', '-q', 'main'])
  fs.writeFileSync(path.join(repo, 'b.txt'), 'main only\n')
  git(repo, ['add', '-A'])
  git(repo, ['commit', '-q', '-m', 'main moves'])

  it("diffs a pull request from the merge base, so the base branch's later commits stay out", () => {
    const head = resolveCommit(repo, 'topic')
    const base = mergeBase(repo, resolveCommit(repo, 'main'), head)
    assert.equal(base, fork)
    assert.deepEqual(
      diffHunks(repo, base, head).map((h) => [h.file, h.lines]),
      [['a.txt', [' one', '-two', '+TWO']]],
    )
  })

  it('reads a file at a commit, and null where there is none', () => {
    assert.deepEqual(linesOf(fileAt(repo, 'topic', 'a.txt') ?? ''), ['one', 'TWO'])
    assert.equal(fileAt(repo, 'topic', 'b.txt'), null)
  })
})
