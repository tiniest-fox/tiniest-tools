import type { Terms } from '@tiniestfox/kit/glossary'
import type {
  ArchiveView,
  ExhibitFile,
  ExperimentView,
  RecordedStage,
  Run,
  StageView,
  StoredRecord,
  TakeView,
} from '../experiment/model.ts'

/* What the screens ask of an experiment, answered once for all three. */

export const allTakes = (x: ExperimentView): TakeView[] => x.stages.flatMap((p) => p.takes)

export const takeAt = (x: ExperimentView, path: string): TakeView | undefined =>
  allTakes(x).find((t) => t.path === path)

/** The stage's place, from 1, as the board numbers its columns. */
export const stageNo = (x: ExperimentView, stage: string): number =>
  x.stages.findIndex((p) => p.id === stage) + 1

export const keptOf = (p: StageView): TakeView | undefined => p.takes.find((t) => t.id === p.kept)

/** What the bench opens on: the newest kept take that filed something, else the newest take. */
export function defaultTake(x: ExperimentView): TakeView | undefined {
  const keptTakes = x.stages.map(keptOf).filter((t): t is TakeView => t !== undefined)
  return keptTakes.findLast((t) => t.exhibits.length > 0) ?? keptTakes.at(-1) ?? allTakes(x).at(-1)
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
    const words = [take.intent, take.verdict, ...take.notes.map((n) => n.text)]
      .filter((w) => w !== null)
      .join('\n\n')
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

/** When anything last happened in an experiment: a take made, a run started or finished, a note. */
export function activityOf(x: ExperimentView): number | null {
  let latest: number | null = null
  for (const t of allTakes(x))
    for (const s of [
      t.created,
      ...t.runs.map((r) => r.finished ?? r.started),
      ...t.notes.map((n) => n.at),
    ]) {
      const v = s === null ? Number.NaN : Date.parse(s)
      if (!Number.isNaN(v) && (latest === null || v > latest)) latest = v
    }
  return latest
}

/** `29 Dec 2026, 10:15`, in the reader's own time: when a record was archived. */
export function dayAndTime(iso: string): string {
  const d = new Date(iso)
  const day = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
  return `${day}, ${two(d.getHours())}:${two(d.getMinutes())}`
}

/** Which rows of the index are listed. */
export type Shown = 'all' | 'here' | 'archived'

/** One experiment on the index: here, only in the archive, or both. */
export interface IndexRow {
  readonly name: string
  readonly title: string
  readonly local: boolean
  readonly href: string
  readonly stages: readonly RecordedStage[]
  /** Newest first. */
  readonly records: readonly StoredRecord[]
  /** Whether a record holds the experiment here as it is now. */
  readonly kept: boolean
}

/**
 * The index's rows, most recent activity first and an experiment with none last. A name both
 * here and archived is one row, the experiment here; one only archived opens its newest record
 * and is placed by when that was stored.
 */
export function indexRows(
  all: readonly ExperimentView[],
  archive: ArchiveView | null,
  stagesOf: (x: ExperimentView) => readonly RecordedStage[],
): IndexRow[] {
  const records = archive?.records ?? []
  const of = (name: string): StoredRecord[] => records.filter((r) => r.name === name)
  // Zero for none sorts it last, since every real time is after 1970; -Infinity would make
  // two experiments with none compare as NaN.
  const here = all.map((x): [number, IndexRow] => [
    activityOf(x) ?? 0,
    {
      name: x.name,
      title: x.title,
      local: true,
      href: `${encodeURIComponent(x.name)}/`,
      stages: stagesOf(x),
      records: of(x.name),
      kept: entryOf(archive?.kept ?? {}, x.name) === true,
    },
  ])
  const names = new Set(records.map((r) => r.name).filter((n) => !all.some((x) => x.name === n)))
  const away = [...names].flatMap((name): [number, IndexRow][] => {
    const stored = of(name)
    const newest = stored.at(0)
    if (newest === undefined) return []
    const { title, href, stages, archived } = newest
    return [
      [
        Date.parse(archived),
        { name, title, local: false, href, stages, records: stored, kept: false },
      ],
    ]
  })
  return [...here, ...away].toSorted(([a], [b]) => b - a).map(([, row]) => row)
}
