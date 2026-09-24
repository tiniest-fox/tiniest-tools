import { execFileSync } from 'node:child_process'
import type { Hunk } from './resolve.ts'

export interface CommitHunks {
  readonly commit: string
  /** `null` for a root commit, which is diffed against the empty tree. */
  readonly parent: string | null
  readonly hunks: readonly Hunk[]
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

/** The commit's hunks against its first parent, with stable ids. */
export function hunksOf(repo: string, ref: string): CommitHunks {
  const commit = resolveCommit(repo, ref)
  const parents = git(repo, ['rev-list', '--parents', '-n', '1', commit])
    .trim()
    .split(/\s+/)
    .slice(1)
  const parent = parents[0] ?? null
  const patch = git(repo, ['diff', ...DIFF_FLAGS, parent ?? EMPTY_TREE, commit, '--'])
  return { commit, parent, hunks: parseUnified(patch) }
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
