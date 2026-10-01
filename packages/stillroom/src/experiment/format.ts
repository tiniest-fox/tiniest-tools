import { z } from 'zod'
import { OPS } from './model.ts'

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
  note: 'note.md',
  lenses: 'lenses.yaml',
  exhibits: 'exhibits',
  runs: 'runs',
  run: 'run.json',
  stdout: 'stdout.log',
  stderr: 'stderr.log',
} as const

/**
 * What a take is made of that is not its code or inputs: `take` leaves these behind when
 * it copies a take forward, because each belongs to the attempt that wrote it.
 */
export const TAKE_OWN = [FILES.take, FILES.note, FILES.exhibits, FILES.runs] as const

/** An experiment, phase or take's folder name: one path segment, nothing hidden. */
export const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/

const text = z.string().min(1)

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

export const takeFile = z.strictObject({
  label: text.optional(),
  created: text.optional(),
  scope: z.enum(['full', 'trial']).optional(),
  'scope-note': text.optional(),
  reads: z.array(z.string()).optional(),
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

export const glossaryFile = z.array(
  z.strictObject({
    term: text,
    aliases: z.array(text).optional(),
    definition: text,
    not: text.optional(),
  }),
)

/** What `run` writes. Read back loosely: a run with no finish is a run that was killed. */
export const runFile = z.object({
  command: z.string(),
  commit: z.string().nullable(),
  dirty: z.boolean().nullable(),
  started: z.string(),
  finished: z.string().nullable().optional(),
  exit: z.number().nullable().optional(),
  signal: z.string().nullable().optional(),
})
export type RunFile = z.infer<typeof runFile>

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
