import fs from 'node:fs'
import type { Cell, Format } from '../experiment/model.ts'
import { parseCsv } from './csv.ts'

/*
 * An exhibit's rows, parsed once and kept while the file is unchanged. Only one file is kept:
 * a person reads one table at a time, and a second 42 MB file held beside the first is
 * memory nobody is using. Keyed by path, modification time and size, so a re-run's new file
 * is read again and never served stale.
 */

export interface Table {
  readonly columns: readonly string[]
  readonly rows: readonly (readonly Cell[])[]
  /** JSONL lines that were not a JSON object. */
  readonly skipped: number
  /** Columns holding an object or array on some row, which a cell carries as its JSON. */
  readonly nested: ReadonlySet<string>
}

let cached: { key: string; table: Table } | null = null

export function tableOf(file: string, format: Format): Table {
  const stat = fs.statSync(file)
  const key = `${file}\0${stat.mtimeMs}\0${stat.size}`
  if (cached?.key === key) return cached.table
  const table = readTable(file, format)
  cached = { key, table }
  return table
}

/** A file's rows, parsed now and kept by nobody: for a caller that keeps its own. */
export function readTable(file: string, format: Format): Table {
  const text = fs.readFileSync(file, 'utf8')
  return format === 'csv' ? fromCsv(text) : fromJsonl(text)
}

/** A row as a pipeline step sees it: an object, nested values kept. */
export type Row = Record<string, unknown>

/**
 * A table's rows for a pipeline: a CSV's cells as strings under its header, a JSONL file's
 * objects as they are. Unlike the page's reading, a line that is not an object is not
 * skipped: `bad` is its line number, because a step fed a table with a row missing would
 * give an answer about rows it never saw.
 */
export function recordsOf(file: string, format: Format): { rows: Row[]; bad: number | null } {
  const text = fs.readFileSync(file, 'utf8')
  if (format === 'csv') {
    const { columns, rows } = fromCsv(text)
    const rowOf = (cells: readonly Cell[]): Row =>
      Object.fromEntries(columns.map((c, i) => [c, cells[i] ?? '']))
    return { rows: rows.map(rowOf), bad: null }
  }
  const rows: Row[] = []
  for (const [i, line] of text.split('\n').entries()) {
    if (line.trim() === '') continue
    const value = parseLine(line)
    if (value === null) return { rows, bad: i + 1 }
    rows.push(value)
  }
  return { rows, bad: null }
}

/** Only the columns, for `check`: a CSV's header, or the keys of a JSONL file's first rows. */
export function columnsOf(file: string, format: Format): readonly string[] {
  if (format === 'csv') {
    const head = readHead(file, 1 << 20)
    return parseCsv(head, 1)[0] ?? []
  }
  return fromJsonl(
    readHead(file, 1 << 20)
      .split('\n')
      .slice(0, 200)
      .join('\n'),
  ).columns
}

function readHead(file: string, bytes: number): string {
  const fd = fs.openSync(file, 'r')
  try {
    const buf = Buffer.alloc(bytes)
    const read = fs.readSync(fd, buf, 0, bytes, 0)
    return buf.subarray(0, read).toString('utf8')
  } finally {
    fs.closeSync(fd)
  }
}

function fromCsv(text: string): Table {
  const [columns = [], ...rows] = parseCsv(text)
  // A blank last line is the file's end, not a row.
  const kept = rows.filter((r) => !(r.length === 1 && r[0] === ''))
  return { columns, rows: kept, skipped: 0, nested: new Set() }
}

function fromJsonl(text: string): Table {
  const objects: Record<string, unknown>[] = []
  let skipped = 0
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue
    const value = parseLine(line)
    if (value === null) skipped++
    else objects.push(value)
  }
  const columns: string[] = []
  const seen = new Set<string>()
  const nested = new Set<string>()
  for (const o of objects) {
    for (const [k, v] of Object.entries(o)) {
      if (!seen.has(k)) {
        seen.add(k)
        columns.push(k)
      }
      if (typeof v === 'object' && v !== null) nested.add(k)
    }
  }
  return { columns, rows: objects.map((o) => columns.map((c) => cellOf(o[c]))), skipped, nested }
}

function parseLine(line: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(line)
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
    return Object.fromEntries(Object.entries(value))
  } catch {
    return null
  }
}

/** A nested value is shown as its JSON, so a call log's input reads as it was written. */
function cellOf(v: unknown): Cell {
  if (v === undefined || v === null) return null
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return v
  return JSON.stringify(v)
}
