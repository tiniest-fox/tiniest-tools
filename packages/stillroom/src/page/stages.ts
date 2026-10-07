import {
  statusOf,
  type ExperimentView,
  type Measure,
  type StageView,
  type TakeView,
} from '../experiment/model.ts'
import { defaultTake, keptOf, shortDate, takeAt } from './lookups.ts'

/*
 * What the Board and the Bench say about a stage: its state, read from its kept
 * take, and a take's one line.
 */

/** How a stage's dot is drawn: its kept take, or why there is none to read. */
export type Tone = 'kept' | 'unrun' | 'empty'

export interface StageState {
  readonly p: StageView
  /** Its place, from 1. */
  readonly no: number
  readonly kept: TakeView | null
  readonly tone: Tone
  /** One line of state: the kept take's, or why there is none. */
  readonly line: string
  /** Work newer than the kept take, such as "1 newer take, 1 not finished". */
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

function stateOf(p: StageView, i: number): StageState {
  const kept = keptOf(p) ?? null
  const after =
    kept === null
      ? p.takes
      : p.takes.filter((t) => t !== kept && (t.created ?? '') > (kept.created ?? ''))
  const unfinished = open(after)
  // With no kept take there is nothing to be newer than, so only unfinished work earns a line.
  const newer =
    kept === null
      ? unfinished > 0
        ? `${unfinished} not finished`
        : null
      : after.length > 0
        ? `${after.length} newer ${after.length === 1 ? 'take' : 'takes'}${unfinished > 0 ? `, ${unfinished} not finished` : ''}`
        : null
  if (kept !== null) return { p, no: i + 1, kept, tone: 'kept', line: lineOf(kept), newer }
  const empty = p.takes.length === 0
  return {
    p,
    no: i + 1,
    kept,
    tone: empty ? 'empty' : 'unrun',
    line: empty
      ? 'Nothing run yet.'
      : p.noneKeptBecause === null
        ? 'No kept take yet.'
        : `No kept take: ${p.noneKeptBecause}`,
    newer,
  }
}

export const stagesOf = (x: ExperimentView): StageState[] => x.stages.map(stateOf)

/** The newest take's date, of any in `takes`; `null` when none has one. */
export function lastTake(takes: readonly TakeView[]): string | null {
  const t = newestFirst(takes).find((k) => k.created !== null)
  return t === undefined ? null : shortDate(t.created)
}

/** A stage's takes as its page lists them: the kept take first, then newest first. */
export function ledgerOf(s: StageState): TakeView[] {
  const newest = newestFirst(s.p.takes)
  return s.kept === null ? newest : [s.kept, ...newest.filter((t) => t !== s.kept)]
}

const whole = new Intl.NumberFormat('en')

/** A count cut to fit a card: 283, 1.0k, 12k. */
export function shortCount(v: number): string {
  if (v < 1000) return whole.format(v)
  return `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k`
}

/**
 * Milliseconds as a card writes them: seconds from 10 s, whole milliseconds from 10 ms, and
 * below that a decimal or two, where a whole number would read two different times as one.
 */
export function msText(v: number): string {
  if (v >= 10000) return `${(v / 1000).toFixed(1)} s`
  if (v >= 10) return `${whole.format(Math.round(v))} ms`
  return `${v.toFixed(v < 1 ? 2 : 1)} ms`
}

/** How many times one time is another: two figures below 10×, three near 1×, whole above. */
export const ratioText = (r: number): string =>
  r >= 10 ? `${Math.round(r)}×` : `${r.toFixed(r < 1.1 ? 2 : 1)}×`

/**
 * A measure's value as its kind writes it: 412, 6/128, 0.86, 350 ms. A ratio is `value/of`,
 * never "6 of 128", because the Bench has little room. `short` cuts thousands to fit a card.
 */
export function measureText(m: Measure, short = false): string {
  const count = short ? shortCount : (v: number) => whole.format(v)
  if (m.kind === 'score') return m.value.toFixed(2)
  if (m.kind === 'time') return msText(m.value)
  return m.of === null ? count(m.value) : `${count(m.value)}/${count(m.of)}`
}

/** A pass's or labels' share of its total, from 0 to 1; `null` for a yield or a score. */
export function measureShare(m: Measure): number | null {
  return m.of === null || m.of === 0 ? null : m.value / m.of
}

/** The fastest and slowest of a stage's time measures, which a time's bar is drawn between. */
export interface TimeSpan {
  readonly fastest: number
  readonly slowest: number
}

/** The span of the takes' time measures; `null` when none files one. */
export function timeSpanOf(takes: readonly TakeView[]): TimeSpan | null {
  const times = takes.flatMap((t) => (t.measure?.kind === 'time' ? [t.measure.value] : []))
  if (times.length === 0) return null
  return {
    fastest: times.reduce((a, b) => Math.min(a, b)),
    slowest: times.reduce((a, b) => Math.max(a, b)),
  }
}

/**
 * How far a bar under the measure fills: a share, a score on its own scale, a yield none. A
 * time fills against the stage's slowest on a log scale, longer being slower, because the
 * times of one stage can be a hundred times apart and a straight scale would leave the fast
 * ones a sliver each.
 */
export function measureBar(m: Measure, span: TimeSpan | null = null): number | null {
  if (m.kind === 'time') {
    if (span === null) return null
    const { fastest, slowest } = span
    return Math.log(m.value / fastest + 1) / Math.log(slowest / fastest + 1)
  }
  return m.kind === 'score' ? m.value : measureShare(m)
}

/** A share as a card writes it: one decimal below 10%, where whole points would read as 0. */
export const shareText = (s: number): string => `${(s * 100).toFixed(s < 0.1 ? 1 : 0)}%`

export interface Delta {
  readonly text: string
  /** Which way it moved: 1 better for a score or a time, -1 the other way, 0 not at all. */
  readonly sign: number
  /** Whether a way is better, so the delta may be coloured: only a score and a time say so. */
  readonly better: boolean
}

/** Times within this of each other read as the same, uncoloured: `±1.00×`. */
const SAME_TIME = 1.005

/**
 * A time against `base` as a ratio, "3.2× faster", because a difference in milliseconds means
 * nothing without the size of the times: 40 ms off is a lot at 50 and nothing at 5,000.
 */
function timeDelta(m: Measure, base: Measure): Delta {
  const faster = m.value < base.value
  const r = faster ? base.value / m.value : m.value / base.value
  if (r < SAME_TIME) return { text: `±${ratioText(r)}`, sign: 0, better: true }
  return {
    text: `${ratioText(r)} ${faster ? 'faster' : 'slower'}`,
    sign: faster ? 1 : -1,
    better: true,
  }
}

/**
 * How far `m` moved from `base`. A share moves in share points, because a count points the
 * wrong way across takes with different totals: 2 of 30 is a larger share than 7 of 283. A
 * yield moves in its own count, a score in its own two decimals and a time as a ratio. `null`
 * when the two are not the same kind of number of the same thing.
 */
export function deltaOf(m: Measure | null, base: Measure | null): Delta | null {
  if (m === null || base === null || m.kind !== base.kind || m.label !== base.label) return null
  if (m.kind === 'time') return timeDelta(m, base)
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

/** What a stage tab says where a kept take's measure would be: "1 take, none kept". */
export const noneKeptText = (s: StageState): string => {
  const n = s.p.takes.length
  return n === 0 ? 'nothing run' : `${n} ${n === 1 ? 'take' : 'takes'}, none kept`
}

/** A stage's takes as its card band draws them: oldest on the left, newest on the right. */
export const bandOf = (s: StageState): TakeView[] =>
  s.p.takes.toSorted((a, b) => (a.created ?? '').localeCompare(b.created ?? ''))

/** What the Bench opens: a stage, and a take in it unless the stage has none. */
export interface BenchAt {
  readonly stage: StageView
  readonly take: TakeView | null
}

/**
 * The Bench's stage and take for an address. A take it names; else a stage it names, at its
 * table's first row; else the default take; else, with no takes anywhere, the first stage.
 * A name that matches nothing falls through to the next, so an old or mistyped link still
 * opens something. `null` only for an experiment with no stages.
 */
export function benchOf(
  x: ExperimentView,
  take: string | null,
  stage: string | null,
): BenchAt | null {
  const named = take === null ? undefined : takeAt(x, take)
  const t = named ?? (stage === null ? defaultTake(x) : undefined)
  const p = x.stages.find((q) => q.id === (t?.stage ?? stage))
  if (p !== undefined) {
    if (t !== undefined) return { stage: p, take: t }
    const s = stagesOf(x).find((st) => st.p === p)
    return { stage: p, take: (s === undefined ? undefined : ledgerOf(s).at(0)) ?? null }
  }
  if (stage !== null) return benchOf(x, null, null)
  const first = x.stages.at(0)
  return first === undefined ? null : { stage: first, take: null }
}

/**
 * How the index draws a stage as one segment of its strip. Kept wins over everything newer,
 * because the strip says how far the experiment has got, not what is running in it; a run
 * still going comes before a failed one, because it may yet be what the stage keeps.
 */
export type SegmentTone = 'kept' | 'running' | 'failed' | 'takes' | 'unrun'

export interface Segment {
  readonly p: StageView
  readonly tone: SegmentTone
  /** The stage being worked: bold on the strip, and at most one per experiment. */
  readonly current: boolean
}

function segmentTone(p: StageView): SegmentTone {
  if (p.kept !== null) return 'kept'
  if (p.takes.some((t) => t.runs.some((r) => r.finished === null))) return 'running'
  const last = p.takes.at(-1)?.runs.at(-1)
  if (last !== undefined && last.exit !== null && last.exit !== 0) return 'failed'
  return p.takes.length > 0 ? 'takes' : 'unrun'
}

/**
 * An experiment's stages as the index's strip draws them. The current stage is the first with
 * takes and nothing kept, else the first not started; a finished experiment has none.
 */
export function stripOf(x: ExperimentView): Segment[] {
  const tones = x.stages.map(segmentTone)
  const worked = tones.findIndex((t) => t !== 'kept' && t !== 'unrun')
  const current = worked === -1 ? tones.indexOf('unrun') : worked
  return x.stages.map((p, i) => ({ p, tone: tones[i] ?? 'unrun', current: i === current }))
}
