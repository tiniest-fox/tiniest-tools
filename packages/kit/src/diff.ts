import { execFileSync, spawnSync } from 'node:child_process'

/*
 * A diff read from git with every flag that moves a hunk boundary pinned, between two
 * commits or between a commit and the working tree, and a file read as one commit stores
 * it. Unlike `git.ts`, which answers a question git may have no answer to with `null`,
 * this runner throws: a diff that fails is a wrong answer, not a missing one.
 */

/**
 * One hunk of a unified diff, numbered within its file. A tool that names hunks by
 * `path#n` (walkdown does) depends on the numbering never moving, which is what the
 * pinned flags below are for.
 */
export interface DiffHunk {
  /** `path#n`: the file, then the hunk's 1-based number within that file's diff. */
  readonly id: string
  readonly file: string
  readonly index: number
  /** The `@@ -a,b +c,d @@ context` line, verbatim. */
  readonly header: string
  readonly oldStart: number
  readonly newStart: number
  /** The body lines with their ` `, `+` or `-` prefix. */
  readonly lines: readonly string[]
}

/** A path that differs between a commit and the working tree. */
export interface ChangedFile {
  /** `/`-separated, from the repository root. */
  readonly path: string
  /** Untracked files are `added`; a type change or an unmerged path is `modified`. */
  readonly status: 'added' | 'modified' | 'deleted'
}

const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904'

/*
 * Every flag that moves a hunk boundary is pinned here, in the one runner every diff goes
 * through. A hunk id is `path#n`, so anything that splits, merges or reorders hunks — the
 * diff algorithm, context lines, rename detection, the user's `diff.*` config, an external
 * diff driver, textconv — changes every id after it in that file, and a walkdown record
 * written last month stops resolving. Each `-c` overrides the user's config; each `--`
 * flag overrides a default the config cannot reach. Add a flag when git grows a default
 * that moves a boundary; never remove one.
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

/**
 * The commit `HEAD` shares with `base`, as a full SHA, or null when they share none. A
 * diff against the working tree has no three-dot form, so a change measured from where it
 * left `base` resolves this first and diffs from the SHA.
 */
export function mergeBase(repo: string, base: string): string | null {
  const from = resolveCommit(repo, base)
  try {
    return git(repo, ['merge-base', from, 'HEAD']).trim()
  } catch {
    // `merge-base` exits 1 with nothing to say when the histories never meet.
    return null
  }
}

/**
 * The hunks of a direct diff of two trees, `base` to `head`; `base` null diffs against the
 * empty tree, as a root commit's own diff is.
 */
export function hunksBetween(repo: string, base: string | null, head: string): DiffHunk[] {
  return parseUnified(git(repo, ['diff', ...DIFF_FLAGS, base ?? EMPTY_TREE, head, '--']))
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
export function workingHunks(
  repo: string,
  from: string,
  paths: readonly string[] = [],
): DiffHunk[] {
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
 * A file's text as `commit` stores it, or null when the commit has no file there or it is
 * not text. `cat-file blob` refuses a directory, which `show` would list, and reads what
 * is stored, so no textconv or filter changes a line number.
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

/*
 * A unified diff, taken apart. Only what an id needs: the file each hunk belongs to and
 * the order of hunks within it. Binary files have no hunks and are skipped; a deleted
 * file keeps its old path, since the new one is /dev/null.
 */
function parseUnified(patch: string): DiffHunk[] {
  const hunks: DiffHunk[] = []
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
