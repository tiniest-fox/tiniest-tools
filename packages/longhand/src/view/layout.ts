// # The code block's layout
//
// What a code block draws, worked out without React so it is tested in Node: which unchanged
// rows of a change fold away, and how a block is cut into chunks at its notes.

import type { Note, Row } from '../read/model.ts'

/** A row as drawn, or a run of unchanged rows folded behind one `⋯ N unchanged lines` row. */
export type Drawn = { readonly row: Row } | { readonly gap: readonly Row[]; readonly key: number }

/**
 * Unchanged runs more than `keep` lines from a change fold into one row. A fold's `key` is
 * its first row's place, so opening it is remembered by one number.
 */
export function fold(rows: readonly Row[], keep: number): Drawn[] {
  const near = (i: number): boolean =>
    rows.slice(Math.max(0, i - keep), i + keep + 1).some((r) => r.tone !== null)
  const out: Drawn[] = []
  let run: Row[] = []
  let key = 0
  const flush = () => {
    if (run.length > 1) out.push({ gap: run, key })
    else out.push(...run.map((row) => ({ row })))
    run = []
  }
  rows.forEach((row, i) => {
    if (near(i)) {
      flush()
      out.push({ row })
      return
    }
    if (run.length === 0) key = i
    run.push(row)
  })
  flush()
  return out
}

/** Every row drawn, none folded. */
export const unfolded = (rows: readonly Row[]): Drawn[] => rows.map((row) => ({ row }))

/** The folds opened, as their rows. */
export const opened = (drawn: readonly Drawn[], open: ReadonlySet<number>): Drawn[] =>
  drawn.flatMap((d): Drawn[] => ('gap' in d && open.has(d.key) ? unfolded(d.gap) : [d]))

/**
 * One grid row of a block: the rows from `from` to `to`, and the note beside them, which
 * covers the first `covered` of them.
 */
export interface Chunk {
  readonly from: number
  readonly to: number
  readonly note: Note | null
  /** The note's place among the block's notes, which lighting a note goes by. */
  readonly index: number | null
  readonly covered: number
}

/** Whether a drawn row is where a note on `line` starts. A deleted row starts none. */
const startsAt = (d: Drawn, line: number): boolean =>
  'row' in d && d.row.n === line && d.row.tone !== 'del'

/**
 * A block cut at each note's first row. A note whose first line is not drawn, or starts on a
 * row another note already took, is left out: the margin holds one note per first row.
 */
export function chunksOf(visible: readonly Drawn[], notes: readonly Note[]): Chunk[] {
  const sorted = notes.toSorted((a, b) => a.from - b.from)
  const starts = new Map<number, number>()
  sorted.forEach((a, i) => {
    const at = visible.findIndex((d) => startsAt(d, a.from))
    if (at >= 0 && !starts.has(at)) starts.set(at, i)
  })
  const cuts = [
    0,
    ...[...starts.keys()].filter((k) => k > 0).toSorted((a, b) => a - b),
    visible.length,
  ]
  return cuts.slice(0, -1).map((from, ci) => {
    const to = cuts[ci + 1] ?? visible.length
    const index = starts.get(from) ?? null
    const note = index === null ? null : (sorted[index] ?? null)
    const span = visible.slice(from, to)
    const end =
      note === null
        ? 0
        : span.findIndex(
            (d) => 'row' in d && d.row.n !== null && d.row.n > note.to && d.row.tone !== 'del',
          )
    return { from, to, note, index, covered: note === null ? 0 : end < 0 ? span.length : end }
  })
}
