import {
  statusOf,
  type ExperimentView,
  type Measure,
  type PhaseView,
  type TakeView,
} from '../experiment/model.ts'
import { plainOf, recordOf, shortDate } from './lookups.ts'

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

/** The note's first sentence, in plain words. */
export function firstSentence(note: string | null): string | null {
  if (note === null) return null
  const plain = plainOf(note)
  if (plain === '') return null
  return /^(.+?[.!?])(\s|$)/.exec(plain)?.[1] ?? plain
}

/** A take's one line: its result, else its note's first sentence, else what it is. */
export const lineOf = (t: TakeView): string =>
  t.result ?? firstSentence(t.note) ?? (statusOf(t) === 'not run' ? 'Not run yet.' : t.label)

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
