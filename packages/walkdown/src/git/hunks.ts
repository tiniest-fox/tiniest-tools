import { execFileSync } from 'node:child_process'
import type { Hunk } from './resolve.ts'

/** A diff from `base` to `head`, both full SHAs. */
export interface DiffHunks {
  readonly head: string
  /** `null` for a root commit's own diff, which is against the empty tree. */
  readonly base: string | null
  readonly hunks: readonly Hunk[]
}

/**
 * The code a record resolves against: its diff's hunks, none for a snapshot, and each file
 * its source references name, read whole at `head`. A file missing there, or not text, is
 * left out, and a reference to it does not resolve.
 */
export interface RecordCode extends DiffHunks {
  readonly sources: readonly Hunk[]
}

const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904'

/*
 * Every flag that moves a hunk boundary is pinned here, in the one call that `hunks`,
 * `check` and `build` share. A hunk id is `path#n`, so anything that splits, merges or
 * reorders hunks — the diff algorithm, context lines, rename detection, the user's
 * `diff.*` config, an external diff driver, textconv — changes every id after it in
 * that file, and a record written last month stops resolving. Each `-c` overrides the
 * user's config; each `--` flag overrides a default the config cannot reach.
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

function git(repo: string, args: readonly string[]): string {
  return execFileSync('git', ['-C', repo, ...PINNED, ...args], {
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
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

/**
 * The hunks of `base..head`, with stable ids: a direct diff of the two trees, never from
 * their merge base, which `base...head` would take and which moves when `base`'s branch
 * does. A ref with no `..` is one commit, diffed against its first parent, or against the
 * empty tree for a root commit.
 */
export function hunksOf(repo: string, range: string): DiffHunks {
  if (range.includes('...')) {
    throw new Error(`${range} diffs from a merge base; write base..head, with two dots`)
  }
  const dots = range.indexOf('..')
  const head = resolveCommit(repo, dots < 0 ? range : range.slice(dots + 2))
  const base = dots < 0 ? firstParent(repo, head) : resolveCommit(repo, range.slice(0, dots))
  return { head, base, hunks: diffHunks(repo, base, head) }
}

function firstParent(repo: string, commit: string): string | null {
  const parents = git(repo, ['rev-list', '--parents', '-n', '1', commit]).trim().split(/\s+/)
  return parents[1] ?? null
}

function diffHunks(repo: string, base: string | null, head: string): Hunk[] {
  return parseUnified(git(repo, ['diff', ...DIFF_FLAGS, base ?? EMPTY_TREE, head, '--']))
}

/**
 * What a record resolves against: `base..head`'s hunks, or for a snapshot, which names no
 * `base`, none; and each of `files` read at `head`.
 */
export function recordCode(
  repo: string,
  anchor: { readonly base?: string | undefined; readonly head: string },
  files: readonly string[],
): RecordCode {
  const head = resolveCommit(repo, anchor.head)
  const base = anchor.base === undefined ? null : resolveCommit(repo, anchor.base)
  const hunks = base === null ? [] : diffHunks(repo, base, head)
  return { head, base, hunks, sources: files.flatMap((f) => sourceAt(repo, head, f) ?? []) }
}

/**
 * A file at a commit as a hunk of context lines numbered from 1, or null when the commit
 * has no file there or it is not text. `cat-file blob` refuses a directory, which `show`
 * would list. Read as it is stored, so no textconv or filter changes a line number.
 */
function sourceAt(repo: string, commit: string, file: string): Hunk | null {
  let text: string
  try {
    text = git(repo, ['cat-file', 'blob', `${commit}:${file}`])
  } catch {
    return null
  }
  if (text.includes('\0')) return null
  const lines = text.split('\n')
  // The split leaves an empty string after a final newline, which is not a line.
  if (lines.at(-1) === '') lines.pop()
  return {
    id: file,
    file,
    index: 0,
    header: '',
    oldStart: 1,
    newStart: 1,
    lines: lines.map((l) => ` ${l}`),
    at: commit,
  }
}

/*
 * A unified diff, taken apart. Only what an id needs: the file each hunk belongs to and
 * the order of hunks within it. Binary files have no hunks and are skipped; a deleted
 * file keeps its old path, since the new one is /dev/null.
 */
function parseUnified(patch: string): Hunk[] {
  const hunks: Hunk[] = []
  let file: string | null = null
  let index = 0
  let current: { header: string; oldStart: number; newStart: number; lines: string[] } | null = null

  const flush = (): void => {
    if (current === null || file === null) return
    index += 1
    hunks.push({ id: `${file}#${index}`, file, index, ...current })
    current = null
  }

  for (const line of patch.split('\n')) {
    if (line.startsWith('diff --git ')) {
      flush()
      file = null
      index = 0
      continue
    }
    if (line.startsWith('+++ ')) {
      const named = line.slice(4)
      if (named !== '/dev/null') file = named.replace(/^b\//, '')
      continue
    }
    if (line.startsWith('--- ')) {
      const named = line.slice(4)
      if (named !== '/dev/null' && file === null) file = named.replace(/^a\//, '')
      continue
    }
    const at = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line)
    if (at !== null) {
      flush()
      current = { header: line, oldStart: Number(at[1]), newStart: Number(at[2]), lines: [] }
      continue
    }
    if (
      current !== null &&
      (line.startsWith(' ') || line.startsWith('+') || line.startsWith('-') || line === '')
    ) {
      // A trailing empty string is the split's artefact after the final newline, not a
      // line of the hunk. `\ No newline at end of file` is dropped too: it is a marker,
      // not code, and a slice counting it would be off by one.
      if (line !== '') current.lines.push(line)
    }
  }
  flush()
  return hunks
}
