import type { Hunk } from '@tiniestfox/kit/hunk'
import type { Runs } from '@tiniestfox/kit/ui/syntax'
import { formatRange, type Range } from './format.ts'
import type { FileStatus } from './model.ts'

/*
 * A file as the review reads it: every line of the head, with the pull request's removed
 * lines set in where the diff puts them. A range on the head picks lines out of this by
 * their new numbers, and the removed lines that sit between them; a range on the old side
 * picks removed lines by their numbers at the merge base. Pure, so coverage and the
 * staleness test work on it without git.
 */

export interface CodeRow {
  readonly sign: ' ' | '+' | '-'
  readonly text: string
  readonly old: number | null
  readonly new: number | null
  /** Inside a hunk of the pull request's diff. */
  readonly inDiff: boolean
  /** How many head lines come before this row: a removed row sits after head line `after`. */
  readonly after: number
  readonly runs?: Runs
}

export interface FileCode {
  readonly path: string
  readonly status: FileStatus
  readonly rows: readonly CodeRow[]
  /** The file's lines at the head; 0 for a file the pull request deletes. */
  readonly length: number
}

/** The pull request's code: its diff from the merge base, and the files a record names. */
export interface Code {
  /** The merge base, a full SHA. */
  readonly base: string
  readonly head: string
  /** The files the diff touches, in its order. */
  readonly changed: readonly string[]
  /** Every file read, keyed by path: the changed ones, and any other a record names. */
  readonly files: ReadonlyMap<string, FileCode>
}

/** How many old-side and new-side lines a hunk holds. */
export function countsOf(h: Hunk): { old: number; new: number } {
  let o = 0
  let n = 0
  for (const l of h.lines) {
    if (l.startsWith('-')) o += 1
    else if (l.startsWith('+')) n += 1
    else {
      o += 1
      n += 1
    }
  }
  return { old: o, new: n }
}

/**
 * Where a hunk's first old and new lines are. A side with no lines names the line before
 * the change (`-5,0` is "after old line 5"), so its first line is the next one.
 */
export function startsOf(h: Hunk): { old: number; new: number } {
  const c = countsOf(h)
  return {
    old: c.old === 0 ? h.oldStart + 1 : h.oldStart,
    new: c.new === 0 ? h.newStart + 1 : h.newStart,
  }
}

/** A hunk's body lines with the old and new numbers each holds; null on the side it is not on. */
export function hunkLines(
  h: Hunk,
): { sign: CodeRow['sign']; text: string; old: number | null; new: number | null }[] {
  const start = startsOf(h)
  let o = start.old
  let n = start.new
  return h.lines.map((l) => {
    const text = l.slice(1)
    if (l.startsWith('+')) return { sign: '+', text, old: null, new: n++ }
    if (l.startsWith('-')) return { sign: '-', text, old: o++, new: null }
    return { sign: ' ', text, old: o++, new: n++ }
  })
}

interface FileInput {
  readonly path: string
  readonly status: FileStatus
  /** The file's hunks in order; none for a file the diff does not touch. */
  readonly hunks: readonly Hunk[]
  /** The file's lines at the head; null for a file the pull request deletes. */
  readonly head: readonly string[] | null
  readonly headRuns?: readonly Runs[] | null
  readonly oldRuns?: readonly Runs[] | null
}

/** A file's rows: the head's lines with the diff's removed lines set in. */
export function fileCode(input: FileInput): FileCode {
  const rows: CodeRow[] = []
  const head = input.head ?? []
  const runs = (side: 'old' | 'new', n: number): { runs?: Runs } => {
    const found = (side === 'old' ? input.oldRuns : input.headRuns)?.[n - 1]
    return found === undefined ? {} : { runs: found }
  }
  let n = 1
  let o = 1
  const context = (): void => {
    rows.push({
      sign: ' ',
      text: head[n - 1] ?? '',
      old: o,
      new: n,
      inDiff: false,
      after: n - 1,
      ...runs('new', n),
    })
    n += 1
    o += 1
  }
  for (const h of input.hunks) {
    const start = startsOf(h)
    while (n < start.new && input.head !== null) context()
    o = start.old
    n = start.new
    for (const l of hunkLines(h)) {
      const side = l.new === null ? runs('old', l.old ?? 0) : runs('new', l.new)
      rows.push({ ...l, inDiff: true, after: l.new === null ? n - 1 : l.new - 1, ...side })
      if (l.new !== null) n = l.new + 1
    }
    o = start.old + countsOf(h).old
  }
  if (input.head !== null) while (n <= head.length) context()
  return { path: input.path, status: input.status, rows, length: head.length }
}

/** The rows a range picks out of a file, by index, or a message saying why it picks none. */
export function select(file: FileCode, range: Range): number[] | string {
  const picked: number[] = []
  if (range.side === 'new') {
    if (file.status === 'deleted')
      return `${file.path} is deleted at the head: name its lines old N-M, or leave lines out`
    if (range.to > file.length)
      return `${file.path} has ${file.length} lines at the head; ${formatRange(range)} runs past them`
    for (const [i, r] of file.rows.entries()) {
      const inside =
        r.new === null
          ? r.after >= range.from - 1 && r.after <= range.to
          : r.new >= range.from && r.new <= range.to
      if (inside) picked.push(i)
    }
    return picked
  }
  for (let line = range.from; line <= range.to; line++) {
    const i = file.rows.findIndex((r) => r.sign === '-' && r.old === line)
    if (i < 0)
      return `old ${line} is not a removed line of ${file.path}: name a line the head still has by its number there`
    picked.push(i)
  }
  return picked
}

/** Every row of the file's hunks, for a piece that names no lines. */
export function wholeDiff(file: FileCode): number[] | string {
  const picked = file.rows.flatMap((r, i) => (r.inDiff ? [i] : []))
  return picked.length > 0 ? picked : `${file.path} has no changes: name the lines to show`
}

/** A changed row's key, `+N` or `-N`, the same in every piece that shows it; null for context. */
export const changeKey = (r: CodeRow): string | null =>
  r.sign === '+' ? `+${r.new}` : r.sign === '-' ? `-${r.old}` : null
