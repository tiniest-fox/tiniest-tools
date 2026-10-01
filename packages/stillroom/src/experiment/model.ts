/*
 * An experiment as the page draws it, and the rows it asks for: the contract between the
 * server, which reads the folder, and the page, which only renders what it is sent. Values
 * only — no zod, no Node — because the page imports this file.
 *
 * `null` is "the file was read and holds nothing here"; a field the format calls optional
 * arrives as `null` rather than missing, so the page never has to tell the two apart.
 */

export type Cell = string | number | boolean | null

export const OPS = ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'contains', 'empty', 'nonempty'] as const
export type Op = (typeof OPS)[number]

export interface Where {
  readonly col: string
  readonly op: Op
  readonly value: Cell
}

/** A view over one exhibit the agent prepared: which rows, in which order, which columns. */
export interface Lens {
  readonly id: string
  readonly name: string
  readonly description: string | null
  /** The person's words that asked for it, verbatim. */
  readonly question: string | null
  readonly where: readonly Where[]
  readonly sort: { readonly col: string; readonly dir: 'asc' | 'desc' } | null
  /** Columns shown, in order; `null` shows every column. */
  readonly columns: readonly string[] | null
}

/** One execution under `stillroom run`, from its `run.json`. */
export interface Run {
  readonly n: number
  readonly command: string
  readonly commit: string | null
  readonly dirty: boolean | null
  readonly started: string
  /** `null` when the run has no finish recorded: killed, or still going. */
  readonly finished: string | null
  readonly exit: number | null
  readonly signal: string | null
}

/** Table formats the page draws; anything else is listed by name and size. */
export type Format = 'csv' | 'jsonl'

export interface ExhibitFile {
  /** Its path under the take's `exhibits/`. */
  readonly name: string
  readonly size: number
  readonly format: Format | null
}

export interface TakeView {
  /** The take's folder name. */
  readonly id: string
  readonly phase: string
  /** `<phase>/<take>`, as `reads` and `record` name it. */
  readonly path: string
  readonly label: string
  readonly created: string | null
  readonly scope: 'full' | 'trial'
  readonly scopeNote: string | null
  readonly reads: readonly string[]
  readonly note: string | null
  /** Oldest first. */
  readonly runs: readonly Run[]
  readonly exhibits: readonly ExhibitFile[]
  /** By exhibit name. */
  readonly lenses: Readonly<Record<string, readonly Lens[]>>
}

export interface PhaseView {
  readonly id: string
  readonly title: string
  readonly purpose: string | null
  /** The take of record's folder name. */
  readonly record: string | null
  readonly noRecordBecause: string | null
  /** Oldest first. */
  readonly takes: readonly TakeView[]
}

export interface TermView {
  readonly term: string
  readonly aliases: readonly string[]
  readonly definition: string
  /** What it is not the same as. */
  readonly not: string | null
}

export interface ExperimentView {
  readonly name: string
  readonly title: string
  /** The person's request, verbatim. */
  readonly asked: string | null
  readonly aim: string | null
  readonly phases: readonly PhaseView[]
  readonly glossary: readonly TermView[]
  /** How many problems `stillroom check` would report; the page only says that there are some. */
  readonly problems: number
}

/** One batch of an exhibit's rows, through a lens or none. */
export interface Rows {
  readonly columns: readonly string[]
  readonly rows: readonly (readonly Cell[])[]
  readonly offset: number
  /** Rows the lens lets through. */
  readonly matched: number
  /** Rows in the file. */
  readonly total: number
  /** JSONL lines that were not a JSON object, left out of every count. */
  readonly skipped: number
}

/** What a take's latest run says about it. */
export type Status = 'ok' | 'not run' | 'failed' | 'no finish recorded'

export function statusOf(take: TakeView): Status {
  const last = take.runs.at(-1)
  if (last === undefined) return 'not run'
  if (last.finished === null) return 'no finish recorded'
  return last.exit === 0 ? 'ok' : 'failed'
}
