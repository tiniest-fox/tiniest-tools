import fs from 'node:fs'
import { GOLD_COLUMNS, type Cell, type Format } from '../experiment/model.ts'
import { readTable } from './table.ts'

/*
 * A gold set: the hand labels a take filed, by the value of its key column. Kept in a cache
 * of its own rather than through `tableOf`, which holds one file: a joined table is read on
 * every request beside its gold set, and the two would evict each other and both be parsed
 * again each time.
 */

export interface Label {
  readonly split: string
  readonly label: string
  readonly reason: string | null
}

export interface GoldSet {
  /** By the key column's value, as text. */
  readonly labels: ReadonlyMap<string, Label>
  /** Fixed columns the file lacks, the key among them. */
  readonly missing: readonly string[]
  /** Keys labelled more than once; the first label is the one used. */
  readonly twice: readonly string[]
}

/** A cell as text, the way CSV holds every cell: a JSONL answer may be a boolean or a number. */
export const textOf = (c: Cell | undefined): string =>
  c === null || c === undefined ? '' : String(c)

let cached: { key: string; set: GoldSet } | null = null

export function goldSetOf(file: string, format: Format, key: string): GoldSet {
  const stat = fs.statSync(file)
  const cacheKey = `${file}\0${stat.mtimeMs}\0${stat.size}\0${key}`
  if (cached?.key === cacheKey) return cached.set
  const table = readTable(file, format)
  const at = (col: string): number => table.columns.indexOf(col)
  const k = at(key)
  const split = at(GOLD_COLUMNS.split)
  const label = at(GOLD_COLUMNS.label)
  const reason = at(GOLD_COLUMNS.reason)
  const missing = [key, GOLD_COLUMNS.split, GOLD_COLUMNS.label].filter((c) => at(c) === -1)
  const labels = new Map<string, Label>()
  const twice: string[] = []
  if (missing.length === 0) {
    for (const row of table.rows) {
      const id = textOf(row[k])
      if (id === '') continue
      if (labels.has(id)) {
        twice.push(id)
        continue
      }
      const why = reason === -1 ? '' : textOf(row[reason])
      labels.set(id, {
        split: textOf(row[split]),
        label: textOf(row[label]),
        reason: why === '' ? null : why,
      })
    }
  }
  const set = { labels, missing, twice }
  cached = { key: cacheKey, set }
  return set
}
