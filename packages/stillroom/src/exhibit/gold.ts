import fs from 'node:fs'
import { GOLD_COLUMNS, UNSPLIT, type Cell, type Format } from '../experiment/model.ts'
import { readTable } from './table.ts'

/*
 * A gold set: the hand labels a take filed, by the value of its key column. Kept in a cache
 * of its own rather than through `tableOf`, which holds one file: a joined table is read on
 * every request beside its gold set, and the two would evict each other and both be parsed
 * again each time.
 *
 * `label` is the one answer a key is filed under, which a miss reports and per-label recall
 * groups by; `also` lists further answers that are as right. Optional, so a gold set filed
 * before it stays valid: a JSONL `also` is a list or one value, a CSV cell one value, since a
 * CSV cell has no list in it without a separator rule of its own. With no `split` column,
 * every label is `holdout`, because nothing was tuned on it.
 */

export interface Label {
  readonly split: string
  readonly label: string
  readonly also: readonly string[]
  readonly reason: string | null
}

export interface GoldSet {
  /** By the key column's value, as text. */
  readonly labels: ReadonlyMap<string, Label>
  /** Fixed columns the file lacks, the key among them. */
  readonly missing: readonly string[]
  /** Keys labelled more than once; the first label is the one used. */
  readonly twice: readonly string[]
  /** Whether the file has no `split` column, so every label is holdout. */
  readonly unsplit: boolean
}

/** A cell as text, the way CSV holds every cell: a JSONL answer may be a boolean or a number. */
export const textOf = (c: Cell | undefined): string =>
  c === null || c === undefined ? '' : String(c)

/** Whether the gold set takes `answer` for this key: its label, or a value `also` lists. */
export const accepts = (l: Label, answer: string): boolean =>
  answer === l.label || l.also.includes(answer)

/** An `also` cell: a JSONL list arrives as its JSON, anything else is one value. */
function alsoOf(c: Cell | undefined, nested: boolean): string[] {
  const t = textOf(c)
  if (t === '') return []
  if (!nested) return [t]
  try {
    const v: unknown = JSON.parse(t)
    if (Array.isArray(v)) {
      return v.flatMap((x: unknown) =>
        typeof x === 'string' || typeof x === 'number' || typeof x === 'boolean' ? [String(x)] : [],
      )
    }
  } catch {
    // A plain string on a row of a column other rows hold lists in: one value.
  }
  return [t]
}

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
  const also = at(GOLD_COLUMNS.also)
  const reason = at(GOLD_COLUMNS.reason)
  const nested = table.nested.has(GOLD_COLUMNS.also)
  const missing = [key, GOLD_COLUMNS.label].filter((c) => at(c) === -1)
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
        split: split === -1 ? UNSPLIT : textOf(row[split]),
        label: textOf(row[label]),
        also: also === -1 ? [] : alsoOf(row[also], nested),
        reason: why === '' ? null : why,
      })
    }
  }
  const set = { labels, missing, twice, unsplit: split === -1 }
  cached = { key: cacheKey, set }
  return set
}
