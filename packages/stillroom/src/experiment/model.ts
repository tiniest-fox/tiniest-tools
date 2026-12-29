import type { FenceRuns } from '@tiniestfox/kit/ui/syntax'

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
  /** Not here, because the record this copy came from went without it; `size` is what it was. */
  readonly leftOut: boolean
  /** The place from 1 of the pipeline step that writes it; `null` when no step does. */
  readonly step: number | null
  /** The agent's note on it, from `files.yaml`. */
  readonly note: string | null
  /**
   * A sentence on each column, by name: the agent's from `files.yaml`, and stillroom's own on a
   * call log's columns, which the agent does not write.
   */
  readonly columns: Readonly<Record<string, string>>
}

/** One range of a file, with its lines as the file has them now. */
export interface Range {
  readonly from: number
  readonly to: number
  readonly says: string | null
  /** The range's lines in the pseudo notation, which Method can draw in their place. */
  readonly pseudo: string | null
  readonly lines: readonly string[]
}

/**
 * A file of the take's own: `pipeline.yaml`, its scripts and request files, any other code,
 * and every file in its `inputs/`. What the take is made of, as Method draws it.
 */
export interface TakeFile {
  /** Its path in the take, as `files.yaml` keys it: `parse.mjs`, `inputs/questions.json`. */
  readonly path: string
  /** `input` for a file under `inputs/`; everything else is the take's code. */
  readonly kind: 'code' | 'input'
  readonly size: number
  /** CSV and JSONL are drawn as tables. */
  readonly format: Format | null
  /** Whether it reads as text; a file that does not is listed by name and size only. */
  readonly text: boolean
  /** Not here, as an exhibit's `leftOut`; never `text`, since there is nothing to read. */
  readonly leftOut: boolean
  /** The agent's note on it, markdown, from `files.yaml`. */
  readonly note: string | null
  /**
   * For an input, the files of code that read it: `read-by` in `files.yaml`, and the steps whose
   * `reads` name it in `pipeline.yaml`, in the take's file order.
   */
  readonly readBy: readonly string[]
  /** The ranges `files.yaml` names, in order. */
  readonly ranges: readonly Range[]
}

/** A table's join to a gold set, as `gold.yaml` declares it. */
export interface GoldJoin {
  /** The take that files the gold set, `<stage>/<take>`. */
  readonly gold: string
  /** The column holding this take's own answer, compared with the label. */
  readonly answer: string | null
  /** The gold set's table was left out of the record this copy came from, so nothing joins. */
  readonly leftOut: boolean
}

/**
 * Why a take's read of another take may be out of date. Only said, never acted on: nothing
 * re-runs a take because what it read moved on.
 */
/** One note on a take: when it was added, after which run, and what it says in markdown. */
export interface Note {
  readonly at: string
  /** The take's latest run when the note was added; `null` before it had run. */
  readonly run: number | null
  readonly text: string
}

export interface Stale {
  /** The take read, `<stage>/<take>`, as `reads` names it. */
  readonly read: string
  /** The pipeline input that reads it. */
  readonly input: string
  /**
   * `outtake`: its stage keeps another take. `changed`: it is not what the latest run
   * read. `not full`: its own latest run covered only some rows.
   */
  readonly why: 'outtake' | 'changed' | 'not full'
  readonly says: string
}

/**
 * What a take's number is, which says how the take card draws it: a yield counts what came
 * out, a pass what got through of a whole, labels what a labelled take found of a whole, a
 * score is on a 0 to 1 scale where higher is better, and a time is milliseconds where lower is
 * better, compared between takes as a ratio.
 */
export const MEASURE_KINDS = ['yield', 'pass', 'labels', 'score', 'time'] as const
export type MeasureKind = (typeof MEASURE_KINDS)[number]

/** The one number a take files, so a stage's takes can be compared card by card. */
export interface Measure {
  /** What it counts, such as "flagged"; the takes of one stage are meant to share it. */
  readonly label: string
  readonly kind: MeasureKind
  readonly value: number
  /** A pass's or labels' total: `value` of `of`. `null` for a yield, a score or a time. */
  readonly of: number | null
}

export interface TakeView {
  /** The take's folder name. */
  readonly id: string
  readonly stage: string
  /** `<stage>/<take>`, as `reads` and `kept` name it. */
  readonly path: string
  readonly created: string | null
  /** The take `take` copied it from, `<stage>/<take>`, as its `take.yaml` records it. */
  readonly from: string | null
  /**
   * What a file's change is marked against: `from` when that take is there, otherwise, for a
   * take made before `from` was recorded, the take before it in its stage. `null` for a first take.
   */
  readonly baseline: string | null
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
  /**
   * What the take tries, in one sentence, compared with the take it came from; written when it
   * is created. A take's only descriptive text besides its verdict.
   */
  readonly intent: string | null
  /**
   * What its run showed, in a line, written after it ran: how it compares with the take it was
   * copied from and with the kept take.
   */
  readonly verdict: string | null
  /** What `stillroom note` appended to `notes.jsonl`, oldest first; empty when none. */
  readonly notes: readonly Note[]
  readonly measure: Measure | null
  /** Oldest first. */
  readonly runs: readonly Run[]
  /** Those named in `lenses.yaml` first, in its order, then the rest by name. */
  readonly exhibits: readonly ExhibitFile[]
  /** By exhibit name. */
  readonly lenses: Readonly<Record<string, readonly Lens[]>>
  /**
   * The take's own files in the order Method reads them: `pipeline.yaml`, then each file of
   * code in pipeline order with the inputs it reads just before it, then any input nothing
   * reads.
   */
  readonly files: readonly TakeFile[]
  /**
   * The gold set this take files: its exhibit and key column, and the labels a score counts
   * as positive besides `true`.
   */
  readonly gold: {
    readonly files: string
    readonly key: string
    readonly positive: readonly string[]
  } | null
  /** By exhibit name. */
  readonly joins: Readonly<Record<string, GoldJoin>>
  /** Paths in the take, exhibits and logs included, that the record this copy came from went without. */
  readonly leftOut: readonly string[]
  /** Whether it has an `overview.yaml`, which gives it an Overview tab, first. */
  readonly overview: boolean
}

export interface StageView {
  readonly id: string
  readonly title: string
  readonly purpose: string | null
  /** The kept take's folder name. */
  readonly kept: string | null
  readonly noneKeptBecause: string | null
  /** What the stage learned, from `stage.yaml`, gathered on Results. */
  readonly findings: Findings | null
  /** What the stage has not settled, from `stage.yaml`, drawn on Results under its findings. */
  readonly unknowns: Findings | null
  /** Oldest first. */
  readonly takes: readonly TakeView[]
}

/**
 * Where a piece of the agent's text stands against what has run since it was written:
 * `current`; `unconfirmed`, with no `as-of` to hold it to; or `outdated`, a later run or a
 * change of kept take having overtaken it, which `why` names. Only the agent clears it.
 */
export interface TextMark {
  readonly state: 'current' | 'unconfirmed' | 'outdated'
  readonly why: string | null
}

/** A stage's findings, or its unknowns: one a line, and where they stand. */
export interface Findings {
  readonly items: readonly string[]
  readonly mark: TextMark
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
  readonly stages: readonly StageView[]
  /** Whether it has a `results.yaml`; Results also shows when any stage has findings or unknowns. */
  readonly results: boolean
  readonly glossary: readonly TermView[]
  /** How many problems the loader found; `stillroom check` lists them, and the page does not. */
  readonly problems: number
}

/** What the page is sent of the experiment: the view, and the colour of its prose's fences. */
export interface ExperimentPage extends ExperimentView {
  readonly fences: FenceRuns
  /** Set when this is a record opened from the archive; `null` for an experiment here. */
  readonly past: PastCopy | null
}

/** Which record a past copy is, for the line over it. */
export interface PastCopy {
  /** `mite@2026-12-29T101500000Z`, as `stillroom restore` takes it. */
  readonly ref: string
  readonly archived: string
  readonly by: string
}

/** How far a stage has got, as the index's strip draws it. */
export const SEGMENT_TONES = ['kept', 'running', 'failed', 'takes', 'unrun'] as const
export type SegmentTone = (typeof SEGMENT_TONES)[number]

/** One stage of an archived experiment, as its manifest says it. */
export interface RecordedStage {
  readonly id: string
  readonly title: string
  readonly tone: SegmentTone
  /** The stage being worked, at most one. */
  readonly current: boolean
}

/** One record as the index lists it. */
export interface StoredRecord extends PastCopy {
  readonly name: string
  readonly title: string
  readonly stages: readonly RecordedStage[]
  /** Its page, from the index's address. */
  readonly href: string
}

/** How the archive stands; every state but `ready` is a line on the index. */
export type ArchiveStanding = 'ready' | 'not-set-up' | 'offline' | 'logged-out' | 'refused'

/** The archive as the index asks for it, apart from the experiments here. */
export interface ArchiveView {
  readonly state: ArchiveStanding
  /** Reached through git rather than Cloudflare, which logs in another way. */
  readonly onGit: boolean
  /** What went wrong, or `null`. */
  readonly why: string | null
  /** Newest first. */
  readonly records: readonly StoredRecord[]
  /** How many more there are that could not be read. */
  readonly unreadable: number
  /** For each experiment here with records, whether one holds it as it is now. */
  readonly kept: Readonly<Record<string, boolean>>
}

/** The fixed columns of a gold set's exhibit, beside the key column its `gold.yaml` names. */
export const GOLD_COLUMNS = {
  split: 'split',
  label: 'label',
  also: 'also',
  reason: 'reason',
} as const

/** The split of every label in a gold set with no `split` column: nothing was tuned on it. */
export const UNSPLIT = 'holdout'

/** What the gold set says about one row of a joined table. */
export interface GoldMark {
  /** As the gold set has it: `tune` or `holdout`, or whatever else the agent wrote. */
  readonly split: string
  readonly label: string
  /** Further answers the gold set accepts beside `label`. */
  readonly also: readonly string[]
  readonly reason: string | null
  /** Whether this take's answer is the label or one `also` accepts; `null` when either side is empty or nothing is compared. */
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
  /** By split, the labelled rows whose answer agrees with the label and those that do not. */
  readonly splits: Readonly<Record<string, { readonly agree: number; readonly disagree: number }>>
}

/** One batch of a table's rows, through a lens or none. */
export interface Rows {
  readonly columns: readonly string[]
  readonly rows: readonly (readonly Cell[])[]
  /** Each row's place in the file from 1, counting rows rather than lines: a lens may reorder them. */
  readonly lines: readonly number[]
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

/*
 * What the Bench's read-only routes answer beside the experiment: a table's column profiles,
 * a file of the take drawn as runs of syntax, what changed between two takes, and a run's
 * output cut into one segment per step. Each is worked out on the server, over whole files,
 * because the page holds a table a batch at a time and cannot read another take's files.
 */

/** How many bins a profile's histogram has. */
export const BINS = 12

/** A spread of numbers: its range, mean and percentiles, and a histogram of `BINS` bins. */
export interface Spread {
  readonly min: number
  readonly max: number
  readonly mean: number
  readonly p50: number
  readonly p90: number
  readonly total: number
  readonly bins: readonly number[]
}

/**
 * One column over every row of its table. `empty` counts the rows with no value, and each kind
 * describes the rest: yes and no; a spread of numbers; nested values; a few values that repeat,
 * most common first; or free text, with its mean length and the first value as an example.
 */
export type Profile = { readonly col: string; readonly empty: number } & (
  | { readonly kind: 'empty' }
  | { readonly kind: 'bool'; readonly yes: number; readonly no: number }
  | { readonly kind: 'number'; readonly spread: Spread }
  | { readonly kind: 'nested'; readonly distinct: number }
  | {
      readonly kind: 'category'
      readonly distinct: number
      /** The five commonest values, with how many rows hold each. */
      readonly top: readonly (readonly [string, number])[]
    }
  | {
      readonly kind: 'text'
      readonly distinct: number
      readonly length: number
      readonly example: string
    }
)

export interface Profiles {
  /** Rows in the file. */
  readonly total: number
  /** One for each column, in the table's order. */
  readonly columns: readonly Profile[]
}

/** A stretch of a line in one syntax hue; `null` is plain ink. */
/**
 * The longest value the page asks the server to colour: it goes in the query string, and a
 * value past this is a payload to read in the file, not a snippet to read in a drawer.
 */
export const SNIPPET_MAX = 6000

/** A value from an opened row, coloured when it reads as code; `lang` is `null` for prose. */
export interface Snippet {
  readonly lang: string | null
  /** A line each, as `HighlightedFile` has them; empty when `lang` is `null`. */
  readonly lines: readonly (readonly SyntaxRun[])[]
}

export interface SyntaxRun {
  readonly text: string
  readonly hue: string | null
}

/** A file of the take as the page draws it: each line as runs of syntax. */
export interface HighlightedFile {
  /** Its path in the take. */
  readonly path: string
  readonly lines: readonly (readonly SyntaxRun[])[]
  /** Bytes left off the end of a file too large to send whole; `null` when it is all here. */
  readonly cut: number | null
  /** A markdown file's fences, for when it is drawn rendered; empty for any other file. */
  readonly fences: FenceRuns
}

/** How one file differs from the same path in another take. */
export interface FileChange {
  /**
   * `added`: only this take has it; `removed`: only the other does. `left out`: one of the two
   * was left out of the record this copy came from, so nothing can say.
   */
  readonly status: 'same' | 'changed' | 'added' | 'removed' | 'left out'
  /** Lines this take has that the other does not. */
  readonly added: number
  readonly removed: number
}

/** What changed in the take's own files since another take. */
export interface Since {
  /** The other take, `<stage>/<take>`. */
  readonly take: string
  readonly added: number
  readonly removed: number
  /** `true` when every file is the same, so the chip reads `=`. */
  readonly same: boolean
  /** By path in the take; a path either take holds. */
  readonly files: Readonly<Record<string, FileChange>>
}

export interface Changes {
  /** The take a file's dot is marked against; see `TakeView.baseline`. */
  readonly baseline: string | null
  /** Each other take in the stage, oldest first, then the baseline when it is in another stage. */
  readonly since: readonly Since[]
}

export interface DiffLine {
  readonly kind: 'same' | 'add' | 'del'
  readonly text: string
  /** Its number in the other take's file; `null` for an added line. */
  readonly old: number | null
  /** Its number in this take's file; `null` for a removed line. */
  readonly new: number | null
}

/** One file's unified diff from another take to this one, with three lines of context. */
export interface FileDiff extends FileChange {
  readonly path: string
  readonly since: string
  readonly hunks: readonly (readonly DiffLine[])[]
}

/** What a line of a run's output is, for how it is inked. */
export type LineKind =
  | 'plain'
  | 'error'
  | 'warning'
  | 'frame'
  | 'internal'
  | 'where'
  | 'caret'
  | 'blank'

export interface LogLine {
  readonly stream: 'stderr' | 'stdout'
  /** Its line in the stream's file from 1, or from the first line sent when the start was cut. */
  readonly n: number
  /** As written, without the step's prefix. */
  readonly text: string
  readonly kind: LineKind
}

/** What a call log says about its calls: how many, how they ended, how long and how large. */
export interface CallSummary {
  /** Rows the step sent or answered from the response cache, error rows included. */
  readonly calls: number
  readonly cached: number
  /** Rows the call made into error rows. */
  readonly errors: number
  /** How many answers came back with each status. */
  readonly status: Readonly<Record<string, number>>
  /** The rows sent more than once, by `_from`; `null` for a log from before `attempts` was recorded. */
  readonly retried: readonly number[] | null
  /** Time per call, over the calls sent; `null` when every call was cached, or none has a time. */
  readonly ms: Spread | null
  /** Calls sent whose `ms` is empty, which a recorded call log may leave so. */
  readonly msEmpty: number
  /** `null` when the request file names no token count. */
  readonly tokensIn: Spread | null
  readonly tokensOut: Spread | null
}

/** One step's part of a run's output, or the lines no step wrote. */
export interface Segment {
  /** The table the step writes; `null` for the lines no step wrote. */
  readonly step: string | null
  readonly kind: string | null
  /** A script step whose table is a call log of calls stillroom did not send. */
  readonly recorded: boolean
  readonly outcome: 'ran' | 'reused' | 'failed' | 'not run' | null
  /** The run that made the step's table, when it was reused. */
  readonly made: number | null
  readonly rows: number | null
  /** A sample step's rows before it sampled; `null` for any other step. */
  readonly of: number | null
  readonly errors: number | null
  /** The tables it read. */
  readonly reads: readonly string[]
  readonly error: string | null
  /**
   * stderr's lines, then stdout's. A call step's are never sent, and nor are a recorded log's
   * when its blocks are: they stand for them.
   */
  readonly lines: readonly LogLine[]
  /**
   * A call step's or recorded call log's summary, on the run that made the call log the take
   * holds now; `null` otherwise.
   */
  readonly calls: CallSummary | null
  /** That call log was left out of the record this copy came from, so no summary can be drawn. */
  readonly leftOut: boolean
}

/** How many rows each table exhibit holds, and how many each of its lenses lets through. */
export type Counts = Readonly<
  Record<string, { readonly rows: number; readonly lenses: Readonly<Record<string, number>> }>
>

export interface RunLog {
  readonly run: number
  readonly segments: readonly Segment[]
  /** Bytes left off the start of each stream too large to send whole. */
  readonly cut: { readonly stderr: number | null; readonly stdout: number | null }
  /** The streams left out of the record this copy came from. */
  readonly leftOut: readonly string[]
}

/*
 * An Overview's or Results' cards as the page draws them: what the agent declared, with every
 * number worked out on the server over every row of the exhibit it names. A card that cannot
 * be drawn says why in `error`, and draws nothing else.
 */

/** One label's keys in a split, and how many of them the answer got right. */
export interface ClassScore {
  readonly label: string
  readonly keys: number
  readonly right: number
}

/**
 * One answer against a gold set's labels in one split: how many keys it got right, and either
 * precision, recall and F1 when the gold set says which labels are positive, or recall per
 * label when it does not.
 */
export interface Score {
  readonly split: string
  /** Keys whose answer is the label or one `also` accepts. */
  readonly right: number
  /** Recall per label, in the order the gold set first names each; `null` for a gold set with a positive label. */
  readonly classes: readonly ClassScore[] | null
  readonly tp: number
  readonly fp: number
  readonly fn: number
  /** `null` when nothing was predicted positive, or nothing is positive, so the ratio has no value; always without a positive label. */
  readonly precision: number | null
  readonly recall: number | null
  readonly f1: number | null
  /** Labelled keys in the split. */
  readonly keys: number
  /** Of those, the keys no row has, each counted as predicted negative. */
  readonly missing: number
}

/** One answer a scores card or stat scores: its label, where it is, and a score per split. */
export interface ScoreLine {
  readonly label: string
  readonly source: string
  readonly scores: readonly Score[]
  /** Whether the gold set has no `split` column, so every label counts as holdout. */
  readonly unsplit: boolean
  readonly error: string | null
}

export const METRICS = ['accuracy', 'precision', 'recall', 'f1'] as const
export type Metric = (typeof METRICS)[number]

/**
 * How a stat or a bar card sums up one numeric column. The percentiles, the median among them,
 * are nearest-rank, as the Log's p50 and p90 are, so a stat and the Log never differ on one.
 */
export const SUMMARIES = ['median', 'mean', 'min', 'max', 'sum', 'p90', 'p95', 'p99'] as const
export type Summary = (typeof SUMMARIES)[number]

/** Whether a column holds milliseconds, which is drawn as a time: `ms`, or a name ending `_ms`. */
export const isMs = (column: string): boolean => column === 'ms' || column.endsWith('_ms')

export type StatValue =
  | { readonly kind: 'count'; readonly n: number; readonly of: number | null }
  | {
      readonly kind: 'score'
      readonly metric: Metric
      readonly v: number | null
      /** Keys right and labelled keys in the split, which accuracy is drawn as. */
      readonly right: number
      readonly keys: number
      /** The gold set's exhibit. */
      readonly against: string
    }
  | { readonly kind: 'measure'; readonly measure: Measure }
  | {
      readonly kind: 'summary'
      readonly as: Summary
      readonly column: string
      /** `null` when no row has a value in the column. */
      readonly v: number | null
      /** The exhibit, as the card names it, without the lens, which `lens` says. */
      readonly of: string
      readonly lens: string | null
    }

export interface StatView {
  readonly label: string
  readonly source: string
  /** `null` when it cannot be worked out; `error` says why. */
  readonly value: StatValue | null
  readonly error: string | null
}

/** Rows of an exhibit, through a lens or none, and what they are. */
export interface FlowCount {
  readonly n: number
  readonly says: string
}

/** A chosen value on a step or hop, such as a threshold or a model, by its label. */
export interface FlowFact {
  readonly label: string
  readonly text: string
}

export interface FlowStep {
  readonly name: string
  readonly title: string
  readonly line: string | null
  readonly count: FlowCount | null
  /** In the order written. */
  readonly facts: readonly FlowFact[]
  /** One row, with the exhibit it is from. */
  readonly example: {
    readonly source: string
    readonly row: Readonly<Record<string, Cell>>
  } | null
  readonly error: string | null
}

/** A fork's or join's hop between two steps, by their names. */
export interface FlowHop {
  readonly from: string
  readonly to: string
  readonly label: string | null
  readonly count: FlowCount | null
  readonly facts: readonly FlowFact[]
  readonly error: string | null
}

/** A named route a reader can light: its steps in order, each joined to the next by a hop. */
export interface FlowPath {
  readonly name: string
  readonly steps: readonly string[]
}

/** A table card: an exhibit of a take, through a lens, drawn by the Exhibits grid. */
export interface TableCard {
  /** `<stage>/<take>`, `kept` worked out. */
  readonly take: string
  readonly exhibit: string
  readonly lens: Lens | null
  /** Rows the lens lets through, over every row. */
  readonly rows: number
  readonly describe: Readonly<Record<string, string>>
  readonly gold: {
    readonly from: string
    readonly answer: string | null
    readonly leftOut: boolean
  } | null
  /** The columns the card shows, the key column first; `null` shows the lens's or every column. */
  readonly columns: readonly string[] | null
}

export type CardView = {
  readonly title: string | null
  readonly wide: boolean
  /** Where its numbers come from, as a line under the title. */
  readonly source: string | null
  readonly error: string | null
} & (
  | { readonly kind: 'stats'; readonly stats: readonly StatView[] }
  | {
      readonly kind: 'bar'
      /** Commonest first, or largest first when a column is summed up. */
      readonly bars: readonly { readonly label: string; readonly n: number }[]
      /**
       * Values past the ones drawn, and their rows, or, when a column is summed up, the column
       * summed up the same way over all their rows together.
       */
      readonly rest: { readonly values: number; readonly n: number }
      /**
       * The column each bar sums up, and how, with the whole column's figure over every row the
       * lens lets through; `null` when the bars count rows.
       */
      readonly summary: {
        readonly as: Summary
        readonly column: string
        readonly by: string
        readonly all: number | null
        readonly rows: number
      } | null
    }
  | { readonly kind: 'scores'; readonly lines: readonly ScoreLine[] }
  | {
      readonly kind: 'flow'
      readonly steps: readonly FlowStep[]
      /** Empty for steps joined in the order written; forks and joins otherwise, which never loop. */
      readonly hops: readonly FlowHop[]
      readonly paths: readonly FlowPath[]
    }
  | { readonly kind: 'table'; readonly table: TableCard | null }
  | { readonly kind: 'code'; readonly lines: readonly (readonly SyntaxRun[])[] }
  | {
      readonly kind: 'findings'
      readonly items: readonly string[]
      readonly mark: TextMark
      /** A stage's unknowns, under its findings on Results; `null` on a card the agent wrote. */
      readonly unknowns: Findings | null
      /** The folder name of the stage whose findings these are; `null` on a card the agent wrote. */
      readonly stage: string | null
    }
  | { readonly kind: 'text'; readonly text: string; readonly mark: TextMark }
)
