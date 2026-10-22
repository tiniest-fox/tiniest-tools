import { changeKey, select, wholeDiff, type Code, type FileCode } from './code.ts'
import { formatRange, OTHER, type Range } from './format.ts'
import type {
  Group,
  LineRow,
  MarginRecord,
  Mark,
  Piece,
  RecordGroup,
  Remark,
  Row,
} from './model.ts'
import { error, type Problem } from './problems.ts'

/*
 * A record laid over the pull request's code: each group's pieces resolved to the rows
 * they show, and every changed line no piece shows gathered into Other, so every changed
 * line is reachable from the page. A range that names no code, and a note or concern on
 * lines its group does not show, is a problem at the line that wrote it.
 */

/** Lines of one file left for Other, as an author would name them. */
export interface Uncovered {
  readonly path: string
  readonly lines: readonly string[]
}

export interface Covered {
  /** The record's groups, then Other when any changed line is left for it. */
  readonly groups: readonly Group[]
  readonly problems: readonly Problem[]
  readonly uncovered: readonly Uncovered[]
}

/** Rows of Other's pieces kept around each uncovered line, so it is read in its place. */
const OTHER_CONTEXT = 3

interface Resolved {
  readonly group: RecordGroup
  /** Each piece's rows, by index into its file's rows; null for a piece that failed. */
  readonly picked: readonly (readonly number[] | null)[]
}

export function cover(record: MarginRecord, code: Code): Covered {
  const problems: Problem[] = []
  const resolved = record.groups.map((g) => resolveGroup(g, code, problems))
  /** Which groups show each changed row: `path` → change key → group ids. */
  const owners = new Map<string, Map<string, string[]>>()
  for (const r of resolved) {
    for (const [i, piece] of r.group.pieces.entries()) {
      const file = code.files.get(piece.path)
      const picked = r.picked[i]
      if (file === undefined || picked === undefined || picked === null) continue
      const byKey = owners.get(piece.path) ?? new Map<string, string[]>()
      owners.set(piece.path, byKey)
      claim(byKey, file, picked, r.group.id)
    }
  }
  const ownersOf = (path: string, key: string): readonly string[] =>
    owners.get(path)?.get(key) ?? [OTHER]
  const groups = resolved.map((r) => groupOf(r, code, ownersOf, problems))
  const other = otherOf(code, owners, ownersOf)
  return {
    groups: other.pieces.length > 0 ? [...groups, other.group] : groups,
    problems,
    uncovered: other.uncovered,
  }
}

/** Marks each changed row of `picked` as shown by group `id`. */
function claim(
  byKey: Map<string, string[]>,
  file: FileCode,
  picked: readonly number[],
  id: string,
): void {
  for (const k of picked) {
    const row = file.rows[k]
    const key = row === undefined ? null : changeKey(row)
    if (key === null) continue
    const ids = byKey.get(key) ?? []
    if (!ids.includes(id)) ids.push(id)
    byKey.set(key, ids)
  }
}

function resolveGroup(group: RecordGroup, code: Code, problems: Problem[]): Resolved {
  const picked = group.pieces.map((piece) => {
    const file = code.files.get(piece.path)
    if (file === undefined) {
      problems.push(
        error(piece.at, `no file ${piece.path} at the head, and the diff does not touch it`),
      )
      return null
    }
    if (piece.ranges === null) {
      const whole = wholeDiff(file)
      if (typeof whole === 'string') problems.push(error(piece.at, whole))
      return typeof whole === 'string' ? null : whole
    }
    const rows = new Set<number>()
    for (const { range, at } of piece.ranges) {
      const got = select(file, range)
      if (typeof got === 'string') problems.push(error(at, got))
      else for (const i of got) rows.add(i)
    }
    return [...rows].toSorted((a, b) => a - b)
  })
  return { group, picked }
}

type OwnersOf = (path: string, key: string) => readonly string[]

function groupOf(r: Resolved, code: Code, ownersOf: OwnersOf, problems: Problem[]): Group {
  const pieces: Piece[] = []
  for (const [i, piece] of r.group.pieces.entries()) {
    const file = code.files.get(piece.path)
    const picked = r.picked[i]
    if (file === undefined || picked === undefined || picked === null) continue
    pieces.push(pieceOf(file, picked, piece.reason, ownersOf))
  }
  const shown = (m: Remark, kind: string): Mark | null => {
    const missing = unshown(pieces, m.path, m.range)
    if (missing === null) return markOf(m)
    problems.push(
      error(
        m.at,
        `${missing} of ${m.path} is in no piece of this group: a ${kind} is drawn beside lines its group shows`,
      ),
    )
    return null
  }
  return {
    id: r.group.id,
    title: r.group.title,
    text: r.group.text,
    other: false,
    pieces,
    notes: r.group.notes.flatMap((n) => shown(n, 'note') ?? []),
    concerns: r.group.concerns.flatMap((c) => shown(c, 'concern') ?? []),
  }
}

const markOf = (m: Remark): Mark => ({
  path: m.path,
  side: m.range.side,
  from: m.range.from,
  to: m.range.to,
  text: m.text,
})

/** The first line of `range` that no piece of `path` shows, as written; null when all are shown. */
function unshown(pieces: readonly Piece[], path: string, range: Range): string | null {
  const lines = new Set<number>()
  for (const p of pieces) {
    if (p.path !== path) continue
    for (const row of p.rows) {
      const n =
        row.kind === 'line'
          ? range.side === 'new'
            ? row.new
            : row.sign === '-'
              ? row.old
              : null
          : null
      if (n !== null) lines.add(n)
    }
  }
  for (let n = range.from; n <= range.to; n++) {
    if (!lines.has(n)) return formatRange({ side: range.side, from: n, to: n })
  }
  return null
}

/** A piece's rows: the picked rows in file order, with a gap row wherever rows are skipped. */
function pieceOf(
  file: FileCode,
  picked: readonly number[],
  reason: string | null,
  ownersOf: OwnersOf,
): Piece {
  const rows: Row[] = []
  let added = 0
  let removed = 0
  let last = -1
  const gap = (from: number, to: number): void => {
    if (to < from) return
    rows.push(gapOf(file, from, to, ownersOf))
  }
  for (const k of picked) {
    const row = file.rows[k]
    if (row === undefined) continue
    gap(last + 1, k - 1)
    last = k
    if (row.sign === '+') added += 1
    if (row.sign === '-') removed += 1
    const line: LineRow = {
      kind: 'line',
      sign: row.sign,
      text: row.text,
      old: row.old,
      new: row.new,
      inDiff: row.inDiff,
      ...(row.runs === undefined ? {} : { runs: row.runs }),
    }
    rows.push(line)
  }
  gap(last + 1, file.rows.length - 1)
  return { path: file.path, reason, status: file.status, added, removed, rows }
}

function gapOf(file: FileCode, from: number, to: number, ownersOf: OwnersOf): Row {
  const skipped = file.rows.slice(from, to + 1)
  const numbers = skipped.flatMap((r) => (r.new === null ? [] : [r.new]))
  const changedIn: string[] = []
  for (const r of skipped) {
    const key = changeKey(r)
    if (key === null) continue
    for (const id of ownersOf(file.path, key)) if (!changedIn.includes(id)) changedIn.push(id)
  }
  return {
    kind: 'gap',
    from: numbers.length === 0 ? null : Math.min(...numbers),
    to: numbers.length === 0 ? null : Math.max(...numbers),
    changedIn,
  }
}

/** Other: each changed file's rows no group shows, with a little of the hunk around them. */
function otherOf(
  code: Code,
  owners: ReadonlyMap<string, ReadonlyMap<string, readonly string[]>>,
  ownersOf: OwnersOf,
): { group: Group; pieces: readonly Piece[]; uncovered: readonly Uncovered[] } {
  const pieces: Piece[] = []
  const uncovered: Uncovered[] = []
  for (const path of code.changed) {
    const file = code.files.get(path)
    if (file === undefined) continue
    const byKey = owners.get(path)
    const free = file.rows.flatMap((r, i) => {
      const key = changeKey(r)
      return key !== null && byKey?.has(key) !== true ? [i] : []
    })
    if (free.length === 0) continue
    const kept = new Set(
      free.flatMap((i) =>
        Array.from({ length: 2 * OTHER_CONTEXT + 1 }, (_, d) => i - OTHER_CONTEXT + d).filter(
          (k) => file.rows[k]?.inDiff === true,
        ),
      ),
    )
    pieces.push(
      pieceOf(
        file,
        [...kept].toSorted((a, b) => a - b),
        null,
        ownersOf,
      ),
    )
    uncovered.push({ path, lines: spans(free.flatMap((i) => file.rows[i] ?? [])) })
  }
  const group: Group = {
    id: OTHER,
    title: 'Other',
    text: '',
    other: true,
    pieces,
    notes: [],
    concerns: [],
  }
  return { group, pieces, uncovered }
}

/** Changed rows as ranges an author would write: `12-15`, `old 3-4`. */
function spans(
  rows: readonly { sign: string; old: number | null; new: number | null }[],
): string[] {
  const out: { side: Range['side']; from: number; to: number }[] = []
  for (const r of rows) {
    const side = r.sign === '-' ? 'old' : 'new'
    const n = side === 'old' ? r.old : r.new
    if (n === null) continue
    const last = out.at(-1)
    if (last?.side === side && last.to + 1 === n) last.to = n
    else out.push({ side, from: n, to: n })
  }
  return out.map(formatRange)
}

/**
 * Notes in one group whose lines meet, and concerns on the same line: each is a problem at
 * the later one. Notes sit in one column beside the code, each held level with its first
 * line and tied to its lines by a bar, so two over the same lines draw as one bar with two
 * texts and neither says which lines are its own. A concern inside a note is not an overlap:
 * it hangs under that note by design. Only `check` and `push` ask, so a record pushed before
 * the rule still draws rather than reading as stale.
 */
export function overlaps(record: MarginRecord, code: Code): Problem[] {
  return record.groups.flatMap((g) => [
    ...meeting(
      g.notes,
      code,
      'notes on the same lines cannot be told apart; merge them, or give each its own lines',
    ),
    ...meeting(g.concerns, code, 'one line carries one concern; merge them'),
  ])
}

/** The remarks of one kind in one group that meet an earlier one, each a problem saying `why`. */
function meeting(remarks: readonly Remark[], code: Code, why: string): Problem[] {
  const problems: Problem[] = []
  const seen: { remark: Remark; from: number; to: number }[] = []
  for (const remark of remarks) {
    const file = code.files.get(remark.path)
    const span = file === undefined ? null : spanOf(file, remark.range)
    if (span === null) continue
    const met = seen.find(
      (s) => s.remark.path === remark.path && s.from <= span.to && span.from <= s.to,
    )
    if (met === undefined) seen.push({ remark, ...span })
    else
      problems.push(
        error(
          remark.at,
          `${formatRange(remark.range)} of ${remark.path} meets ${met.remark.at.path} (${formatRange(met.remark.range)}): ${why}`,
        ),
      )
  }
  return problems
}

/**
 * The first and last of the file's rows a range names exactly: head lines by their number,
 * or removed lines by theirs. Not `select`'s rows, which keep the removed lines just outside
 * a range beside it, so `1-5` and `6-9` would meet on the lines removed between them.
 */
function spanOf(file: FileCode, range: Range): { from: number; to: number } | null {
  const rows = file.rows.flatMap((r, i) => {
    const n = range.side === 'new' ? r.new : r.sign === '-' ? r.old : null
    return n !== null && n >= range.from && n <= range.to ? [i] : []
  })
  const from = rows.at(0)
  const to = rows.at(-1)
  return from === undefined || to === undefined ? null : { from, to }
}
