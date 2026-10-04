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

/** A take's one line: its verdict, else what it tries, else its name. */
export const lineOf = (t: TakeView): string =>
  t.verdict ?? t.intent ?? (statusOf(t) === 'not run' ? 'Not run yet.' : t.id)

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

/** A count cut to fit a card: 283, 1.0k, 12k. */
export function shortCount(v: number): string {
  if (v < 1000) return whole.format(v)
  return `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k`
}

/**
 * A measure's value as its kind writes it: 412, 6/128, 0.86. A ratio is `value/of`, never
 * "6 of 128", because the Bench has little room. `short` cuts thousands to fit a card.
 */
export function measureText(m: Measure, short = false): string {
  const count = short ? shortCount : (v: number) => whole.format(v)
  if (m.kind === 'score') return m.value.toFixed(2)
  return m.of === null ? count(m.value) : `${count(m.value)}/${count(m.of)}`
}

/** A pass's or labels' share of its total, from 0 to 1; `null` for a yield or a score. */
export function measureShare(m: Measure): number | null {
  return m.of === null || m.of === 0 ? null : m.value / m.of
}

/** How far a bar under the measure fills: a share, a score on its own scale, a yield none. */
export function measureBar(m: Measure): number | null {
  return m.kind === 'score' ? m.value : measureShare(m)
}

/** A share as a card writes it: one decimal below 10%, where whole points would read as 0. */
export const shareText = (s: number): string => `${(s * 100).toFixed(s < 0.1 ? 1 : 0)}%`

export interface Delta {
  readonly text: string
  /** Which way it moved: 1 up, -1 down, 0 not at all. */
  readonly sign: number
  /** Whether up is better, so the delta may be coloured: only a score says so. */
  readonly better: boolean
}

/**
 * How far `m` moved from `base`. A share moves in share points, because a count points the
 * wrong way across takes with different totals: 2 of 30 is a larger share than 7 of 283. A
 * yield moves in its own count and a score in its own two decimals. `null` when the two are
 * not the same kind of number of the same thing.
 */
export function deltaOf(m: Measure | null, base: Measure | null): Delta | null {
  if (m === null || base === null || m.kind !== base.kind || m.label !== base.label) return null
  const a = measureShare(m)
  const b = measureShare(base)
  const d = a !== null && b !== null ? (a - b) * 100 : m.value - base.value
  const size =
    a !== null && b !== null
      ? `${Math.abs(d).toFixed(1)} pt`
      : m.kind === 'score'
        ? Math.abs(d).toFixed(2)
        : shortCount(Math.abs(d))
  return {
    text: `${d === 0 ? '±' : d > 0 ? '+' : '−'}${size}`,
    sign: Math.sign(d),
    better: m.kind === 'score',
  }
}

/** What a phase tab says where a take of record's measure would be: "1 take, none of record". */
export const noRecordText = (s: Stage): string => {
  const n = s.p.takes.length
  return n === 0 ? 'nothing run' : `${n} ${n === 1 ? 'take' : 'takes'}, none of record`
}

/** A phase's takes as its card band draws them: oldest on the left, newest on the right. */
export const bandOf = (s: Stage): TakeView[] =>
  s.p.takes.toSorted((a, b) => (a.created ?? '').localeCompare(b.created ?? ''))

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
