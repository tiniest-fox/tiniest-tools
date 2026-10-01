import type { Cell, Lens, Rows, Where } from '../experiment/model.ts'
import type { Table } from './table.ts'

/*
 * A lens over every row of a file, on the server: the page is sent one batch at a time and
 * never the file. Declarative on purpose — `where`, `sort`, `columns` — because the display
 * is drawn from what was filed, never from code the agent writes for the page.
 *
 * The rows a lens lets through, in its order, are kept for the last lens asked, so paging
 * through a 358,000-row file filters and sorts it once rather than once per batch.
 */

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
function select(table: Table, lens: Lens | null): number[] {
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

let selected: { table: Table; lens: Lens | null; key: string; picked: number[] } | null = null

export function rowsOf(table: Table, lens: Lens | null, offset: number, limit: number): Rows {
  const key = JSON.stringify(lens)
  if (selected?.table !== table || selected.key !== key) {
    selected = { table, lens, key, picked: select(table, lens) }
  }
  const { picked } = selected
  const columns = lens?.columns ?? table.columns
  const index = columns.map((c) => table.columns.indexOf(c))
  const rows = picked.slice(offset, offset + limit).map((n) => {
    const row = table.rows[n] ?? []
    return index.map((i) => (i === -1 ? null : (row[i] ?? null)))
  })
  return {
    columns,
    rows,
    offset,
    matched: picked.length,
    total: table.rows.length,
    skipped: table.skipped,
  }
}
