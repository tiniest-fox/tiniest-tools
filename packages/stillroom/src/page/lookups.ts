import type { Terms } from '@tiniestfox/kit/glossary'
import type { ExperimentView, PhaseView, Run, TakeView } from '../experiment/model.ts'

/* What the screens ask of an experiment, answered once for all three. */

export const allTakes = (x: ExperimentView): TakeView[] => x.phases.flatMap((p) => p.takes)

export const takeAt = (x: ExperimentView, path: string): TakeView | undefined =>
  allTakes(x).find((t) => t.path === path)

export const phaseOf = (x: ExperimentView, take: TakeView): PhaseView | undefined =>
  x.phases.find((p) => p.id === take.phase)

/** The phase's place, from 1, as the board numbers its columns. */
export const phaseNo = (x: ExperimentView, phase: string): number =>
  x.phases.findIndex((p) => p.id === phase) + 1

export const recordOf = (p: PhaseView): TakeView | undefined =>
  p.takes.find((t) => t.id === p.record)

export const isRecord = (x: ExperimentView, take: TakeView): boolean =>
  phaseOf(x, take)?.record === take.id

export const readBy = (x: ExperimentView, take: TakeView): TakeView[] =>
  allTakes(x).filter((t) => t.reads.includes(take.path))

/** What the bench opens on: the newest take of record that filed something, else the newest take. */
export function defaultTake(x: ExperimentView): TakeView | undefined {
  const records = x.phases.map(recordOf).filter((t): t is TakeView => t !== undefined)
  return records.findLast((t) => t.exhibits.length > 0) ?? records.at(-1) ?? allTakes(x).at(-1)
}

const plural = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`

export function tally(p: PhaseView): string {
  const trials = p.takes.filter((t) => t.scope === 'trial').length
  const parts = [plural(p.takes.length, 'take')]
  if (trials > 0) parts.push(`${trials} trial`)
  return parts.join(' · ')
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

/** The first and the last thing that happened: the earliest take, the latest run. */
export function spanOf(x: ExperimentView): string {
  const times: string[] = []
  for (const t of allTakes(x)) {
    if (t.created !== null) times.push(t.created)
    for (const r of t.runs) times.push(r.finished ?? r.started)
  }
  const known = times.toSorted()
  const [first] = known
  const last = known.at(-1)
  if (first === undefined || last === undefined) return ''
  return `${shortDate(first)} – ${shortDate(last)}`
}

/**
 * A note as one run of plain words, for a card's two-line gist: markdown's marks taken out,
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

/** Each entry, and the takes whose note uses it, in the board's order. */
export function usesOf(x: ExperimentView, terms: Terms): TakeView[][] {
  const uses: TakeView[][] = x.glossary.map(() => [])
  for (const take of allTakes(x)) {
    for (const hit of terms.find(plainOf(take.note ?? ''))) {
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
