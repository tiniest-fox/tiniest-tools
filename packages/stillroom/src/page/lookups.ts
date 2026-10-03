import type { Terms } from '@tiniestfox/kit/glossary'
import type { ExhibitFile, ExperimentView, PhaseView, Run, TakeView } from '../experiment/model.ts'

/* What the screens ask of an experiment, answered once for all three. */

export const allTakes = (x: ExperimentView): TakeView[] => x.phases.flatMap((p) => p.takes)

export const takeAt = (x: ExperimentView, path: string): TakeView | undefined =>
  allTakes(x).find((t) => t.path === path)

/** The phase's place, from 1, as the board numbers its columns. */
export const phaseNo = (x: ExperimentView, phase: string): number =>
  x.phases.findIndex((p) => p.id === phase) + 1

export const recordOf = (p: PhaseView): TakeView | undefined =>
  p.takes.find((t) => t.id === p.record)

export const readBy = (x: ExperimentView, take: TakeView): TakeView[] =>
  allTakes(x).filter((t) => t.reads.includes(take.path))

/** What the bench opens on: the newest take of record that filed something, else the newest take. */
export function defaultTake(x: ExperimentView): TakeView | undefined {
  const records = x.phases.map(recordOf).filter((t): t is TakeView => t !== undefined)
  return records.findLast((t) => t.exhibits.length > 0) ?? records.at(-1) ?? allTakes(x).at(-1)
}

const two = (n: number): string => String(n).padStart(2, '0')

/** `10-01 14:03`, in the reader's own time: a take's date on a card. */
export function shortDate(iso: string | null): string {
  if (iso === null) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return `${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`
}

export function duration(run: Run): string {
  if (run.finished === null) return 'no finish recorded'
  const s = Math.max(0, Math.round((Date.parse(run.finished) - Date.parse(run.started)) / 1000))
  if (s < 60) return `${s}s`
  if (s < 3600) return `${Math.floor(s / 60)}m ${s % 60}s`
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`
}

/**
 * Markdown as one run of plain words, for finding the glossary's terms in it: markdown's marks taken out,
 * code fences dropped, a link reduced to its words.
 */
export function plainOf(markdown: string): string {
  return markdown
    .replaceAll(/```[\s\S]*?```/g, ' ')
    .replaceAll(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replaceAll(/^\s{0,3}(#{1,6}|[-*+]|\d+\.|>)\s+/gm, '')
    .replaceAll(/[*_`]+/g, '')
    .replaceAll(/\s+/g, ' ')
    .trim()
}

/** Each entry, and the takes whose intent, verdict or notes use it, in the board's order. */
export function usesOf(x: ExperimentView, terms: Terms): TakeView[][] {
  const uses: TakeView[][] = x.glossary.map(() => [])
  for (const take of allTakes(x)) {
    const words = [take.intent, take.verdict, take.notes].filter((w) => w !== null).join('\n\n')
    for (const hit of terms.find(plainOf(words))) {
      const list = uses[hit.entry]
      if (list !== undefined && !list.includes(take)) list.push(take)
    }
  }
  return uses
}

/** A file's size as a person reads it. */
export const sizeOf = (bytes: number): string =>
  bytes < 1024
    ? `${bytes} B`
    : bytes < 1 << 20
      ? `${Math.round(bytes / 1024)} KB`
      : `${(bytes / (1 << 20)).toFixed(1)} MB`

/** A take's runs, the latest first, as the Bench's details list them. */
export const runsNewestFirst = (take: TakeView): Run[] => take.runs.toSorted((a, b) => b.n - a.n)

/**
 * A record's entry by key, or `undefined` for a key it lacks. Said out loud rather than
 * indexed, because the page's components are linted without `noUncheckedIndexedAccess` and an
 * index there reads as never missing.
 */
export const entryOf = <T>(record: Readonly<Record<string, T>>, key: string): T | undefined =>
  record[key]

/** A take's table exhibits in the order its pipeline writes them, the rest after by name. */
export const byStep = (exhibits: readonly ExhibitFile[]): ExhibitFile[] =>
  exhibits.toSorted((a, b) => (a.step ?? Infinity) - (b.step ?? Infinity) || 0)

/** A record's entries by key. */
export const entriesByKey = <T>(record: Readonly<Record<string, T>>): [string, T][] =>
  Object.entries(record).toSorted(([a], [b]) => a.localeCompare(b))
