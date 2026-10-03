import { z } from 'zod'
import { MEASURE_TYPES, OPS, RUN_KINDS, type RunKind } from './model.ts'

/*
 * The files an agent writes by hand, and the one `run` writes. Every schema is strict: a
 * misspelt key is refused by name rather than ignored, because an agent learns this format
 * from the skill and a typo that silently drops a field is the mistake it would never see.
 */

export const EXPERIMENTS_DIR = '.experiments'
export const FILES = {
  experiment: 'experiment.yaml',
  aim: 'aim.md',
  glossary: 'glossary.yaml',
  phase: 'phase.yaml',
  take: 'take.yaml',
  pipeline: 'pipeline.yaml',
  notes: 'notes.md',
  /** Retired: what a take was for and found is `intent` and `verdict` in `take.yaml` now. */
  retiredNote: 'note.md',
  lenses: 'lenses.yaml',
  inputs: 'inputs',
  inputNotes: 'inputs.yaml',
  how: 'how.md',
  gold: 'gold.yaml',
  exhibits: 'exhibits',
  runs: 'runs',
  run: 'run.json',
  stdout: 'stdout.log',
  stderr: 'stderr.log',
} as const

/**
 * The experiment's response cache, shared by its takes. Hidden, so the loader, which reads
 * only folders a name could address, never mistakes it for a phase.
 */
export const RESPONSES = '.responses'

/**
 * What a take is made of that is not its code or inputs: `take` leaves these behind when
 * it copies a take forward, because each belongs to the attempt that wrote it. A retired
 * `note.md` is among them so that a take still holding one never copies it forward, and never
 * counts it as code.
 */
export const TAKE_OWN = [
  FILES.take,
  FILES.notes,
  FILES.retiredNote,
  FILES.exhibits,
  FILES.runs,
] as const

/** An experiment, phase or take's folder name: one path segment, nothing hidden. */
export const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/

const text = z.string().min(1)

/** `<phase>/<take>`, as `reads`, `record` and a gold join name a take. */
export function isTakePath(s: string): boolean {
  const parts = s.split('/')
  return parts.length === 2 && parts.every((p) => NAME.test(p))
}

export const experimentFile = z.strictObject({
  title: text,
  asked: text.optional(),
  phases: z.array(z.string().regex(NAME)),
})

export const phaseFile = z
  .strictObject({
    title: text,
    purpose: text.optional(),
    record: z.string().regex(NAME).optional(),
    'no-record-because': text.optional(),
  })
  .refine((p) => p.record === undefined || p['no-record-because'] === undefined, {
    message: 'a phase has a take of record or a reason it has none, not both',
  })

/**
 * A take's one number, in a form the page formats the same way on every take. The value is
 * checked against its form here, so a percentage of 136 or 31 of 13 is refused by name
 * rather than drawn: the stage page compares measures down one column.
 */
const measure = z
  .strictObject({
    label: text,
    type: z.enum(MEASURE_TYPES),
    value: z.number(),
    of: z.number().optional(),
  })
  .superRefine((m, ctx) => {
    const bad = (message: string): void => {
      ctx.addIssue({ code: 'custom', message })
    }
    if (m.type !== 'ratio' && m.of !== undefined)
      bad(`of: only a ratio has a total, and this measure is a ${m.type}`)
    if (m.type === 'count' && !(Number.isInteger(m.value) && m.value >= 0))
      bad('value: a count is a whole number, 0 or more')
    if (m.type === 'percentage' && !(m.value >= 0 && m.value <= 100))
      bad('value: a percentage is from 0 to 100')
    if (m.type === 'ratio') {
      if (m.of === undefined) bad('of: a ratio names its total, as in 31 of 53')
      else if (!(m.value >= 0 && m.value <= m.of))
        bad(`value: a ratio's value is from 0 to its total (${m.of})`)
    }
  })

export const takeFile = z.strictObject({
  label: text.optional(),
  created: text.optional(),
  scope: z.enum(['full', 'trial']).optional(),
  'scope-note': text.optional(),
  reads: z.array(z.string()).optional(),
  intent: text.optional(),
  verdict: text.optional(),
  changed: text.optional(),
  measure: measure.optional(),
})

const cell = z.union([z.string(), z.number(), z.boolean(), z.null()])

const where = z
  .strictObject({ col: text, op: z.enum(OPS), value: cell.optional() })
  .refine((w) => w.op === 'empty' || w.op === 'nonempty' || w.value !== undefined, {
    message: 'every op but empty and nonempty compares against a value',
  })

export const lensFile = z.record(
  z.string(),
  z.array(
    z.strictObject({
      id: z.string().regex(NAME),
      name: text,
      description: text.optional(),
      question: text.optional(),
      where: z.array(where).optional(),
      sort: z.strictObject({ col: text, dir: z.enum(['asc', 'desc']).optional() }).optional(),
      columns: z.array(text).optional(),
    }),
  ),
)

/** The agent's one line on each input, keyed by its path under `inputs/`. */
export const inputsFile = z.record(z.string(), text)

/**
 * A take's gold set and the tables that join to one. `files` and `key` say this take files a
 * gold set; the exhibit they name holds the fixed columns `split`, `label` and `reason`, so
 * the agent declares two keys rather than every column. `joins` is keyed by exhibit, and each
 * names the gold take, never "the take of record": a join is fixed to the labels it was
 * compared with, whichever take is marked later.
 */
export const goldFile = z
  .strictObject({
    files: text.optional(),
    key: text.optional(),
    joins: z
      .record(
        z.string(),
        z.strictObject({
          gold: z.string().refine((g) => isTakePath(g), {
            message: 'gold names the take that files the gold set, as <phase>/<take>',
          }),
          answer: text.optional(),
        }),
      )
      .optional(),
  })
  .refine((g) => (g.files === undefined) === (g.key === undefined), {
    message: 'a take that files a gold set names both its exhibit (files) and its key column',
  })

/**
 * A ```` ```yaml snippet ```` fence in `how.md`: lines of a file in the take, read from the
 * file whenever the page is drawn and never pasted, so the explanation cannot quote code the
 * take no longer has. One caption per range, which is why this is not walkdown's one-string
 * slice: a slice has nowhere to put a caption.
 */
export const snippetFence = z.strictObject({
  file: text,
  ranges: z
    .array(
      z.strictObject({
        lines: z.union([
          z.number().int().positive(),
          z.string().regex(/^\d+(-\d+)?$/, {
            message: 'lines is <from>-<to>, such as 13-14',
          }),
        ]),
        says: text.optional(),
        /** What `check` printed for these lines; a string, because hex can read as a number. */
        hash: z
          .string({ message: 'hash is the text check printed, in quotes' })
          .regex(/^[0-9a-f]{8}$/, {
            message: 'hash is the eight characters check printed',
          })
          .optional(),
      }),
    )
    .min(1),
})

export const glossaryFile = z.array(
  z.strictObject({
    term: text,
    aliases: z.array(text).optional(),
    definition: text,
    not: text.optional(),
  }),
)

/**
 * What a step left in its run's record. `fingerprint` is the hash that decides reuse: a later
 * run whose step hashes the same reuses `output` rather than running again, and `made` is the
 * run that wrote it. `of` is how many rows the run's cut read, on the entry for the table it
 * cut: a step's whose table it is, or one of kind `cut` for an input. A run from before run
 * kinds has it on a `sample` step instead.
 */
const stepRecord = z.object({
  writes: z.string(),
  kind: z.string(),
  outcome: z.enum(['ran', 'reused', 'failed', 'not run']),
  fingerprint: z.string().nullable(),
  inputs: z.record(z.string(), z.string()),
  made: z.number().nullable(),
  output: z.string().nullable(),
  rows: z.number().nullable(),
  errors: z.number().nullable(),
  of: z.number().optional(),
  error: z.string().optional(),
})
export type StepRecord = z.infer<typeof stepRecord>

/**
 * What `run` writes. Read back loosely: a run with no finish is a run that was killed, a
 * run from before pipelines has neither `inputs` nor `steps`, and one from before `dirty` was
 * dropped still carries it, which a loose object strips rather than refuses.
 */
export const runFile = z.object({
  command: z.string(),
  /** Absent from a run before run kinds, whose kind its sample steps say. */
  kind: z.enum(RUN_KINDS).optional(),
  commit: z.string().nullable(),
  started: z.string(),
  finished: z.string().nullable().optional(),
  exit: z.number().nullable().optional(),
  signal: z.string().nullable().optional(),
  /** Each pipeline input as the run read it: where from, and its contents' hash. */
  inputs: z.record(z.string(), z.object({ path: z.string(), hash: z.string() })).optional(),
  steps: z.array(stepRecord).optional(),
})
export type RunFile = z.infer<typeof runFile>

/**
 * A run's kind. One from before run kinds is a trial when one of its sample steps kept fewer
 * rows than it read, the way the page read such a take then, and full otherwise.
 */
export function runKindOf(file: RunFile): RunKind {
  if (file.kind !== undefined) return file.kind
  const cut = (file.steps ?? []).some(
    (s) =>
      s.kind === 'sample' &&
      s.of !== undefined &&
      s.rows !== null &&
      s.rows + (s.errors ?? 0) < s.of,
  )
  return cut ? 'trial' : 'full'
}

/** A take's address under `.experiments/`: `<experiment>/<phase>/<take>`. */
export interface TakeAddress {
  readonly experiment: string
  readonly phase: string
  readonly take: string
}

export function parseAddress(arg: string): TakeAddress | null {
  const parts = arg.replace(/\/+$/, '').split('/')
  if (parts.length !== 3 || !parts.every((p) => NAME.test(p))) return null
  const [experiment = '', phase = '', take = ''] = parts
  return { experiment, phase, take }
}
