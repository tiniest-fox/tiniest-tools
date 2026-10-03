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

/**
 * Which rows a run covered, chosen each time a take is run: a `trial` cuts the pipeline's
 * `rows` table to a small sample, to see that the code works; `labelled` cuts it to the rows
 * its gold set labels, to see how well the take scores; `full` runs every row.
 */
export const RUN_KINDS = ['full', 'trial', 'labelled'] as const
export type RunKind = (typeof RUN_KINDS)[number]

/** One execution under `stillroom run`, from its `run.json`. */
export interface Run {
  readonly n: number
  readonly command: string
  readonly kind: RunKind
  /** How many rows the cut kept, as in "30 of 295 rows of candidates"; `null` when nothing was cut. */
  readonly cut: string | null
  readonly commit: string | null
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

/** A file in the take's `inputs/`: a table when CSV or JSONL, otherwise text unless it is not. */
export interface InputFile {
  /** Its path under the take's `inputs/`. */
  readonly name: string
  readonly size: number
  readonly format: Format | null
  /** Whether it reads as text; a file that does not is listed by name and size only. */
  readonly text: boolean
  /** The agent's one line on it, from `inputs.yaml`. */
  readonly says: string | null
}

/** One range of a snippet, with its lines as the file has them now. */
export interface SnippetRange {
  readonly from: number
  readonly to: number
  readonly says: string | null
  readonly lines: readonly string[]
}

/** A part of `how.md`: prose (pseudocode in plain code blocks among it) or a snippet. */
export type HowPart =
  | { readonly kind: 'prose'; readonly text: string }
  | {
      readonly kind: 'snippet'
      /** Its path in the take. */
      readonly file: string
      /** How many lines the file has; `null` when it could not be read. */
      readonly total: number | null
      readonly ranges: readonly SnippetRange[]
    }

/** How the take's code works, from its `how.md`. */
export interface How {
  /** `snippet` when it draws any of the take's code, `pseudocode` when it only describes it. */
  readonly form: 'snippet' | 'pseudocode'
  readonly parts: readonly HowPart[]
}

/** A table's join to a gold set, as `gold.yaml` declares it. */
export interface GoldJoin {
  /** The take that files the gold set, `<phase>/<take>`. */
  readonly gold: string
  /** The column holding this take's own answer, compared with the label. */
  readonly answer: string | null
}

/**
 * Why a take's read of another take may be out of date. Only said, never acted on: nothing
 * re-runs a take because what it read moved on.
 */
export interface Stale {
  /** The take read, `<phase>/<take>`, as `reads` names it. */
  readonly read: string
  /** The pipeline input that reads it. */
  readonly input: string
  /**
   * `not of record`: its phase marks another take. `changed`: it is not what the latest run
   * read. `not full`: its own latest run covered only some rows.
   */
  readonly why: 'not of record' | 'changed' | 'not full'
  readonly says: string
}

export const MEASURE_TYPES = ['count', 'ratio', 'percentage', 'number'] as const
export type MeasureType = (typeof MEASURE_TYPES)[number]

/** The one number a take files, so a stage's takes can be compared down a column. */
export interface Measure {
  /** What it counts, such as "flagged"; the takes of one stage are meant to share it. */
  readonly label: string
  readonly type: MeasureType
  readonly value: number
  /** A ratio's total: `value` of `of`. `null` for every other type. */
  readonly of: number | null
}

export interface TakeView {
  /** The take's folder name. */
  readonly id: string
  readonly phase: string
  /** `<phase>/<take>`, as `reads` and `record` name it. */
  readonly path: string
  readonly label: string
  readonly created: string | null
  /**
   * The kind of its latest run, which its exhibits, verdict and measure describe; `null`
   * before it has run. A take from before pipelines says its own, as `scope`.
   */
  readonly kind: RunKind | null
  /** The latest run's cut, as `Run` says it, or a pipeline-less take's `scope-note`. */
  readonly cut: string | null
  /** From the pipeline's inputs when the take has one, otherwise as `take.yaml` lists them. */
  readonly reads: readonly string[]
  /** One for each reason a read may be out of date. */
  readonly stale: readonly Stale[]
  /** What the take is for, in a line, written when it is created. */
  readonly intent: string | null
  /**
   * What its run showed, in a line, written after it ran: how it compares with the take it was
   * copied from and with the take of record.
   */
  readonly verdict: string | null
  /** Running notes from `notes.md`, only ever added to. */
  readonly notes: string | null
  /** What it changed from the take before it, in a line. */
  readonly changed: string | null
  readonly measure: Measure | null
  /** Oldest first. */
  readonly runs: readonly Run[]
  /** Those named in `lenses.yaml` first, in its order, then the rest by name. */
  readonly exhibits: readonly ExhibitFile[]
  /** By exhibit name. */
  readonly lenses: Readonly<Record<string, readonly Lens[]>>
  readonly inputs: readonly InputFile[]
  /** `null` when the take has no `how.md`. */
  readonly how: How | null
  /** The gold set this take files: its exhibit and key column. */
  readonly gold: { readonly files: string; readonly key: string } | null
  /** By exhibit name. */
  readonly joins: Readonly<Record<string, GoldJoin>>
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
  /** How many problems the loader found; `stillroom check` lists them, and the page does not. */
  readonly problems: number
}

/** The fixed columns of a gold set's exhibit, beside the key column its `gold.yaml` names. */
export const GOLD_COLUMNS = {
  split: 'split',
  label: 'label',
  reason: 'reason',
} as const

/** What the gold set says about one row of a joined table. */
export interface GoldMark {
  /** As the gold set has it: `tune` or `holdout`, or whatever else the agent wrote. */
  readonly split: string
  readonly label: string
  readonly reason: string | null
  /** Whether this take's answer matches the label; `null` when either side is empty or nothing is compared. */
  readonly agrees: boolean | null
}

export const GOLD_FILTERS = ['tune', 'holdout', 'disagrees', 'unlabelled'] as const
export type GoldFilter = (typeof GOLD_FILTERS)[number]

/** How many rows through the lens each gold filter lets through. */
export interface GoldCounts {
  readonly tune: number
  readonly holdout: number
  readonly disagrees: number
  readonly unlabelled: number
  /** Whether the table has an answer column, so that disagreeing means anything. */
  readonly compares: boolean
}

/** One batch of a table's rows, through a lens or none. */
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
  /** `null` when the table joins to no gold set. */
  readonly gold: GoldCounts | null
  /** One for each row sent, `null` for a row with no label; `null` when nothing joins. */
  readonly marks: readonly (GoldMark | null)[] | null
}

/** What a take's latest run says about it. */
export type Status = 'ok' | 'not run' | 'failed' | 'no finish recorded'

export function statusOf(take: TakeView): Status {
  const last = take.runs.at(-1)
  if (last === undefined) return 'not run'
  if (last.finished === null) return 'no finish recorded'
  return last.exit === 0 ? 'ok' : 'failed'
}
