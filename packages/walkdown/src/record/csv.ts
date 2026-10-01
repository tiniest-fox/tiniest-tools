/*
 * A table's data file: a CSV in the record folder, read with the record and embedded in a
 * built page, never committed to the repository the record describes. The first row is
 * the headings. RFC 4180's quoting is read — a quoted cell may hold a comma, a quote
 * written twice, or a line break — and nothing else: no comment lines, no type row.
 *
 * Kept free of zod and node, because the page reads a parsed file's columns to decide
 * which are numbers.
 */

/** A CSV as the record holds it: its headings, then its rows, every cell as written. */
export interface DataTable {
  readonly columns: readonly string[]
  readonly rows: readonly (readonly string[])[]
}

export type Parsed =
  | { readonly ok: true; readonly table: DataTable }
  | { readonly ok: false; readonly line: number; readonly why: string }

interface CsvRecord {
  readonly cells: string[]
  readonly line: number
}

/**
 * The file's records, each with the line it starts on, from 1. A quoted cell is read whole
 * by `quotedAt`, so the loop here only ever sees a cell's unquoted characters.
 */
function records(text: string): CsvRecord[] | { line: number; why: string } {
  const out: CsvRecord[] = []
  let cells: string[] = []
  let cell = ''
  let line = 1
  let start = 1
  let i = 0
  while (i < text.length) {
    const c = text[i] ?? ''
    if (c === '"' && cell === '') {
      const quoted = quotedAt(text, i + 1)
      if (quoted === null) return { line: start, why: 'a quoted cell is never closed' }
      cell = quoted.cell
      line += quoted.breaks
      i = quoted.end
      continue
    }
    if (c === ',') {
      cells.push(cell)
      cell = ''
    } else if (c === '\n') {
      out.push({ cells: [...cells, cell], line: start })
      cells = []
      cell = ''
      line += 1
      start = line
    } else cell += c
    i += 1
  }
  if (cell !== '' || cells.length > 0) out.push({ cells: [...cells, cell], line: start })
  return out
}

/** A quoted cell from just after its opening quote: its text, where it ends, and its line breaks. */
function quotedAt(
  text: string,
  from: number,
): { cell: string; end: number; breaks: number } | null {
  let cell = ''
  let breaks = 0
  let i = from
  while (i < text.length) {
    const c = text[i] ?? ''
    if (c === '"' && text[i + 1] === '"') {
      cell += '"'
      i += 2
    } else if (c === '"') {
      return { cell, end: i + 1, breaks }
    } else {
      if (c === '\n') breaks += 1
      cell += c
      i += 1
    }
  }
  return null
}

/** A CSV's text as a table, or the line where it stops being one. */
export function parseCsv(text: string): Parsed {
  const read = records(text.replace(/\r\n?/g, '\n'))
  if (!Array.isArray(read)) return { ok: false, ...read }
  const [head, ...body] = read
  if (head === undefined)
    return { ok: false, line: 1, why: 'the file is empty: its first row is the headings' }
  if (body.length === 0) return { ok: false, line: 1, why: 'the file has headings and no rows' }
  const width = head.cells.length
  for (const r of body) {
    if (r.cells.length !== width) {
      return {
        ok: false,
        line: r.line,
        why: `this row has ${r.cells.length} cells, and the headings ${width}`,
      }
    }
  }
  return { ok: true, table: { columns: head.cells, rows: body.map((r) => r.cells) } }
}

const NUMBER = /^-?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/

/**
 * Whether a column holds numbers: every cell that is not empty reads as one, and one at
 * least is not empty. A number with a thousands separator or a unit is text: the file is
 * the data, and a cell that says `1,204 ms` was written for a reader, not a chart.
 */
export function isNumeric(table: DataTable, col: number): boolean {
  const cells = table.rows.map((r) => (r[col] ?? '').trim()).filter((c) => c !== '')
  return cells.length > 0 && cells.every((c) => NUMBER.test(c))
}

/** The most decimal places a numeric column's cells are written with, so their points line up. */
export function placesOf(table: DataTable, col: number): number {
  return Math.max(
    0,
    ...table.rows.map((r) => {
      const c = (r[col] ?? '').trim()
      return NUMBER.test(c) && !/[eE]/.test(c) ? (c.split('.')[1]?.length ?? 0) : 0
    }),
  )
}
