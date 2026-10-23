import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { it } from 'node:test'
import {
  changedFiles,
  fileAt,
  firstParent,
  hunksBetween,
  mergeBase,
  resolveCommit,
  workingHunks,
} from '../src/diff.ts'

const run = (dir: string, args: string[]): string =>
  execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' }).trim()

const write = (dir: string, rel: string, text: string): void => {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true })
  fs.writeFileSync(path.join(dir, rel), text)
}

const numbered = (n: number, edit: (i: number) => string | null = () => null): string =>
  `${Array.from({ length: n }, (_, i) => edit(i + 1) ?? `line ${i + 1}`).join('\n')}\n`

/** A repository with `main` at one commit, and `topic` one commit past it. */
function repo(): { repo: string; root: string; topic: string } {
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
  const { repo: r, root, topic } = repo()
  assert.equal(resolveCommit(r, 'topic'), topic)
  assert.throws(() => resolveCommit(r, 'nope'), /nope is not a commit/)
  assert.equal(firstParent(r, topic), root)
  assert.equal(firstParent(r, root), null)
  const hunks = hunksBetween(r, root, topic)
  assert.deepEqual(
    hunks.map((h) => [h.id, h.oldStart, h.newStart]),
    [
      ['a.txt#1', 1, 1],
      ['a.txt#2', 15, 15],
    ],
  )
  assert.equal(hunks[0]?.lines.includes('+changed 2'), true)
  assert.deepEqual(
    hunksBetween(r, null, root).map((h) => h.id),
    ['.gitignore#1', 'a.txt#1', 'gone.txt#1'],
  )
})

it('reads a file as a commit stores it, and null for a missing path or a binary file', () => {
  const { repo: r, root, topic } = repo()
  assert.equal(fileAt(r, root, 'gone.txt'), 'going\n')
  assert.equal(fileAt(r, topic, 'missing.txt'), null)
  assert.equal(fileAt(r, topic, '.'), null)
  fs.writeFileSync(path.join(r, 'bin.dat'), Buffer.from([0, 1, 2]))
  run(r, ['add', 'bin.dat'])
  run(r, ['commit', '-q', '-m', 'binary'])
  assert.equal(fileAt(r, 'HEAD', 'bin.dat'), null)
})

it('finds the merge base with main, and null where the histories never meet', () => {
  const { repo: r, root } = repo()
  run(r, ['checkout', '-q', 'main'])
  write(r, 'main.txt', 'moved on\n')
  run(r, ['add', '-A'])
  run(r, ['commit', '-q', '-m', 'main moves'])
  run(r, ['checkout', '-q', 'topic'])
  assert.equal(mergeBase(r, 'main'), root)
  run(r, ['checkout', '-q', '--orphan', 'alone'])
  run(r, ['commit', '-q', '-m', 'alone'])
  assert.equal(mergeBase(r, 'main'), null)
  assert.throws(() => mergeBase(r, 'nope'), /nope is not a commit/)
})

it('diffs a commit against the working tree, uncommitted and untracked files included', () => {
  const { repo: r, root } = repo()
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
