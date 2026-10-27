import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, it } from 'node:test'
import {
  changedFiles,
  diffHunks,
  fileAt,
  firstParent,
  mergeBase,
  resolveCommit,
  workingHunks,
} from '../src/diff.ts'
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

const run = (dir: string, args: string[]): string =>
  execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' }).trim()

const write = (dir: string, rel: string, text: string): void => {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true })
  fs.writeFileSync(path.join(dir, rel), text)
}

const numbered = (n: number, edit: (i: number) => string | null = () => null): string =>
  `${Array.from({ length: n }, (_, i) => edit(i + 1) ?? `line ${i + 1}`).join('\n')}\n`

/** A repository with `main` at one commit, and `topic` one commit past it. */
function topicRepo(): { repo: string; root: string; topic: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-diff-'))
  run(dir, ['init', '-q', '-b', 'main'])
  run(dir, ['config', 'user.email', 'kit@example.com'])
  run(dir, ['config', 'user.name', 'kit'])
  write(dir, 'a.txt', numbered(20))
  write(dir, 'gone.txt', 'going\n')
  write(dir, '.gitignore', 'ignored/\n')
  run(dir, ['add', '-A'])
  run(dir, ['commit', '-q', '-m', 'root'])
  const root = run(dir, ['rev-parse', 'HEAD'])
  run(dir, ['checkout', '-q', '-b', 'topic'])
  write(
    dir,
    'a.txt',
    numbered(20, (i) => (i === 2 || i === 18 ? `changed ${i}` : null)),
  )
  run(dir, ['commit', '-q', '-am', 'topic'])
  return { repo: dir, root, topic: run(dir, ['rev-parse', 'HEAD']) }
}

it('numbers the hunks of two commits per file, and diffs a root commit from the empty tree', () => {
  const { repo: r, root, topic } = topicRepo()
  assert.equal(resolveCommit(r, 'topic'), topic)
  assert.throws(() => resolveCommit(r, 'nope'), /nope is not a commit/)
  assert.equal(firstParent(r, topic), root)
  assert.equal(firstParent(r, root), null)
  const hunks = diffHunks(r, root, topic)
  assert.deepEqual(
    hunks.map((h) => [h.id, h.oldStart, h.newStart]),
    [
      ['a.txt#1', 1, 1],
      ['a.txt#2', 15, 15],
    ],
  )
  assert.equal(hunks[0]?.lines.includes('+changed 2'), true)
  assert.deepEqual(
    diffHunks(r, null, root).map((h) => h.id),
    ['.gitignore#1', 'a.txt#1', 'gone.txt#1'],
  )
})

it('reads a file as a commit stores it, and null for a missing path or a binary file', () => {
  const { repo: r, root, topic } = topicRepo()
  assert.equal(fileAt(r, root, 'gone.txt'), 'going\n')
  assert.equal(fileAt(r, topic, 'missing.txt'), null)
  assert.equal(fileAt(r, topic, '.'), null)
  fs.writeFileSync(path.join(r, 'bin.dat'), Buffer.from([0, 1, 2]))
  run(r, ['add', 'bin.dat'])
  run(r, ['commit', '-q', '-m', 'binary'])
  assert.equal(fileAt(r, 'HEAD', 'bin.dat'), null)
})

it('finds the merge base with main, and throws where the histories never meet', () => {
  const { repo: r, root } = topicRepo()
  run(r, ['checkout', '-q', 'main'])
  write(r, 'main.txt', 'moved on\n')
  run(r, ['add', '-A'])
  run(r, ['commit', '-q', '-m', 'main moves'])
  run(r, ['checkout', '-q', 'topic'])
  assert.equal(mergeBase(r, 'main', 'HEAD'), root)
  run(r, ['checkout', '-q', '--orphan', 'alone'])
  run(r, ['commit', '-q', '-m', 'alone'])
  assert.throws(() => mergeBase(r, 'main', 'HEAD'), /share no history/)
})

it('diffs a commit against the working tree, uncommitted and untracked files included', () => {
  const { repo: r, root } = topicRepo()
  write(
    r,
    'a.txt',
    numbered(20, (i) => (i === 2 ? 'changed 2' : i === 10 ? 'edited 10' : null)),
  )
  fs.rmSync(path.join(r, 'gone.txt'))
  write(r, 'new/b.txt', 'one\ntwo\n')
  write(r, 'ignored/c.txt', 'not a change\n')

  assert.deepEqual(changedFiles(r, root), [
    { path: 'a.txt', status: 'modified' },
    { path: 'gone.txt', status: 'deleted' },
    { path: 'new/b.txt', status: 'added' },
  ])

  const hunks = workingHunks(r, root)
  assert.deepEqual(
    hunks.map((h) => h.id),
    ['a.txt#1', 'a.txt#2', 'gone.txt#1', 'new/b.txt#1'],
  )
  assert.equal(hunks[1]?.lines.includes('+edited 10'), true)
  assert.deepEqual(hunks.at(-1)?.lines, ['+one', '+two'])
  assert.deepEqual(
    workingHunks(r, root, ['new/b.txt']).map((h) => h.id),
    ['new/b.txt#1'],
  )
  // Reading never touches the index.
  assert.equal(run(r, ['diff', '--cached', '--name-only']), '')
})
