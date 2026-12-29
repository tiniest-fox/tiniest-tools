import type { ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import type { Writable } from 'node:stream'
import { UsageError } from '@tiniestfox/kit/errors'
import { git } from '@tiniestfox/kit/git'
import { pathIn } from '../exhibit/files.ts'
import { recordsOf, type Row } from '../exhibit/table.ts'
import {
  FILES,
  RESPONSES,
  runFile,
  runKindOf,
  type RunFile,
  type StepRecord,
  type TakeAddress,
} from './format.ts'
import { codeHash, hashFile, hashText } from './hash.ts'
import { isAbsent, leftOutSays, readArchiveState } from './leftout.ts'
import type { Format, RunKind } from './model.ts'
import { runCall } from './call.ts'
import { cutOf, type Cut } from './cut.ts'
import { callLineProblem, exhibitOf, readPipeline, type Pipeline, type Step } from './pipeline.ts'
import { ensureIgnored, experimentsDir, foldersIn } from './place.ts'
import { isErrorRow, runMap, runScript, StepFailed, type StepContext } from './steps.ts'

/*
 * `run` runs a take's `pipeline.yaml` and keeps what it did in `runs/<n>/`: the commit, when
 * it started and finished, how it ended, what each input's
 * contents hashed to, and for every step whether it ran or was reused, which run made its
 * output, and how many rows and error rows that output holds.
 *
 * A step is reused when its fingerprint — all of the take's code, the step's own config, and
 * the contents of the tables it reads — matches the one that made the exhibit there now, so
 * a re-run costs only what changed. `cache: never` runs a step anyway, for one that reads
 * something its inputs do not say; when its output comes out the same, the steps after it
 * are still reused, because they fingerprint contents rather than whether a step ran.
 *
 * A run is of one kind, chosen each time: `full`, or a `trial` or `labelled` run that cuts the
 * pipeline's `rows` table as it is read or written. The cut keeps the table's name, so the
 * steps after it are the same in every kind and re-run only because their input changed. The
 * step whose table is cut has the cut in its fingerprint, since its own inputs do not change
 * with the kind; an input that is cut is written to `exhibits/` under its name, so the rows
 * the run kept are there to read. Only the latest run's tables are kept, whatever its kind: a
 * full run holds every labelled row, so nothing is lost by not keeping one set per kind.
 *
 * `exhibits/` always matches the pipeline: a run first deletes every exhibit no step writes,
 * and a failed step's exhibit and those after it are removed. A step's exhibit is written
 * whole and renamed into place, so a killed run leaves the previous one rather than half.
 *
 * Python buffers stdout when it is not a terminal, which would hold a map worker's answer
 * until it exits; `PYTHONUNBUFFERED` stops that. A killed stillroom forwards the signal to
 * every child and still records how the run ended.
 */

export interface RunOptions {
  readonly root: string
  readonly at: TakeAddress
  /** `full` when not asked for. */
  readonly kind?: RunKind
  /** Where each step's outcome is written as it finishes. */
  readonly stdout: Writable
  /** Where the steps' own stderr is passed through, each line prefixed by its step. */
  readonly stderr: Writable
}

export interface RunResult {
  readonly n: number
  readonly dir: string
  readonly record: RunFile
}

/** A table the steps can read: an input, or an earlier step's output. */
interface Table {
  readonly path: string
  readonly format: Format
  readonly hash: string
  rows?: Row[]
}

/** The exhibits folder, resolved once and held inside the take: a wrong path here deletes someone's files. */
function exhibitsOf(takeDir: string): string {
  const dir = path.resolve(takeDir, FILES.exhibits)
  if (path.dirname(dir) !== path.resolve(takeDir)) throw new Error(`refusing to touch ${dir}`)
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

function remove(exhibits: string, name: string): void {
  const full = path.resolve(exhibits, name)
  if (path.dirname(full) !== exhibits) throw new Error(`refusing to remove ${full}`)
  fs.rmSync(full, { recursive: true, force: true })
}

/** Deletes everything in `exhibits/` that no step or cut writes, half-written files included. */
function prune(exhibits: string, pipeline: Pipeline, cut: Cut | null): void {
  const kept = new Set(
    [...pipeline.steps.map((s) => s.writes), cut?.table ?? []].flat().map(exhibitOf),
  )
  for (const name of fs.readdirSync(exhibits)) if (!kept.has(name)) remove(exhibits, name)
}

/**
 * Deletes every exhibit from the cut on that a run of another kind may have made, before any
 * step runs: a run that is stopped or killed partway leaves the exhibits of the steps it never
 * reached, and a full run must not sit on a trial's rows. Kept only when its record says a run
 * of this kind made it and the file is what that run wrote; anything else, such as a file a
 * killed run renamed into place before it could record it, is of no known kind. Those steps
 * would run again anyway: the cut is in their fingerprint, or in their inputs' contents.
 * Tables before the cut hold the same rows in every kind, so they are kept and reused.
 */
function clearOtherKinds(exhibits: string, pipeline: Pipeline, kind: RunKind, prior: Prior): void {
  const after = new Set(pipeline.rows === null ? [] : [pipeline.rows])
  for (const step of pipeline.steps) {
    if (pipeline.rows === null || step.reads.some((t) => after.has(t))) after.add(step.writes)
  }
  for (const table of after) {
    const file = path.join(exhibits, exhibitOf(table))
    if (!fs.existsSync(file)) continue
    const before = prior.steps.get(table)
    const made = before?.made ?? null
    const same =
      made !== null && prior.kinds.get(made) === kind && hashFile(file) === before?.output
    if (!same) remove(exhibits, exhibitOf(table))
  }
}

function nextRun(takeDir: string): number {
  const ns = foldersIn(path.join(takeDir, FILES.runs))
    .filter((n) => /^\d+$/.test(n))
    .map(Number)
  return Math.max(0, ...ns) + 1
}

/**
 * For each table, the newest record of a run that made or reused it, which is what reuse
 * compares with, and the kind of every run, which says what rows its tables hold.
 */
interface Prior {
  readonly steps: ReadonlyMap<string, StepRecord>
  readonly kinds: ReadonlyMap<number, RunKind>
}

function priorOf(takeDir: string): Prior {
  const runs = path.join(takeDir, FILES.runs)
  const prior = new Map<string, StepRecord>()
  const kinds = new Map<number, RunKind>()
  const ns = foldersIn(runs)
    .filter((n) => /^\d+$/.test(n))
    .map(Number)
    .toSorted((a, b) => b - a)
  for (const n of ns) {
    const file = path.join(runs, String(n), FILES.run)
    if (!fs.existsSync(file)) continue
    const record = runFile.safeParse(parsedJson(fs.readFileSync(file, 'utf8')))
    if (record.success) kinds.set(n, runKindOf(record.data))
    const steps = record.success ? (record.data.steps ?? []) : []
    for (const s of steps) {
      if ((s.outcome === 'ran' || s.outcome === 'reused') && !prior.has(s.writes)) {
        prior.set(s.writes, s)
      }
    }
  }
  return { steps: prior, kinds }
}

function parsedJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

/** Every input's file, refused before anything runs when one is not there. */
function inputTables(
  root: string,
  at: TakeAddress,
  takeDir: string,
  pipeline: Pipeline,
): Map<string, Table> {
  const tables = new Map<string, Table>()
  for (const input of pipeline.inputs) {
    const { source } = input
    if (source.kind === 'take' && source.take === `${at.stage}/${at.take}`) {
      throw new UsageError(
        `inputs.${input.name}: ${input.written} is this take's own exhibit; a step reads it by its name`,
      )
    }
    const full =
      source.kind === 'local'
        ? pathIn(path.join(takeDir, FILES.inputs), source.file)
        : pathIn(
            path.join(experimentsDir(root), at.experiment),
            `${source.take}/${FILES.exhibits}/${source.exhibit}`,
          )
    if (full === null || !fs.existsSync(full)) {
      const written =
        source.kind === 'local'
          ? `${at.stage}/${at.take}/${FILES.inputs}/${source.file}`
          : `${source.take}/${FILES.exhibits}/${source.exhibit}`
      const home = path.join(experimentsDir(root), at.experiment)
      const gone = readArchiveState(home).leftOut.find((one) => one.path === written)
      if (gone !== undefined && isAbsent(home, gone))
        throw new UsageError(`inputs.${input.name}: ${leftOutSays(input.written)}`)
      throw new UsageError(
        source.kind === 'local'
          ? `inputs.${input.name}: no ${input.written} in this take`
          : `inputs.${input.name}: ${source.take} has no exhibit ${source.exhibit}; has it been run?`,
      )
    }
    tables.set(input.name, {
      path: full,
      format: input.format,
      hash: hashFile(full),
    })
  }
  return tables
}

function rowsOf(name: string, table: Table): Row[] {
  if (table.rows !== undefined) return table.rows
  const { rows, bad } = recordsOf(table.path, table.format)
  if (bad !== null) throw new StepFailed(`${name}: line ${bad} is not a JSON object`)
  table.rows = rows
  return rows
}

/** What a step makes of its tables. A table step's error rows are kept from it and appended. */
async function execute(
  step: Step,
  ctx: StepContext,
  tables: ReadonlyMap<string, Table>,
): Promise<Row[]> {
  const read = (name: string): Row[] => {
    const table = tables.get(name)
    if (table === undefined) throw new StepFailed(`no table ${name}`)
    return rowsOf(name, table)
  }
  if (step.kind === 'map') return runMap(ctx, step.command, step.parallel, read(step.reads[0]))
  if (step.kind === 'call') return runCall(ctx, step, read(step.reads[0]))
  const inputs = Object.fromEntries(
    step.reads.map((name) => {
      const rows = read(name)
      return [
        name,
        {
          path: tables.get(name)?.path ?? '',
          rows: rows.filter((r) => !isErrorRow(r)),
          errors: rows.filter(isErrorRow),
        },
      ]
    }),
  )
  const errors = Object.values(inputs).flatMap((i) => i.errors)
  const rows = await runScript(ctx, step.command, inputs)
  if (step.recorded === true) {
    for (const [i, row] of rows.entries()) {
      const problem = callLineProblem(row)
      if (problem !== null) throw new StepFailed(`a recorded call log's line ${i + 1} ${problem}`)
    }
  }
  return [...rows, ...errors]
}

function outcomeLine(s: StepRecord): string {
  const of = s.of === undefined ? '' : ` of ${s.of}`
  const counts =
    s.rows === null ? '' : ` · ${s.rows}${of} rows${s.errors === 0 ? '' : `, ${s.errors} errors`}`
  if (s.outcome === 'reused') return `reused from run ${s.made ?? '?'}${counts}`
  if (s.outcome === 'failed') return `failed: ${s.error ?? '?'}`
  return `${s.outcome}${counts}`
}

interface Runner {
  readonly takeDir: string
  readonly exhibits: string
  readonly n: number
  readonly ctx: (step: Step) => StepContext
  readonly said: (line: string) => void
  readonly saved: (steps: StepRecord[]) => void
  readonly prior: Prior
}

/** The steps in order, after the cut of an input: each reused or run, and none after one that fails. */
async function runSteps(
  r: Runner,
  pipeline: Pipeline,
  tables: Map<string, Table>,
  cut: Cut | null,
  stopped: () => string | null,
): Promise<boolean> {
  const past: Past = { code: codeHash(r.takeDir), prior: r.prior.steps }
  const width = Math.max(...pipeline.steps.map((s) => s.writes.length), cut?.table.length ?? 0)
  const records: StepRecord[] = []
  let failed = false
  const input = cut !== null && pipeline.inputs.some((i) => i.name === cut.table) ? cut : null
  if (input !== null) {
    const record = cutInput(r, input, tables)
    failed = record.outcome === 'failed'
    records.push(record)
    r.saved(records)
    const said =
      record.outcome === 'ran'
        ? outcomeLine(record).replace(/^ran/, input.kind)
        : outcomeLine(record)
    r.said(`${input.table.padEnd(width)}  ${said}`)
  }
  for (const step of pipeline.steps) {
    let record = notRun(step)
    if (!failed && stopped() === null) {
      // In order, one at a time: each step reads the tables the steps before it wrote.
      // oxlint-disable-next-line eslint/no-await-in-loop
      record = await oneStep(r, step, past, tables, cut?.table === step.writes ? cut : null)
    }
    if (record.outcome === 'failed' && stopped() === null) {
      failed = true
      remove(r.exhibits, exhibitOf(step.writes))
    }
    if (record.outcome === 'not run' && failed) remove(r.exhibits, exhibitOf(step.writes))
    records.push(record)
    r.saved(records)
    r.said(`${step.writes.padEnd(width)}  ${outcomeLine(record)}`)
  }
  return !failed
}

const notRun = (step: Step): StepRecord => ({
  writes: step.writes,
  kind: step.kind,
  outcome: 'not run',
  fingerprint: null,
  inputs: {},
  made: null,
  output: null,
  rows: null,
  errors: null,
})

/** Writes a table as its exhibit, whole and then renamed into place, and returns its hash. */
function writeExhibit(r: Runner, name: string, rows: readonly Row[]): string {
  const text = rows.map((row) => `${JSON.stringify(row)}\n`).join('')
  const partial = path.join(r.exhibits, `.${exhibitOf(name)}.partial`)
  fs.writeFileSync(partial, text)
  fs.renameSync(partial, path.join(r.exhibits, exhibitOf(name)))
  return hashText(text)
}

/**
 * An input cut before any step reads it, kept under its own name. Never reused: it costs one
 * read, and the steps after it are reused on its contents anyway.
 */
function cutInput(r: Runner, cut: Cut, tables: Map<string, Table>): StepRecord {
  const table = tables.get(cut.table)
  const base = {
    writes: cut.table,
    kind: 'cut',
    fingerprint: null,
    inputs: { [cut.table]: table?.hash ?? '' },
  }
  try {
    if (table === undefined) throw new StepFailed(`no table ${cut.table}`)
    const all = rowsOf(cut.table, table)
    const rows = cut.apply(all)
    const output = writeExhibit(r, cut.table, rows)
    const file = path.join(r.exhibits, exhibitOf(cut.table))
    tables.set(cut.table, { path: file, format: 'jsonl', hash: output, rows })
    const errors = rows.filter(isErrorRow).length
    return {
      ...base,
      outcome: 'ran',
      made: r.n,
      output,
      rows: rows.length - errors,
      errors,
      of: all.length,
    }
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err)
    return {
      ...base,
      outcome: 'failed',
      made: null,
      output: null,
      rows: null,
      errors: null,
      error,
    }
  }
}

/** What every step of one run is compared with: the take's code, and the latest record of each table. */
interface Past {
  readonly code: string
  readonly prior: ReadonlyMap<string, StepRecord>
}

async function oneStep(
  r: Runner,
  step: Step,
  { code, prior }: Past,
  tables: Map<string, Table>,
  cut: Cut | null,
): Promise<StepRecord> {
  const inputs = Object.fromEntries(step.reads.map((name) => [name, tables.get(name)?.hash ?? '']))
  // Without a cut the fingerprint is what it was before run kinds, so a full run reuses the
  // steps a run from before them made.
  const fingerprint = hashText(
    JSON.stringify(
      cut === null ? { code, step, inputs } : { code, step, inputs, cut: cut.fingerprint },
    ),
  )
  const file = path.join(r.exhibits, exhibitOf(step.writes))
  const recorded: { recorded?: true } =
    step.kind === 'script' && step.recorded === true ? { recorded: true } : {}
  const base = { writes: step.writes, kind: step.kind, ...recorded, fingerprint, inputs }
  const before = prior.get(step.writes)
  if (
    !step.never &&
    before?.fingerprint === fingerprint &&
    before.output !== null &&
    fs.existsSync(file) &&
    hashFile(file) === before.output
  ) {
    tables.set(step.writes, {
      path: file,
      format: 'jsonl',
      hash: before.output,
    })
    return {
      ...base,
      outcome: 'reused',
      made: before.made,
      output: before.output,
      rows: before.rows,
      errors: before.errors,
      ...(before.of === undefined ? {} : { of: before.of }),
    }
  }
  try {
    const all = await execute(step, r.ctx(step), tables)
    const rows = cut === null ? all : cut.apply(all)
    const of = cut === null ? undefined : all.length
    const output = writeExhibit(r, step.writes, rows)
    tables.set(step.writes, {
      path: file,
      format: 'jsonl',
      hash: output,
      rows,
    })
    const errors = rows.filter(isErrorRow).length
    return {
      ...base,
      outcome: 'ran',
      made: r.n,
      output,
      rows: rows.length - errors,
      errors,
      ...(of === undefined ? {} : { of }),
    }
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err)
    return {
      ...base,
      outcome: 'failed',
      made: null,
      output: null,
      rows: null,
      errors: null,
      error,
    }
  }
}

/**
 * A log line with the repository root taken out, for `stderr.log`: a stack trace names every
 * file absolutely, and a committed experiment would carry the user's name and the checkout's
 * path in every log. Paths become relative to the root, the directory steps run in. The
 * terminal gets the line as it was, because there the absolute path is the one to open.
 */
function relativeTo(root: string): (text: string) => string {
  const roots = [...new Set([fs.realpathSync(root), path.resolve(root)])]
  const escaped = roots.map((r) => r.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  // The root alone is `.`, and the root and a separator are nothing; a longer name that only
  // starts with the root's, such as a sibling checkout, is left as it is.
  const pattern = new RegExp(`(?:file://)?(?:${escaped.join('|')})(?:/|(?![\\w.-]))`, 'g')
  return (text) => text.replace(pattern, (m) => (m.endsWith('/') ? '' : '.'))
}

function pipelineOf(takeDir: string, address: string): Pipeline {
  const read = readPipeline(takeDir)
  if (read === null) {
    throw new UsageError(
      `${address} has no ${FILES.pipeline}: a take is run from its pipeline, which the skill describes`,
    )
  }
  if (read.pipeline === null) {
    throw new UsageError(`${address}/${FILES.pipeline}: ${read.problems.join('; ')}`)
  }
  return read.pipeline
}

/** The run's record as it starts: what was asked for, and what each input held. */
function firstRecord(
  root: string,
  address: string,
  kind: RunKind,
  pipeline: Pipeline,
  tables: ReadonlyMap<string, Table>,
): RunFile {
  return {
    command: `stillroom run ${address}${kind === 'full' ? '' : ` --${kind}`}`,
    kind,
    // No dirty flag: the tree is dirty while an experiment is worked on, and what changed in
    // the take's own code is in every step's fingerprint already.
    commit: git(root, ['rev-parse', 'HEAD']),
    started: new Date().toISOString(),
    finished: null,
    exit: null,
    signal: null,
    inputs: Object.fromEntries(
      pipeline.inputs.map((i) => [
        i.name,
        { path: i.written, hash: tables.get(i.name)?.hash ?? '' },
      ]),
    ),
    steps: [],
  }
}

export async function runTake(options: RunOptions): Promise<RunResult> {
  const { root, at } = options
  const kind = options.kind ?? 'full'
  const address = `${at.experiment}/${at.stage}/${at.take}`
  const takeDir = path.join(experimentsDir(root), at.experiment, at.stage, at.take)
  if (!fs.existsSync(path.join(takeDir, FILES.take))) {
    throw new UsageError(`no take ${address} — \`stillroom take\` makes one`)
  }
  const pipeline = pipelineOf(takeDir, address)
  const tables = inputTables(root, at, takeDir, pipeline)
  const cut = cutOf(kind, pipeline, takeDir, path.join(experimentsDir(root), at.experiment))
  // An experiment written by hand, never through `take`, would otherwise have no ignore file
  // and show up in the host repository's status with every run's files.
  ensureIgnored(root)
  const exhibits = exhibitsOf(takeDir)
  prune(exhibits, pipeline, cut)
  const prior = priorOf(takeDir)
  clearOtherKinds(exhibits, pipeline, kind, prior)
  const n = nextRun(takeDir)
  const dir = path.join(takeDir, FILES.runs, String(n))
  fs.mkdirSync(dir, { recursive: true })
  const local = relativeTo(root)
  let record = firstRecord(root, address, kind, pipeline, tables)
  const write = (): void =>
    fs.writeFileSync(path.join(dir, FILES.run), `${JSON.stringify(record, null, 2)}\n`)
  write()
  const out = fs.createWriteStream(path.join(dir, FILES.stdout))
  const err = fs.createWriteStream(path.join(dir, FILES.stderr))
  const children = new Set<ChildProcess>()
  // An object rather than a `let`: a signal sets it from a handler, which narrowing cannot see.
  const state: { stopped: string | null } = { stopped: null }
  const stopped = (): string | null => state.stopped
  const abort = new AbortController()
  const forward = (signal: NodeJS.Signals): void => {
    state.stopped ??= signal
    abort.abort()
    for (const child of children) if (child.exitCode === null) child.kill(signal)
  }
  process.on('SIGINT', forward)
  process.on('SIGTERM', forward)
  const env = {
    ...process.env,
    STILLROOM_TAKE: takeDir,
    PYTHONUNBUFFERED: '1',
  }
  const runner: Runner = {
    takeDir,
    prior,
    exhibits,
    n,
    ctx: (step) => ({
      root,
      env,
      children,
      stopped,
      signal: abort.signal,
      responses: path.join(experimentsDir(root), at.experiment, RESPONSES),
      log: (line) => {
        const text = `${step.writes}: ${line}\n`
        err.write(local(text))
        options.stderr.write(text)
      },
    }),
    said: (line) => {
      out.write(`${line}\n`)
      options.stdout.write(`${line}\n`)
    },
    saved: (steps) => {
      record = { ...record, steps: [...steps] }
      write()
    },
  }
  try {
    const ok = await runSteps(runner, pipeline, tables, cut, stopped)
    const signal = stopped()
    record = {
      ...record,
      finished: new Date().toISOString(),
      exit: signal === null ? (ok ? 0 : 1) : null,
      signal,
    }
    write()
  } finally {
    process.off('SIGINT', forward)
    process.off('SIGTERM', forward)
    await Promise.all([
      new Promise<void>((resolve) => out.end(resolve)),
      new Promise<void>((resolve) => err.end(resolve)),
    ])
  }
  return { n, dir, record }
}
