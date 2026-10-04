import fs from 'node:fs'
import type { Format, Lens } from '../experiment/model.ts'
import { countOf } from './lens.ts'
import { readTable } from './table.ts'

/*
 * How many rows a table holds and how many each of its lenses lets through, for the sheet
 * tabs and View chips, which name every exhibit's and every lens's count at once. Counted over
 * every row, never estimated from a batch.
 *
 * Read with `readTable`, not `tableOf`: the parsed-row cache holds one file, the one being
 * read, and counting a take's other exhibits through it would evict that file on every
 * request. Only the numbers are kept, by file and lenses, for as long as the file is unchanged.
 */

interface Kept {
  readonly stamp: string
  readonly rows: number
  readonly lenses: Record<string, number>
}

/** By file: one entry each, replaced when the file or its lenses change. */
const kept = new Map<string, Kept>()

export function countsOf(
  file: string,
  format: Format,
  lenses: readonly Lens[],
): { rows: number; lenses: Record<string, number> } {
  const stat = fs.statSync(file)
  const stamp = JSON.stringify([stat.mtimeMs, stat.size, lenses])
  const known = kept.get(file)
  if (known?.stamp === stamp) return { rows: known.rows, lenses: known.lenses }
  const table = readTable(file, format)
  const rows = table.rows.length
  const counted = Object.fromEntries(lenses.map((l) => [l.id, countOf(table, l)]))
  kept.set(file, { stamp, rows, lenses: counted })
  return { rows, lenses: counted }
}
