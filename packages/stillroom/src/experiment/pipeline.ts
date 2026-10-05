import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import { formatOf } from '../exhibit/files.ts'
import type { Format } from './model.ts'
import { FILES, KEPT, NAME } from './format.ts'
import { readRequest, type CallRequest } from './request.ts'
import { parseYaml, yamlProblem } from './yaml.ts'

/*
 * A take's `pipeline.yaml`: the tables it reads, then the steps that make its exhibits. The
 * loader and the runner read it through this one function, so a pipeline `check` accepts is
 * exactly one `run` will run.
 *
 * Each step is parsed by the key that names its kind rather than through a union of schemas:
 * a union refuses a misspelt key with "invalid input" for the whole step, and the agent needs
 * to be told which key.
 *
 * `rows` names the one table a trial or labelled run cuts, and `trial` how a trial cuts it.
 * Only one table, never every table with the key column: a lookup table read beside it, such
 * as every symbol a candidate is compared with, would lose the rows its joins need.
 */

/** A table's name in a pipeline, and its exhibit's name without `.jsonl`. No dots, so a name never looks like a file. */
const TABLE = /^[A-Za-z0-9][A-Za-z0-9_-]*$/
const table = z.string().regex(TABLE, { message: 'a table name is letters, digits, _ and -' })
const text = z.string().min(1)
const cache = z.literal('never', { message: 'cache is never, or left out' }).optional()

const trialFile = z.strictObject({
  size: z
    .union([
      z.number().int().positive(),
      z.string().regex(/^(100|[1-9]?[0-9](\.[0-9]+)?)%$/, {
        message: 'size is a count of rows, or a percentage such as 10%',
      }),
    ])
    .optional(),
  by: z.union([text, z.array(text).min(1)]).optional(),
  seed: z.number().int().optional(),
})

const pipelineFile = z
  .strictObject({
    inputs: z.record(table, text).optional(),
    rows: table.optional(),
    trial: trialFile.optional(),
    steps: z.array(z.unknown()).min(1),
  })
  .refine((p) => p.trial === undefined || p.rows !== undefined, {
    message: 'trial says how a trial cuts the rows table; name that table in rows',
    path: ['trial'],
  })

const scriptStep = z.strictObject({
  script: text,
  reads: z.union([table, z.array(table)]).optional(),
  writes: table,
  recorded: z.literal(true, { message: 'recorded is true, or left out' }).optional(),
  cache,
})

const mapStep = z.strictObject({
  map: text,
  reads: table,
  writes: table,
  parallel: z.number().int().positive().optional(),
  cache,
})

/** `cache` here is the step's reuse; how long a response is kept is the request file's own `cache`. */
const callStep = z.strictObject({
  call: text,
  reads: table,
  writes: table,
  keep: z.array(text).min(1).optional(),
  parallel: z.number().int().positive().optional(),
  repeat: z.number().int().positive().optional(),
  cache,
})

/**
 * A call log's own columns, each with the sentence the page shows on it: stillroom writes
 * them, so stillroom describes them, and `files.yaml` describes only the columns a step keeps.
 */
export const CALL_LOG_COLUMNS: Readonly<Record<string, string>> = {
  _from: 'The row’s position in the table the step read, from 1.',
  _repeat:
    'Which send of the row this line is, from 1, when the step sends each row more than once.',
  url: 'The url the call went to, with any secret kept as its {{env.NAME}} placeholder.',
  body: 'The body sent, with any secret kept as its placeholder.',
  status: 'The HTTP status the answer came back with.',
  response: 'What came back: parsed when it is JSON, otherwise its text.',
  cached: 'Whether the answer came from the response cache rather than being sent.',
  ms: 'How long the call took, in milliseconds. From the cache, the original call’s time, or empty when the cache did not keep it.',
  attempts:
    'How many times it was sent: 0 when the cache answered, more than 1 when it was retried.',
  tokens_in: 'Input tokens, read from the response where the request file’s tokens.in says.',
  tokens_out: 'Output tokens, read from the response where the request file’s tokens.out says.',
  _error: 'Why the call failed, after its retries.',
}

/**
 * The columns a call writes on every row, which a `keep` column may not take: a row's `status`
 * would silently replace the call's.
 */
const CALL_COLUMNS = Object.keys(CALL_LOG_COLUMNS).filter((c) => c !== '_error')

/** The seed a trial uses when it names none: fixed, so the same rows are picked every run. */
const DEFAULT_SEED = 1
/** How many workers a map step starts, or calls a call step has in flight, when it says nothing. */
const DEFAULT_PARALLEL = 4

/** Where an input is read from: another take's exhibit, or a file in this take's `inputs/`. */
export type Source =
  | { readonly kind: 'take'; readonly take: string; readonly exhibit: string }
  | { readonly kind: 'local'; readonly file: string }

export interface Input {
  readonly name: string
  /** As the pipeline writes it. */
  readonly written: string
  readonly source: Source
  readonly format: Format
}

export type Step =
  | {
      readonly kind: 'script'
      readonly writes: string
      readonly reads: readonly string[]
      readonly command: string
      /** Its table is a call log of calls stillroom did not send; absent for any other table. */
      readonly recorded?: true
      readonly never: boolean
    }
  | {
      readonly kind: 'map'
      readonly writes: string
      readonly reads: readonly [string]
      readonly command: string
      readonly parallel: number
      readonly never: boolean
    }
  | {
      readonly kind: 'call'
      readonly writes: string
      readonly reads: readonly [string]
      /** The request file as the step names it, under the take. */
      readonly file: string
      readonly request: CallRequest
      /** Columns of the row read, copied into its call log: a key to join the log back on. */
      readonly keep: readonly string[]
      readonly parallel: number
      /**
       * How many times each row is sent, one call-log line per send, never from the cache;
       * absent when each row is sent once. Absent rather than 1 so a pipeline written before
       * repeats keeps its fingerprint, and its steps are reused.
       */
      readonly repeat?: number
      readonly never: boolean
    }

/**
 * How many rows a trial keeps: a count, a percentage of the table, or `null` for the default,
 * 10% and no more than 25.
 */
export type TrialSize = { readonly count: number } | { readonly percent: number } | null

export interface Trial {
  readonly size: TrialSize
  /** Columns whose values the sample is spread across; none samples at random. */
  readonly by: readonly string[]
  readonly seed: number
}

export interface Pipeline {
  readonly inputs: readonly Input[]
  /** The table a trial or labelled run cuts, keeping its name; `null` when none is named. */
  readonly rows: string | null
  readonly trial: Trial
  readonly steps: readonly Step[]
}

export interface ReadPipeline {
  /** `null` when the file is there and cannot be used; every reason is in `problems`. */
  readonly pipeline: Pipeline | null
  readonly problems: readonly string[]
}

/** The exhibit a step writes, under the take's `exhibits/`. */
export const exhibitOf = (writes: string): string => `${writes}.jsonl`

/** A take's pipeline, or `null` when it has no `pipeline.yaml`. */
export function readPipeline(takeDir: string): ReadPipeline | null {
  const file = path.join(takeDir, FILES.pipeline)
  if (!fs.existsSync(file)) return null
  const parsed = parseYaml(fs.readFileSync(file, 'utf8'))
  if (!parsed.ok) return { pipeline: null, problems: [yamlProblem(parsed)] }
  return pipelineOf(parsed.value, takeDir)
}

function issues(error: z.ZodError, prefix: string): string[] {
  return error.issues.map((issue) => {
    const at = [prefix, ...issue.path.map(String)].filter((p) => p !== '').join('.')
    return `${at === '' ? '' : `${at}: `}${issue.message}`
  })
}

export function pipelineOf(value: unknown, takeDir: string): ReadPipeline {
  const file = pipelineFile.safeParse(value)
  if (!file.success) return { pipeline: null, problems: issues(file.error, '') }
  const problems: string[] = []
  const inputs = Object.entries(file.data.inputs ?? {}).flatMap(([name, written]): Input[] => {
    const input = inputOf(name, written)
    if (typeof input === 'string') {
      problems.push(`inputs.${name}: ${input}`)
      return []
    }
    return [input]
  })
  const steps = file.data.steps.flatMap((raw, i): Step[] => {
    const step = stepOf(raw, `steps.${i}`, takeDir)
    if (Array.isArray(step)) {
      problems.push(...step)
      return []
    }
    return [step]
  })
  const rows = file.data.rows ?? null
  // Only over a pipeline whose every step was read: wiring a step that failed would say a
  // table it writes is missing, which is the same mistake said twice and the wrong way.
  if (problems.length === 0) problems.push(...wiring(inputs, steps, rows))
  const trial = trialOf(file.data.trial)
  return {
    pipeline: problems.length === 0 ? { inputs, rows, trial, steps } : null,
    problems,
  }
}

function trialOf(t: z.infer<typeof trialFile> | undefined): Trial {
  const size = t?.size
  const by = t?.by ?? []
  return {
    size:
      size === undefined
        ? null
        : typeof size === 'number'
          ? { count: size }
          : { percent: Number(size.slice(0, -1)) },
    by: typeof by === 'string' ? [by] : by,
    seed: t?.seed ?? DEFAULT_SEED,
  }
}

/**
 * `inputs/<file>` is this take's own; anything else is `<phase>/<take>/<exhibit>`. A phase
 * named `inputs` could not be read from, which is the price of a path that says what it is.
 */
function inputOf(name: string, written: string): Input | string {
  const format = formatOf(written)
  if (format === null) return 'an input is a CSV or JSONL table'
  const parts = written.split('/')
  if (!parts.every((p) => NAME.test(p))) {
    return 'write <phase>/<take>/<exhibit>, or inputs/<file> for one of this take’s inputs'
  }
  if (parts[0] === FILES.inputs && parts.length > 1) {
    return {
      name,
      written,
      format,
      source: { kind: 'local', file: parts.slice(1).join('/') },
    }
  }
  const [phase = '', take = '', ...exhibit] = parts
  if (exhibit.length === 0) {
    return 'write <phase>/<take>/<exhibit>, or inputs/<file> for one of this take’s inputs'
  }
  // A run says exactly what it read; `kept` would change under it whenever the mark moved.
  if (take === KEPT) {
    return `an input names one exact take, never ${phase}/${KEPT}; only an overview or Results card follows the kept take`
  }
  return {
    name,
    written,
    format,
    source: {
      kind: 'take',
      take: `${phase}/${take}`,
      exhibit: exhibit.join('/'),
    },
  }
}

function stepOf(raw: unknown, at: string, takeDir: string): Step | string[] {
  if (typeof raw !== 'object' || raw === null) return [`${at}: a step is a mapping`]
  // The sample step was replaced by run kinds; said by name, since a pipeline written before
  // them would otherwise be told only that a step has no kind.
  if ('sample' in raw) {
    return [
      `${at}: there is no sample step: name the table a trial cuts in rows, and run with --trial; a subset meant to last is a script step`,
    ]
  }
  const kinds = ['script', 'map', 'call'].filter((k) => k in raw)
  if (kinds.length !== 1) {
    return [`${at}: a step has exactly one of script, map or call`]
  }
  if ('call' in raw) {
    const s = callStep.safeParse(raw)
    if (!s.success) return issues(s.error, at)
    const request = readRequest(takeDir, s.data.call)
    if (Array.isArray(request)) return request.map((p) => `${at}.call: ${p}`)
    const keep = s.data.keep ?? []
    const taken = keep.filter((col) => CALL_COLUMNS.some((c) => c === col))
    if (taken.length > 0) {
      return [
        `${at}.keep: ${taken.join(', ')} is a call log column already; rename it in the step before`,
      ]
    }
    return {
      kind: 'call',
      writes: s.data.writes,
      reads: [s.data.reads],
      file: s.data.call,
      request,
      keep,
      parallel: s.data.parallel ?? DEFAULT_PARALLEL,
      ...(s.data.repeat === undefined ? {} : { repeat: s.data.repeat }),
      never: s.data.cache === 'never',
    }
  }
  if ('script' in raw) {
    const s = scriptStep.safeParse(raw)
    if (!s.success) return issues(s.error, at)
    const reads = s.data.reads ?? []
    return {
      kind: 'script',
      writes: s.data.writes,
      reads: typeof reads === 'string' ? [reads] : reads,
      command: s.data.script,
      // Only when asked for, so a pipeline written before recorded logs keeps its fingerprint.
      ...(s.data.recorded === true ? { recorded: true } : {}),
      never: s.data.cache === 'never',
    }
  }
  const s = mapStep.safeParse(raw)
  if (!s.success) return issues(s.error, at)
  return {
    kind: 'map',
    writes: s.data.writes,
    reads: [s.data.reads],
    command: s.data.map,
    parallel: s.data.parallel ?? DEFAULT_PARALLEL,
    never: s.data.cache === 'never',
  }
}

/**
 * Every table is named once, and a step reads only inputs and the steps before it. A cut keeps
 * its table's name, so the steps after it read `candidates` whether the run is a trial or
 * full; it applies as the table is read or written, before any step reads it, so one name
 * never means two tables in one run.
 */
function wiring(inputs: readonly Input[], steps: readonly Step[], rows: string | null): string[] {
  const problems: string[] = []
  const known = new Set(inputs.map((i) => i.name))
  for (const [i, step] of steps.entries()) {
    for (const read of step.reads) {
      if (known.has(read)) continue
      const later = steps.slice(i + 1).some((s) => s.writes === read)
      problems.push(
        later
          ? `steps.${i}: reads ${read}, which a later step writes`
          : `steps.${i}: reads ${read}, which is neither an input nor written by a step before it`,
      )
    }
    if (known.has(step.writes)) {
      problems.push(`steps.${i}: writes ${step.writes}, a name already taken`)
    }
    known.add(step.writes)
  }
  if (rows !== null && !known.has(rows)) {
    problems.push(`rows: ${rows} is neither an input nor a table a step writes`)
  }
  return problems
}

const count =
  (min: number) =>
  (v: unknown): boolean =>
    typeof v === 'number' && Number.isInteger(v) && v >= min
const finite = (v: unknown): boolean => typeof v === 'number' && Number.isFinite(v)

/** What each call-log column holds when a line has it, said the way a problem names it. */
const SHAPES: Readonly<Record<string, readonly [(v: unknown) => boolean, string]>> = {
  _from: [count(1), 'a whole number from 1'],
  _repeat: [count(1), 'a whole number from 1'],
  url: [(v) => typeof v === 'string' && v !== '', 'text'],
  status: [(v) => finite(v) || (typeof v === 'string' && v !== ''), 'a number or text'],
  cached: [(v) => typeof v === 'boolean', 'true or false'],
  ms: [(v) => v === null || (finite(v) && Number(v) >= 0), 'milliseconds, or null'],
  attempts: [count(0), 'a whole number from 0'],
  tokens_in: [(v) => v === null || finite(v), 'a number, or null'],
  tokens_out: [(v) => v === null || finite(v), 'a number, or null'],
  _error: [(v) => typeof v === 'string', 'text'],
}

/**
 * Why a line of a recorded call log is not a call: it says what was called, in `url`, and
 * what came back, in `response`, unless it is an error row, which says why in `_error`; and each call-log column it
 * has holds what a call step would write there. `null` for a line that is a call. Other
 * columns are the line's own, as a call step's kept columns are.
 */
export function callLineProblem(row: Readonly<Record<string, unknown>>): string | null {
  // An error row is the row as it was, with why it failed: an earlier step's carries no url.
  if (!('_error' in row)) {
    if (!('url' in row)) return 'has no url, which says what was called'
    if (!('response' in row)) return 'has no response, and no _error saying why there is none'
  }
  for (const [col, [ok, what]] of Object.entries(SHAPES)) {
    if (col in row && !ok(row[col])) return `${col} is ${what}, not ${JSON.stringify(row[col])}`
  }
  return null
}
