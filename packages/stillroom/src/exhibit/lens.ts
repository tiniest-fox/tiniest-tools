import type {
  Cell,
  GoldCounts,
  GoldFilter,
  GoldMark,
  Lens,
  Rows,
  Where,
} from '../experiment/model.ts'
import { accepts, textOf, type Label } from './gold.ts'
import type { Table } from './table.ts'

/*
 * A lens over every row of a file, on the server: the page is sent one batch at a time and
 * never the file. Declarative on purpose — `where`, `sort`, `columns` — because the display
 * is drawn from what was filed, never from code the agent writes for the page.
 *
 * A table that joins to a gold set is filtered by it after the lens, over every row too, so
 * a gold filter's count is exact and agrees with the rows it lets through. The counts are of
 * the rows the lens lets through: the number beside a filter is what choosing it shows.
 *
 * The rows a lens and filter let through, in order, are kept for the last pair asked, so
 * paging through a 358,000-row file filters and sorts it once rather than once per batch.
 */

/** A table's join to its gold set: the labels, the key column and the column holding its answer. */
export interface Join {
  readonly labels: ReadonlyMap<string, Label>
  readonly key: string
  readonly answer: string | null
}

function num(c: Cell): number | null {
  if (typeof c === 'number') return c
  if (typeof c === 'string' && c.trim() !== '') {
    const n = Number(c)
    return Number.isNaN(n) ? null : n
  }
  return null
}

const str = (c: Cell): string => (c === null ? '' : String(c))

function test(w: Where, v: Cell): boolean {
  const empty = v === null || v === ''
  const { op } = w
  if (op === 'empty') return empty
  if (op === 'nonempty') return !empty
  if (op === 'eq') return str(v) === str(w.value)
  if (op === 'neq') return str(v) !== str(w.value)
  if (op === 'contains') return str(v).toLowerCase().includes(str(w.value).toLowerCase())
  return compare(op, num(v), num(w.value))
}

function compare(op: 'gt' | 'gte' | 'lt' | 'lte', a: number | null, b: number | null): boolean {
  if (a === null || b === null) return false
  if (op === 'gt') return a > b
  if (op === 'gte') return a >= b
  if (op === 'lt') return a < b
  return a <= b
}

/** Numbers by value, then everything else as text; an empty cell sorts last either way. */
function order(a: Cell, b: Cell): number {
  const ea = a === null || a === ''
  const eb = b === null || b === ''
  if (ea || eb) return ea === eb ? 0 : ea ? 1 : -1
  const na = num(a)
  const nb = num(b)
  if (na !== null && nb !== null) return na - nb
  if (na !== null) return -1
  if (nb !== null) return 1
  const sa = str(a)
  const sb = str(b)
  return sa < sb ? -1 : sa > sb ? 1 : 0
}

/** The indices of the rows a lens lets through, in its order. */
export function select(table: Table, lens: Lens | null): number[] {
  const at = (col: string): number => table.columns.indexOf(col)
  const conditions = (lens?.where ?? []).map((w) => ({ w, i: at(w.col) }))
  const picked: number[] = []
  table.rows.forEach((row, n) => {
    if (conditions.every(({ w, i }) => test(w, i === -1 ? null : (row[i] ?? null)))) picked.push(n)
  })
  const sort = lens?.sort ?? null
  if (sort !== null) {
    const i = at(sort.col)
    const sign = sort.dir === 'desc' ? -1 : 1
    if (i !== -1) {
      picked.sort((x, y) => {
        const c = order(table.rows[x]?.[i] ?? null, table.rows[y]?.[i] ?? null)
        // Empty cells stay last whichever way the lens sorts; ties keep the file's order.
        const empties = (table.rows[x]?.[i] ?? '') === '' || (table.rows[y]?.[i] ?? '') === ''
        return (empties ? c : c * sign) || x - y
      })
    }
  }
  return picked
}

/** How many rows a lens lets through, over every row. */
export const countOf = (table: Table, lens: Lens): number => select(table, lens).length

function markOf(table: Table, join: Join, row: readonly Cell[]): GoldMark | null {
  const label = join.labels.get(textOf(row[table.columns.indexOf(join.key)]))
  if (label === undefined) return null
  const a = join.answer === null ? -1 : table.columns.indexOf(join.answer)
  const answer = a === -1 ? '' : textOf(row[a])
  // Compared as text, because a CSV cell always is one; a side left empty is not an answer.
  const agrees = answer === '' || label.label === '' ? null : accepts(label, answer)
  return { ...label, agrees }
}

function passes(filter: GoldFilter, mark: GoldMark | null): boolean {
  if (filter === 'unlabelled') return mark === null
  if (filter === 'disagrees') return mark?.agrees === false
  return mark?.split === filter
}

interface Selected {
  readonly table: Table
  readonly join: Join | null
  readonly key: string
  readonly picked: readonly number[]
  readonly marks: readonly (GoldMark | null)[] | null
  readonly gold: GoldCounts | null
}

let selected: Selected | null = null

function selectJoined(
  table: Table,
  lens: Lens | null,
  join: Join | null,
  filter: GoldFilter | null,
  key: string,
): Selected {
  const lensed = select(table, lens)
  if (join === null) return { table, join, key, picked: lensed, marks: null, gold: null }
  const all = lensed.map((n) => markOf(table, join, table.rows[n] ?? []))
  const count = (f: GoldFilter): number => all.filter((m) => passes(f, m)).length
  const splits: Record<string, { agree: number; disagree: number }> = {}
  for (const m of all) {
    if (m === null || m.agrees === null) continue
    const s = (splits[m.split] ??= { agree: 0, disagree: 0 })
    if (m.agrees) s.agree++
    else s.disagree++
  }
  const gold: GoldCounts = {
    tune: count('tune'),
    holdout: count('holdout'),
    disagrees: count('disagrees'),
    unlabelled: count('unlabelled'),
    compares: join.answer !== null,
    splits,
  }
  if (filter === null) return { table, join, key, picked: lensed, marks: all, gold }
  const keep = lensed.flatMap((n, i) => (passes(filter, all[i] ?? null) ? [i] : []))
  return {
    table,
    join,
    key,
    picked: keep.map((i) => lensed[i] ?? 0),
    marks: keep.map((i) => all[i] ?? null),
    gold,
  }
}

export function rowsOf(
  table: Table,
  lens: Lens | null,
  offset: number,
  limit: number,
  by: { readonly join: Join; readonly filter: GoldFilter | null } | null = null,
): Rows {
  const join = by?.join ?? null
  const filter = by?.filter ?? null
  const key = JSON.stringify([lens, join === null ? null : [join.key, join.answer], filter])
  if (selected?.table !== table || selected.join?.labels !== join?.labels || selected.key !== key) {
    selected = selectJoined(table, lens, join, filter, key)
  }
  const { picked, marks, gold } = selected
  const columns = lens?.columns ?? table.columns
  const index = columns.map((c) => table.columns.indexOf(c))
  const page = picked.slice(offset, offset + limit)
  const rows = page.map((n) => {
    const row = table.rows[n] ?? []
    return index.map((i) => (i === -1 ? null : (row[i] ?? null)))
  })
  return {
    columns,
    rows,
    lines: page.map((n) => n + 1),
    offset,
    matched: picked.length,
    total: table.rows.length,
    skipped: table.skipped,
    gold,
    marks: marks === null ? null : marks.slice(offset, offset + limit),
  }
}
