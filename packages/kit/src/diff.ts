import { execFileSync, spawnSync } from 'node:child_process'
import { parseUnified, type Hunk } from './hunk.ts'

/*
 * A `git diff` with every flag that moves a hunk boundary pinned, between two commits or
 * between a commit and the working tree, read into hunks by `hunk.ts`. walkdown numbers
 * its hunk ids from these, so a boundary
 * that moved would change every id after it in that file; margin anchors review comments to
 * them, so a line outside a hunk GitHub also draws would be refused. Both read the same
 * diff here, and neither lets the user's `diff.*` config, an external driver or textconv
 * reach it.
 */

/** A path that differs between a commit and the working tree. */
export interface ChangedFile {
  /** `/`-separated, from the repository root. */
  readonly path: string
  /** Untracked files are `added`; a type change or an unmerged path is `modified`. */
  readonly status: 'added' | 'modified' | 'deleted'
}

const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904'

/*
 * Each `-c` overrides the user's config; each `--` flag in DIFF_FLAGS overrides a default
 * the config cannot reach.
 */
const PINNED = [
  '-c',
  'core.quotepath=false',
  '-c',
  'diff.renames=false',
  '-c',
  'diff.algorithm=myers',
  '-c',
  'diff.context=3',
  '-c',
  'diff.interHunkContext=0',
  '-c',
  'diff.indentHeuristic=true',
  '-c',
  'diff.noprefix=false',
  '-c',
  'diff.mnemonicPrefix=false',
  '-c',
  'diff.relative=false',
  '-c',
  'diff.suppressBlankEmpty=false',
  '-c',
  'color.ui=never',
]

const DIFF_FLAGS = [
  '--no-color',
  '--no-ext-diff',
  '--no-textconv',
  '--no-renames',
  '--full-index',
  '--unified=3',
  '--inter-hunk-context=0',
  '--indent-heuristic',
  '--diff-algorithm=myers',
  '--ignore-submodules=all',
  '--src-prefix=a/',
  '--dst-prefix=b/',
  '--no-relative',
  // An empty order file is refused, so the user's `diff.orderFile` is overridden with one
  // that exists and orders nothing: files come out in git's own sort.
  '-O/dev/null',
]

const MAX_BUFFER = 256 * 1024 * 1024

/** git with the pinned config, its output untrimmed; throws with git's stderr on failure. */
function git(repo: string, args: readonly string[]): string {
  return execFileSync('git', ['-C', repo, ...PINNED, ...args], {
    encoding: 'utf8',
    maxBuffer: MAX_BUFFER,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
}

/** The full SHA, or a message naming what did not resolve. */
export function resolveCommit(repo: string, ref: string): string {
  try {
    return git(repo, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]).trim()
  } catch {
    throw new Error(`${ref} is not a commit in ${repo}`)
  }
}

/** A commit's first parent, or null for a root commit. */
export function firstParent(repo: string, commit: string): string | null {
  const parents = git(repo, ['rev-list', '--parents', '-n', '1', commit]).trim().split(/\s+/)
  return parents[1] ?? null
}

/** The hunks of a direct diff of two trees; a null `base` diffs against the empty tree. */
export function diffHunks(repo: string, base: string | null, head: string): Hunk[] {
  return parseUnified(git(repo, ['diff', ...DIFF_FLAGS, base ?? EMPTY_TREE, head, '--']))
}

/**
 * The merge base of two commits, a full SHA, or a message saying they share no history. A
 * pull request's diff runs from the merge base of its base branch and its head: the
 * three-dot diff GitHub draws and anchors review comments to.
 */
export function mergeBase(repo: string, a: string, b: string): string {
  try {
    return git(repo, ['merge-base', a, b]).trim()
  } catch {
    throw new Error(`${a} and ${b} share no history in ${repo}`)
  }
}

/**
 * The paths that differ between `from` and the working tree, uncommitted edits and
 * untracked files included, in path order. Ignored files are not changes.
 */
export function changedFiles(repo: string, from: string): ChangedFile[] {
  const tracked = git(repo, ['diff', '--name-status', '-z', '--no-renames', from, '--'])
  const fields = tracked.split('\0')
  const out: ChangedFile[] = []
  for (let i = 0; i + 1 < fields.length; i += 2) {
    const code = fields[i] ?? ''
    const file = fields[i + 1] ?? ''
    const status = code === 'A' ? 'added' : code === 'D' ? 'deleted' : 'modified'
    out.push({ path: file, status })
  }
  for (const file of untracked(repo)) out.push({ path: file, status: 'added' })
  return out.toSorted((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
}

function untracked(repo: string, paths: readonly string[] = []): string[] {
  return git(repo, ['ls-files', '-z', '--others', '--exclude-standard', '--', ...paths])
    .split('\0')
    .filter((f) => f !== '')
}

/**
 * The hunks from `from` to the working tree, uncommitted edits included, each untracked
 * file as a hunk that adds it whole. Only `paths` when any are given.
 */
export function workingHunks(repo: string, from: string, paths: readonly string[] = []): Hunk[] {
  const tracked = parseUnified(git(repo, ['diff', ...DIFF_FLAGS, from, '--', ...paths]))
  // `git diff` never shows an untracked file, and `add -N` would write to the index, which
  // a reader must not touch, so each is diffed against /dev/null outside the index.
  const added = untracked(repo, paths).flatMap((f) => parseUnified(noIndex(repo, f)))
  return [...tracked, ...added].toSorted((a, b) =>
    a.file === b.file ? a.index - b.index : a.file < b.file ? -1 : 1,
  )
}

/** `git diff --no-index` exits 1 when the two sides differ, which here they always do. */
function noIndex(repo: string, file: string): string {
  const run = spawnSync(
    'git',
    ['-C', repo, ...PINNED, 'diff', '--no-index', ...DIFF_FLAGS, '--', '/dev/null', file],
    { encoding: 'utf8', maxBuffer: MAX_BUFFER },
  )
  if (run.status !== 0 && run.status !== 1) {
    throw new Error(`git diff --no-index ${file}: ${run.stderr.trim() || 'failed'}`)
  }
  return run.stdout
}

/**
 * A file's text at a commit, or null when the commit has no file there or it is not text.
 * `cat-file blob` refuses a directory, which `show` would list, and reads the file as it is
 * stored, so no textconv or filter changes a line number.
 */
export function fileAt(repo: string, commit: string, file: string): string | null {
  let text: string
  try {
    text = git(repo, ['cat-file', 'blob', `${commit}:${file}`])
  } catch {
    return null
  }
  return text.includes('\0') ? null : text
}
