import fs from 'node:fs'
import {
  BINS,
  type Cell,
  type Format,
  type Profile,
  type Profiles,
  type Spread,
  type Summary,
} from '../experiment/model.ts'
import { tableOf, type Table } from './table.ts'

/*
 * Each column of a table, described over every row: how many are empty, and what the rest
 * are. Worked out once per file and kept beside the parsed rows, for as long as the file is
 * unchanged, because the page asks for rows a batch at a time and a profile of one batch
 * would describe rows the person is not looking at.
 *
 * A CSV holds only text, so a CSV column whose every value reads as a number, or as true or
 * false, is profiled as one; a JSONL value is what its JSON says.
 */

/** Few enough distinct values to list the commonest, as a category rather than free text. */
const FEW = 12
/** Or one value common enough to be worth naming: a fifth of the rows that have one. */
const COMMON = 0.2
const TOP = 5
/** The most of a value a profile quotes: it names a value, it does not show it. */
const QUOTE = 200

const quote = (v: Cell): string => {
  const text = String(v)
  return text.length > QUOTE ? `${text.slice(0, QUOTE)}…` : text
}

const NUMBER = /^-?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/

const isEmpty = (v: Cell): boolean => v === null || v === ''

export function numberOf(v: Cell, csv: boolean): number | null {
  if (typeof v === 'number') return v
  if (csv && typeof v === 'string' && NUMBER.test(v.trim())) return Number(v)
  return null
}

function boolOf(v: Cell, csv: boolean): boolean | null {
  if (typeof v === 'boolean') return v
  if (csv && (v === 'true' || v === 'false')) return v === 'true'
  return null
}

/** The value at a fraction of the way through sorted numbers. */
const at = (sorted: readonly number[], q: number): number =>
  sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0

const PERCENTILE = { median: 0.5, p90: 0.9, p95: 0.95, p99: 0.99 } as const

/** Numbers summed up one way; `null` when there are none, so nothing reads as a zero. */
export function summaryOf(values: readonly number[], as: Summary): number | null {
  if (values.length === 0) return null
  const total = values.reduce((a, b) => a + b, 0)
  switch (as) {
    case 'sum':
      return total
    case 'mean':
      return total / values.length
    // Folded rather than spread: an exhibit's column can be past the arguments a call takes.
    case 'min':
      return values.reduce((a, b) => Math.min(a, b))
    case 'max':
      return values.reduce((a, b) => Math.max(a, b))
    case 'median':
    case 'p90':
    case 'p95':
    case 'p99':
      return at(
        values.toSorted((a, b) => a - b),
        PERCENTILE[as],
      )
    default:
      return as satisfies never
  }
}

/** Range, mean, percentiles and a histogram of `BINS` equal bins over the range. */
export function spreadOf(values: readonly number[]): Spread | null {
  if (values.length === 0) return null
  const sorted = values.toSorted((a, b) => a - b)
  const min = sorted[0] ?? 0
  const max = sorted.at(-1) ?? 0
  const total = values.reduce((a, b) => a + b, 0)
  const bins: number[] = Array.from({ length: BINS }, () => 0)
  for (const v of values) {
    const i = max === min ? 0 : Math.min(BINS - 1, Math.floor(((v - min) / (max - min)) * BINS))
    bins[i] = (bins[i] ?? 0) + 1
  }
  return {
    min,
    max,
    mean: total / values.length,
    p50: at(sorted, 0.5),
    p90: at(sorted, 0.9),
    total,
    bins,
  }
}

function profileOf(table: Table, i: number, csv: boolean): Profile {
  const col = table.columns[i] ?? ''
  const present = table.rows.map((r) => r[i] ?? null).filter((v) => !isEmpty(v))
  const empty = table.rows.length - present.length
  if (present.length === 0) return { col, empty, kind: 'empty' }
  const bools = present.map((v) => boolOf(v, csv))
  if (bools.every((b) => b !== null)) {
    const yes = bools.filter((b) => b).length
    return { col, empty, kind: 'bool', yes, no: present.length - yes }
  }
  const numbers = present.map((v) => numberOf(v, csv))
  if (numbers.every((n) => n !== null)) {
    const spread = spreadOf(numbers)
    if (spread !== null) return { col, empty, kind: 'number', spread }
  }
  const counts = new Map<string, number>()
  for (const v of present) counts.set(String(v), (counts.get(String(v)) ?? 0) + 1)
  if (table.nested.has(col)) return { col, empty, kind: 'nested', distinct: counts.size }
  const top = [...counts]
    .toSorted((a, b) => b[1] - a[1])
    .slice(0, TOP)
    .map(([v, n]): [string, number] => [quote(v), n])
  const commonest = top[0]?.[1] ?? 0
  if (counts.size <= FEW || commonest > present.length * COMMON) {
    return { col, empty, kind: 'category', distinct: counts.size, top }
  }
  const length = present.reduce<number>((a, v) => a + String(v).length, 0) / present.length
  return {
    col,
    empty,
    kind: 'text',
    distinct: counts.size,
    length,
    example: quote(present[0] ?? null),
  }
}

let cached: { key: string; profiles: Profiles } | null = null

/** Every column of a table file, over every row; kept while the file is unchanged. */
export function profilesOf(file: string, format: Format): Profiles {
  const stat = fs.statSync(file)
  const key = `${file}\0${stat.mtimeMs}\0${stat.size}`
  if (cached?.key === key) return cached.profiles
  const table = tableOf(file, format)
  const profiles = {
    total: table.rows.length,
    columns: table.columns.map((_, i) => profileOf(table, i, format === 'csv')),
  }
  cached = { key, profiles }
  return profiles
}
