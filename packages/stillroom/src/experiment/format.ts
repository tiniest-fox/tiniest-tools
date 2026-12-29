import { z } from 'zod'
import { MEASURE_KINDS, OPS, RUN_KINDS, type RunKind } from './model.ts'

/*
 * The files an agent writes by hand, and the one `run` writes. Every schema is strict: a
 * misspelt key is refused by name rather than ignored, because an agent learns this format
 * from the skill and a typo that silently drops a field is the mistake it would never see.
 */

export const EXPERIMENTS_DIR = '.experiments'
/** The one file of `.experiments/` meant to be committed: where this repository archives. */
export const CONFIG = 'stillroom.config.json'
export const FILES = {
  experiment: 'experiment.yaml',
  aim: 'aim.md',
  glossary: 'glossary.yaml',
  stage: 'stage.yaml',
  take: 'take.yaml',
  pipeline: 'pipeline.yaml',
  /** Appended to by `stillroom note`, one entry a line, never edited. */
  notes: 'notes.jsonl',
  /** Retired: a take's notes are entries `stillroom note` appends to `notes.jsonl` now. */
  retiredNotes: 'notes.md',
  /** Retired: what a take was for and found is `intent` and `verdict` in `take.yaml` now. */
  retiredNote: 'note.md',
  lenses: 'lenses.yaml',
  inputs: 'inputs',
  files: 'files.yaml',
  /** Retired: an input's line is its `note` in `files.yaml` now. */
  retiredInputNotes: 'inputs.yaml',
  /** Retired: a file's ranges and note are in `files.yaml` now, and no outline is drawn. */
  retiredHow: 'how.md',
  gold: 'gold.yaml',
  /** A take's Overview: the cards the agent lays out, every number worked out from exhibits. */
  overview: 'overview.yaml',
  /** The experiment's Results, beside `aim.md`, in the same card format. */
  results: 'results.yaml',
  exhibits: 'exhibits',
  runs: 'runs',
  run: 'run.json',
  stdout: 'stdout.log',
  stderr: 'stderr.log',
} as const

/**
 * The experiment's response cache, shared by its takes. Hidden, so the loader, which reads
 * only folders a name could address, never mistakes it for a stage.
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
  FILES.retiredNotes,
  FILES.retiredNote,
  FILES.exhibits,
  FILES.runs,
] as const

/** An experiment, stage or take's folder name: one path segment, nothing hidden. */
export const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/

/**
 * What an overview or Results card writes for a stage's kept take, `<stage>/kept`, so the card
 * follows the current answer. Reserved as a take's name, and refused everywhere a take is
 * named for what it was rather than what it is now: a pipeline input, `from`, a gold join.
 */
export const KEPT = 'kept'

const text = z.string().min(1)

/** `<stage>/<take>`, as `reads`, `kept` and a gold join name a take; never `<stage>/kept`. */
export function isTakePath(s: string): boolean {
  const parts = s.split('/')
  return parts.length === 2 && parts.every((p) => NAME.test(p)) && parts[1] !== KEPT
}

/**
 * What a piece of the agent's text was written against, as `check` prints it: `static/take-2
 * run 2`, or a list of those for Results. One string or a list, because the agent pastes it.
 */
export const asOf = z.union([text, z.array(text)]).optional()

export const experimentFile = z.strictObject({
  title: text,
  asked: text.optional(),
  stages: z.array(z.string().regex(NAME)),
})

export const stageFile = z
  .strictObject({
    title: text,
    purpose: text.optional(),
    kept: z.string().regex(NAME).optional(),
    'none-kept-because': text.optional(),
    /**
     * What the stage learned, rewritten like a verdict whenever its kept take changes, and
     * gathered on Results. Separate from any take's own findings card, so a lesson drawn
     * across several takes survives a change of kept take.
     */
    findings: z.strictObject({ items: z.array(text).min(1), 'as-of': asOf }).optional(),
    /**
     * What the stage has not settled, drawn on Results under its findings and marked stale the
     * way they are. A stage's own, because an open question belongs to the stage that raised it.
     */
    unknowns: z.strictObject({ items: z.array(text).min(1), 'as-of': asOf }).optional(),
    // Renamed when "take of record" became "kept take", and said by name, because a strict
    // object's own message would only call them unknown.
    record: z.never({ error: 'renamed: the kept take is `kept`' }).optional(),
    'no-record-because': z
      .never({ error: 'renamed: the reason none is kept is `none-kept-because`' })
      .optional(),
  })
  .refine((p) => p.kept === undefined || p['none-kept-because'] === undefined, {
    message: 'a stage has a kept take or a reason it has none, not both',
  })

/**
 * One line of `notes.jsonl`, as `stillroom note` writes it: when, after which run, and what.
 * `run` is the take's latest run when the note was added, `null` before it had run.
 */
export const noteLine = z.strictObject({
  at: z.string().refine((s) => !Number.isNaN(Date.parse(s)), {
    message: 'at is a time, as stillroom note writes it',
  }),
  run: z.number().int().positive().nullable(),
  text,
})

/** A count: a whole number, 0 or more. */
const whole = (v: number): boolean => Number.isInteger(v) && v >= 0

/**
 * A take's one number, and what kind of number it is, because the take card draws each kind
 * its own way: a yield as a count, a pass or labels as a share of a whole, a score on a 0 to 1
 * scale, a time in milliseconds against the kept take's as a ratio. The value is checked
 * against its kind here, so 31 of 13 or a score of 4 is refused by name rather than drawn.
 */
const measure = z
  .strictObject({
    label: text,
    kind: z.enum(MEASURE_KINDS),
    // Retired by kind, which says more than the form did: a percentage is a pass or labels
    // with its total, and a plain number is a score or a yield.
    type: z
      .never({
        error: 'retired: say what the number is with kind (yield, pass, labels, score, time)',
      })
      .optional(),
    value: z.number(),
    of: z.number().optional(),
  })
  .superRefine((m, ctx) => {
    const bad = (message: string): void => {
      ctx.addIssue({ code: 'custom', message })
    }
    if (m.kind === 'yield' || m.kind === 'score' || m.kind === 'time') {
      if (m.of !== undefined)
        bad(`of: only a pass or labels measure has a total, and this is a ${m.kind}`)
    } else if (m.of === undefined) bad(`of: a ${m.kind} measure names its total, as in 31 of 53`)
    else if (!whole(m.of) || !whole(m.value) || m.value > m.of)
      bad(`value: a ${m.kind} measure is a whole number from 0 to its total (${m.of})`)
    if (m.kind === 'yield' && !whole(m.value)) bad('value: a yield is a whole number, 0 or more')
    if (m.kind === 'score' && !(m.value >= 0 && m.value <= 1))
      bad('value: a score is from 0 to 1, higher better')
    // Zero would make every ratio against it infinite, and no work takes no time.
    if (m.kind === 'time' && !(m.value > 0)) bad('value: a time is milliseconds, more than 0')
  })

/** A key `take.yaml` no longer has, refused with where its words go now. */
const retired = (message: string) => z.never({ error: `retired: ${message}` }).optional()

export const takeFile = z.strictObject({
  label: retired('fold it into intent, the one sentence saying what this take tries'),
  /** The take `take` copied this one from, so a file's change is marked against it. */
  from: z
    .string()
    .refine((f) => isTakePath(f), { message: 'from names a take as <stage>/<take>' })
    .optional(),
  created: text.optional(),
  scope: z.enum(['full', 'trial']).optional(),
  'scope-note': text.optional(),
  reads: z.array(z.string()).optional(),
  intent: text.optional(),
  verdict: text.optional(),
  changed: retired(
    'fold it into intent, which says what this take tries compared with the take it came from',
  ),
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

/**
 * A take's gold set and the tables that join to one. `files` and `key` say this take files a
 * gold set; the exhibit they name holds the fixed columns `label`, `also`, `split` and `reason`, so
 * the agent declares two keys rather than every column. `joins` is keyed by exhibit, and each
 * names the gold take, never "the kept take": a join is fixed to the labels it was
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
            message:
              'gold names the take that files the gold set, as <stage>/<take>, never <stage>/kept',
          }),
          answer: text.optional(),
        }),
      )
      .optional(),
    /**
     * The labels that count as positive when a card scores against this gold set; `true`
     * always does. One list per gold set, so two cards cannot score it two ways.
     */
    positive: z.array(text).min(1).optional(),
  })
  .refine((g) => (g.files === undefined) === (g.key === undefined), {
    message: 'a take that files a gold set names both its exhibit (files) and its key column',
  })

/**
 * One range of lines of a file in the take, read from the file whenever the page is drawn and
 * never pasted, so a note cannot quote code the take no longer has. One `says` per range, and
 * one `pseudo`: the range's lines in the kit's pseudo notation, which Method draws beside them.
 * Pseudo lives on the range rather than once per file so that every group of it stands for
 * lines the hash watches, and none can point at nothing.
 */
const range = z.strictObject({
  lines: z.union([
    z.number().int().positive(),
    z.string().regex(/^\d+(-\d+)?$/, { message: 'lines is <from>-<to>, such as 13-14' }),
  ]),
  says: text.optional(),
  pseudo: text.optional(),
  /** What `check` printed for these lines; a string, because hex can read as a number. */
  hash: z
    .string({ message: 'hash is the text check printed, in quotes' })
    .regex(/^[0-9a-f]{8}$/, { message: 'hash is the eight characters check printed' })
    .optional(),
})
export type RangeEntry = z.infer<typeof range>

/**
 * `files.yaml`: what the agent says about each file of the take, keyed by its path in the
 * take. A note on any file; which scripts read an input; a sentence on each column of an
 * exhibit; and ranges of a file's lines with a line on each. One file rather than a key on
 * each pipeline step, because `pipeline.yaml`, a helper no step names and an input all want a
 * note too, and an input such as a JSON file has nowhere to put a comment.
 */
export const filesFile = z.record(
  z.string(),
  z.strictObject({
    note: text.optional(),
    'read-by': z.array(text).min(1).optional(),
    columns: z.record(z.string(), text).optional(),
    ranges: z.array(range).min(1).optional(),
  }),
)
export type FilesEntry = z.infer<typeof filesFile>[string]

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
  /** A script step whose table is a recorded call log; absent for any other step. */
  recorded: z.literal(true).optional(),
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

/** A take's address under `.experiments/`: `<experiment>/<stage>/<take>`. */
export interface TakeAddress {
  readonly experiment: string
  readonly stage: string
  readonly take: string
}

export function parseAddress(arg: string): TakeAddress | null {
  const parts = arg.replace(/\/+$/, '').split('/')
  if (parts.length !== 3 || !parts.every((p) => NAME.test(p))) return null
  const [experiment = '', stage = '', take = ''] = parts
  return { experiment, stage, take }
}
