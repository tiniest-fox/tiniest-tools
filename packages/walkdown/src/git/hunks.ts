import { fileAt, firstParent, hunksBetween, resolveCommit } from '@tiniestfox/kit/diff'
import type { Hunk } from './resolve.ts'

/*
 * The one diff `hunks`, `check` and `build` share, read through the kit's pinned runner.
 * A hunk id is `path#n`, so the kit's pinned `git diff` flags are what keep a record
 * written last month resolving; they live there because walkdown is not the only reader.
 */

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
  return { head, base, hunks: hunksBetween(repo, base, head) }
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
  const hunks = base === null ? [] : hunksBetween(repo, base, head)
  return { head, base, hunks, sources: files.flatMap((f) => sourceAt(repo, head, f) ?? []) }
}

/** A file at a commit as a hunk of context lines numbered from 1, or null when it is not there as text. */
function sourceAt(repo: string, commit: string, file: string): Hunk | null {
  const text = fileAt(repo, commit, file)
  if (text === null) return null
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
