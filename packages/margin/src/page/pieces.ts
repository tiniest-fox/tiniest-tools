import type { Draft, Group, LineRow, Mark, Piece, Review } from '../record/model.ts'
import { draftKey, type PageDraft } from './drafts.ts'

/*
 * What the page works out from a group and its pieces before drawing: which drawn rows a
 * note or concern is about, how concerns pair with notes, and the counts the rail and the
 * tree show. A note names lines on one side of the diff; the overlay places rows by the
 * drawn rows' order, so each range becomes the rows it covers, by index in the piece.
 */

/**
 * A range as a record writes it, `12-30` or `old 7`: `format.ts`'s `formatRange`, written
 * out so the page's bundle does not carry the schemas beside it.
 */
function formatRange(r: Pick<Mark, 'side' | 'from' | 'to'>): string {
  const span = r.from === r.to ? `${r.from}` : `${r.from}-${r.to}`
  return r.side === 'old' ? `old ${span}` : span
}

/** The line a row's draft is on: the head's number, or the merge base's for a removed line. */
export function anchorOf(path: string, row: LineRow): Pick<Draft, 'path' | 'line' | 'side'> {
  return row.sign === '-' || row.new === null
    ? { path, line: row.old ?? 0, side: 'LEFT' }
    : { path, line: row.new, side: 'RIGHT' }
}

/** The indices of `piece`'s rows that `mark` names. */
export function rowsOf(piece: Piece, mark: Mark): number[] {
  if (mark.path !== piece.path) return []
  return piece.rows.flatMap((row, i) => {
    if (row.kind !== 'line') return []
    const n = mark.side === 'new' ? row.new : row.sign === '-' ? row.old : null
    return n !== null && n >= mark.from && n <= mark.to ? [i] : []
  })
}

/** A concern hung under a note: the line it is about, and where a comment on it goes. */
export interface Attached {
  readonly row: number
  readonly label: string
  readonly text: string
  readonly anchor: Pick<Draft, 'path' | 'line' | 'side'>
}

/**
 * A note or a lone concern, as the overlay places it and the page draws its row: the kit's
 * `Note` (`ui/annotated`), written out because that file is JSX and this one is read by Node.
 */
export interface PieceNote {
  readonly id: string
  /** The first and last of the piece's rows it is about, by index. */
  readonly from: number
  readonly to: number
  readonly tag: string
  readonly tone?: 'risk'
  /** Rows its bar picks out: the lines of the concerns hung under it. */
  readonly marks?: readonly number[]
  readonly text: string
  /** A concern no note's range holds, drawn as a row of its own. */
  readonly concern: boolean
  readonly anchor: Pick<Draft, 'path' | 'line' | 'side'>
  readonly attached: readonly Attached[]
}

const anchorAt = (piece: Piece, i: number): Pick<Draft, 'path' | 'line' | 'side'> => {
  const row = piece.rows[i]
  return row?.kind === 'line'
    ? anchorOf(piece.path, row)
    : { path: piece.path, line: 0, side: 'RIGHT' }
}

/**
 * The group's notes and concerns on this piece's rows, in the order of their lines. A
 * concern whose line falls in a note's range hangs under that note, its line a mark on the
 * note's bar; the page pairs them by range, so the record carries no link between them.
 */
export function notesOf(group: Group, piece: Piece): PieceNote[] {
  const notes = group.notes.flatMap((m) => {
    const at = rowsOf(piece, m)
    const from = at[0]
    const to = at.at(-1)
    return from === undefined || to === undefined ? [] : [{ m, from, to }]
  })
  const lone: PieceNote[] = []
  const attached = new Map<number, Attached[]>()
  for (const c of group.concerns) {
    const row = rowsOf(piece, c)[0]
    if (row === undefined) continue
    const holder = notes.findIndex(
      (n) => n.m.side === c.side && c.from >= n.m.from && c.from <= n.m.to,
    )
    const anchor = anchorAt(piece, row)
    if (holder === -1) {
      lone.push({
        id: `concern:${c.side}:${c.from}`,
        from: row,
        to: row,
        tag: formatRange(c),
        tone: 'risk',
        text: c.text,
        concern: true,
        anchor,
        attached: [],
      })
      continue
    }
    const label = c.side === 'old' ? `old line ${c.from}` : `line ${c.from}`
    attached.set(holder, [...(attached.get(holder) ?? []), { row, label, text: c.text, anchor }])
  }
  const placed: PieceNote[] = notes.map((n, i) => {
    const hung = attached.get(i) ?? []
    return {
      id: `note:${n.m.side}:${n.m.from}-${n.m.to}:${i}`,
      from: n.from,
      to: n.to,
      tag: formatRange(n.m),
      marks: hung.map((a) => a.row),
      text: n.m.text,
      concern: false,
      anchor: anchorAt(piece, n.from),
      attached: hung,
    }
  })
  return [...placed, ...lone].toSorted((a, b) => a.from - b.from)
}

/** The group's concerns on lines these pieces draw. */
export const concernsIn = (group: Group, pieces: readonly Piece[]): number =>
  group.concerns.filter((c) => pieces.some((p) => rowsOf(p, c).length > 0)).length

/** The drafts on lines these pieces draw. */
export function draftsIn(drafts: readonly PageDraft[], pieces: readonly Piece[]): number {
  const keys = new Set(
    pieces.flatMap((p) =>
      p.rows.flatMap((r) => (r.kind === 'line' ? [draftKey(anchorOf(p.path, r))] : [])),
    ),
  )
  return drafts.filter((d) => keys.has(draftKey(d))).length
}

/** Changed lines Other holds. */
export const linesIn = (pieces: readonly Piece[]): number =>
  pieces.reduce((n, p) => n + p.added + p.removed, 0)

/** The record's groups, without Other. */
export const named = (review: Review): readonly Group[] => review.groups.filter((g) => !g.other)

/** A group's number on the page, `1` for the first; null for Other. */
export function numberOf(review: Review, id: string): number | null {
  const i = named(review).findIndex((g) => g.id === id)
  return i === -1 ? null : i + 1
}

/** The groups other than `group` that show part of `path`, by number; Other as `Other`. */
export function elsewhere(review: Review, group: Group, path: string): string[] {
  return review.groups
    .filter((g) => g.id !== group.id && g.pieces.some((p) => p.path === path))
    .map((g) => (g.other ? 'Other' : String(numberOf(review, g.id))))
}
