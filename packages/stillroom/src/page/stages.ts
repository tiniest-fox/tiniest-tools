import {
  statusOf,
  type ExperimentView,
  type Measure,
  type PhaseView,
  type TakeView,
} from '../experiment/model.ts'
import { defaultTake, recordOf, shortDate, takeAt } from './lookups.ts'

/*
 * What the Board and a stage's page say about a phase: its state, read from its take of
 * record, and a take's one line. The page calls a phase a stage, as the Board round did.
 */

/** How a stage's dot is drawn: its take of record, or why there is none to read. */
export type Tone = 'record' | 'unrun' | 'empty'

export interface Stage {
  readonly p: PhaseView
  /** Its place, from 1. */
  readonly no: number
  readonly record: TakeView | null
  readonly tone: Tone
  /** One line of state: the take of record's, or why there is none. */
  readonly line: string
  /** Work newer than the take of record, such as "1 newer take, 1 not finished". */
  readonly newer: string | null
}

const newestFirst = (takes: readonly TakeView[]): TakeView[] =>
  takes.toSorted((a, b) => (b.created ?? '').localeCompare(a.created ?? ''))

/** Not finished: never run, failed, or no finish recorded. */
const open = (takes: readonly TakeView[]): number =>
  takes.filter((t) => statusOf(t) !== 'ok').length

/** A take's one line: its verdict, else what it was for, else what it is. */
export const lineOf = (t: TakeView): string =>
  t.verdict ?? t.intent ?? (statusOf(t) === 'not run' ? 'Not run yet.' : t.label)

function stageOf(p: PhaseView, i: number): Stage {
  const record = recordOf(p) ?? null
  const after =
    record === null
      ? p.takes
      : p.takes.filter((t) => t !== record && (t.created ?? '') > (record.created ?? ''))
  const unfinished = open(after)
  // With no record there is nothing to be newer than, so only unfinished work earns a line.
  const newer =
    record === null
      ? unfinished > 0
        ? `${unfinished} not finished`
        : null
      : after.length > 0
        ? `${after.length} newer ${after.length === 1 ? 'take' : 'takes'}${unfinished > 0 ? `, ${unfinished} not finished` : ''}`
        : null
  if (record !== null) return { p, no: i + 1, record, tone: 'record', line: lineOf(record), newer }
  const empty = p.takes.length === 0
  return {
    p,
    no: i + 1,
    record,
    tone: empty ? 'empty' : 'unrun',
    line: empty
      ? 'Nothing run yet.'
      : p.noRecordBecause === null
        ? 'No take of record yet.'
        : `No take of record: ${p.noRecordBecause}`,
    newer,
  }
}

export const stagesOf = (x: ExperimentView): Stage[] => x.phases.map(stageOf)

/** The newest take's date, of any in `takes`; `null` when none has one. */
export function lastTake(takes: readonly TakeView[]): string | null {
  const t = newestFirst(takes).find((k) => k.created !== null)
  return t === undefined ? null : shortDate(t.created)
}

/** A stage's takes as its page lists them: the take of record first, then newest first. */
export function ledgerOf(s: Stage): TakeView[] {
  const newest = newestFirst(s.p.takes)
  return s.record === null ? newest : [s.record, ...newest.filter((t) => t !== s.record)]
}

/** "3 · 1 failed, 1 open": how many takes, and how many need a look. */
export function takesTally(takes: readonly TakeView[]): string {
  const failed = takes.filter((t) => statusOf(t) === 'failed').length
  const unfinished = open(takes) - failed
  const look = [failed > 0 ? `${failed} failed` : '', unfinished > 0 ? `${unfinished} open` : '']
    .filter((w) => w !== '')
    .join(', ')
  return look === '' ? String(takes.length) : `${takes.length} · ${look}`
}

const whole = new Intl.NumberFormat('en')

/** A measure's value in its form: 128, 31 of 53, 36%, 0.44. */
export function measureText(m: Measure): string {
  if (m.type === 'count') return whole.format(m.value)
  if (m.type === 'ratio') return `${whole.format(m.value)} of ${whole.format(m.of ?? 0)}`
  if (m.type === 'percentage') return `${m.value}%`
  return String(m.value)
}

/** A ratio's or a percentage's share, from 0 to 1; `null` for a count or a plain number. */
export function measureShare(m: Measure): number | null {
  if (m.type === 'ratio') return m.of === null || m.of === 0 ? null : m.value / m.of
  if (m.type === 'percentage') return m.value / 100
  return null
}

const signed = (d: number, text: string): string => `${d === 0 ? '±' : d > 0 ? '+' : '−'}${text}`

/**
 * How far `m` moved from `base`. A share moves in share points, because a count points the
 * wrong way across takes with different totals: 2 of 30 is a larger share than 7 of 283. A
 * count or a number moves in its own value. `null` when the two cannot be compared.
 */
export function deltaText(m: Measure | null, base: Measure | null): string | null {
  if (m === null || base === null || m.type !== base.type) return null
  const a = measureShare(m)
  const b = measureShare(base)
  if (a !== null && b !== null) {
    const d = (a - b) * 100
    return signed(d, `${Math.abs(d).toFixed(1)} pt`)
  }
  if (a !== null || b !== null) return null
  const d = m.value - base.value
  // A difference of two decimals carries the float's noise, so it keeps three figures.
  const size =
    m.type === 'count' ? whole.format(Math.abs(d)) : String(Number(Math.abs(d).toPrecision(3)))
  return signed(d, size)
}

/**
 * Each take's delta, in `ledgerOf(s)`'s order: against the take of record, which reads
 * `baseline`; with no take of record, against the take below it, so the delta compares
 * with the row the reader sees beside it, and the oldest reads `—`.
 */
export function deltasOf(s: Stage): string[] {
  const rows = ledgerOf(s)
  return rows.map((t, i) => {
    if (s.record !== null)
      return t === s.record ? 'baseline' : (deltaText(t.measure, s.record.measure) ?? '—')
    const older = rows.at(i + 1)
    return older === undefined ? '—' : (deltaText(t.measure, older.measure) ?? '—')
  })
}

/** What the Bench opens: a phase, and a take in it unless the phase has none. */
export interface BenchAt {
  readonly phase: PhaseView
  readonly take: TakeView | null
}

/**
 * The Bench's phase and take for an address. A take it names; else a phase it names, at its
 * table's first row; else the default take; else, with no takes anywhere, the first phase.
 * A name that matches nothing falls through to the next, so an old or mistyped link still
 * opens something. `null` only for an experiment with no phases.
 */
export function benchOf(
  x: ExperimentView,
  take: string | null,
  phase: string | null,
): BenchAt | null {
  const named = take === null ? undefined : takeAt(x, take)
  const t = named ?? (phase === null ? defaultTake(x) : undefined)
  const p = x.phases.find((q) => q.id === (t?.phase ?? phase))
  if (p !== undefined) {
    if (t !== undefined) return { phase: p, take: t }
    const s = stagesOf(x).find((st) => st.p === p)
    return { phase: p, take: (s === undefined ? undefined : ledgerOf(s).at(0)) ?? null }
  }
  if (phase !== null) return benchOf(x, null, null)
  const first = x.phases.at(0)
  return first === undefined ? null : { phase: first, take: null }
}
