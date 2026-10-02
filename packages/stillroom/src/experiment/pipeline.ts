import fs from 'node:fs'
import path from 'node:path'
import { parse as parseYaml } from 'yaml'
import { z } from 'zod'
import { formatOf } from '../exhibit/files.ts'
import type { Format } from './model.ts'
import { FILES, NAME } from './format.ts'
import { readRequest, type CallRequest } from './request.ts'

/*
 * A take's `pipeline.yaml`: the tables it reads, then the steps that make its exhibits. The
 * loader and the runner read it through this one function, so a pipeline `check` accepts is
 * exactly one `run` will run.
 *
 * Each step is parsed by the key that names its kind rather than through a union of schemas:
 * a union refuses a misspelt key with "invalid input" for the whole step, and the agent needs
 * to be told which key.
 */

/** A table's name in a pipeline, and its exhibit's name without `.jsonl`. No dots, so a name never looks like a file. */
const TABLE = /^[A-Za-z0-9][A-Za-z0-9_-]*$/
const table = z.string().regex(TABLE, { message: 'a table name is letters, digits, _ and -' })
const text = z.string().min(1)
const cache = z.literal('never', { message: 'cache is never, or left out' }).optional()

const pipelineFile = z.strictObject({
  inputs: z.record(table, text).optional(),
  steps: z.array(z.unknown()).min(1),
})

const sampleStep = z.strictObject({
  sample: table,
  limit: z.number().int().positive(),
  order: z.enum(['random', 'first']).optional(),
  seed: z.number().int().optional(),
  writes: table,
})

const scriptStep = z.strictObject({
  script: text,
  reads: z.union([table, z.array(table)]).optional(),
  writes: table,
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
  parallel: z.number().int().positive().optional(),
  cache,
})

/** The seed a sample step uses when it names none: fixed, so the same rows are picked every run. */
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
      readonly kind: 'sample'
      readonly writes: string
      readonly reads: readonly [string]
      readonly limit: number
      readonly order: 'random' | 'first'
      readonly seed: number
    }
  | {
      readonly kind: 'script'
      readonly writes: string
      readonly reads: readonly string[]
      readonly command: string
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
      readonly parallel: number
      readonly never: boolean
    }

export interface Pipeline {
  readonly inputs: readonly Input[]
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
  let value: unknown
  try {
    value = parseYaml(fs.readFileSync(file, 'utf8'))
  } catch (err) {
    const first = err instanceof Error ? (err.message.split('\n')[0] ?? '') : 'unreadable'
    return { pipeline: null, problems: [first] }
  }
  return pipelineOf(value, takeDir)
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
  // Only over a pipeline whose every step was read: wiring a step that failed would say a
  // table it writes is missing, which is the same mistake said twice and the wrong way.
  if (problems.length === 0) problems.push(...wiring(inputs, steps))
  return { pipeline: problems.length === 0 ? { inputs, steps } : null, problems }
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
    return { name, written, format, source: { kind: 'local', file: parts.slice(1).join('/') } }
  }
  const [phase = '', take = '', ...exhibit] = parts
  if (exhibit.length === 0) {
    return 'write <phase>/<take>/<exhibit>, or inputs/<file> for one of this take’s inputs'
  }
  return {
    name,
    written,
    format,
    source: { kind: 'take', take: `${phase}/${take}`, exhibit: exhibit.join('/') },
  }
}

function stepOf(raw: unknown, at: string, takeDir: string): Step | string[] {
  if (typeof raw !== 'object' || raw === null) return [`${at}: a step is a mapping`]
  const kinds = ['sample', 'script', 'map', 'call'].filter((k) => k in raw)
  if (kinds.length !== 1) {
    return [`${at}: a step has exactly one of sample, script, map or call`]
  }
  if ('call' in raw) {
    const s = callStep.safeParse(raw)
    if (!s.success) return issues(s.error, at)
    const request = readRequest(takeDir, s.data.call)
    if (Array.isArray(request)) return request.map((p) => `${at}.call: ${p}`)
    return {
      kind: 'call',
      writes: s.data.writes,
      reads: [s.data.reads],
      file: s.data.call,
      request,
      parallel: s.data.parallel ?? DEFAULT_PARALLEL,
      never: s.data.cache === 'never',
    }
  }
  if ('sample' in raw) {
    const s = sampleStep.safeParse(raw)
    if (!s.success) return issues(s.error, at)
    return {
      kind: 'sample',
      writes: s.data.writes,
      reads: [s.data.sample],
      limit: s.data.limit,
      order: s.data.order ?? 'random',
      seed: s.data.seed ?? DEFAULT_SEED,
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

/** Every table is named once, and a step reads only inputs and the steps before it. */
function wiring(inputs: readonly Input[], steps: readonly Step[]): string[] {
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
  return problems
}
