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
  type RunFile,
  type StepRecord,
  type TakeAddress,
} from './format.ts'
import { codeHash, hashFile, hashText } from './hash.ts'
import type { Format } from './model.ts'
import { runCall } from './call.ts'
import { exhibitOf, readPipeline, type Pipeline, type Step } from './pipeline.ts'
import { ensureIgnored, experimentsDir, foldersIn } from './place.ts'
import { isErrorRow, runMap, runScript, sampleRows, StepFailed, type StepContext } from './steps.ts'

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

/** Deletes everything in `exhibits/` that no step writes, half-written files included. */
function prune(exhibits: string, pipeline: Pipeline): void {
  const kept = new Set(pipeline.steps.map((s) => exhibitOf(s.writes)))
  for (const name of fs.readdirSync(exhibits)) if (!kept.has(name)) remove(exhibits, name)
}

function nextRun(takeDir: string): number {
  const ns = foldersIn(path.join(takeDir, FILES.runs))
    .filter((n) => /^\d+$/.test(n))
    .map(Number)
  return Math.max(0, ...ns) + 1
}

/** For each table, the newest record of a run that made or reused it: what reuse compares with. */
function priorSteps(takeDir: string): Map<string, StepRecord> {
  const runs = path.join(takeDir, FILES.runs)
  const prior = new Map<string, StepRecord>()
  const ns = foldersIn(runs)
    .filter((n) => /^\d+$/.test(n))
    .map(Number)
    .toSorted((a, b) => b - a)
  for (const n of ns) {
    const file = path.join(runs, String(n), FILES.run)
    if (!fs.existsSync(file)) continue
    const record = runFile.safeParse(parsedJson(fs.readFileSync(file, 'utf8')))
    const steps = record.success ? (record.data.steps ?? []) : []
    for (const s of steps) {
      if ((s.outcome === 'ran' || s.outcome === 'reused') && !prior.has(s.writes)) {
        prior.set(s.writes, s)
      }
    }
  }
  return prior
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
    if (source.kind === 'take' && source.take === `${at.phase}/${at.take}`) {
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
      throw new UsageError(
        source.kind === 'local'
          ? `inputs.${input.name}: no ${input.written} in this take`
          : `inputs.${input.name}: ${source.take} has no exhibit ${source.exhibit}; has it been run?`,
      )
    }
    tables.set(input.name, { path: full, format: input.format, hash: hashFile(full) })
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
): Promise<{ rows: Row[]; of?: number }> {
  const read = (name: string): Row[] => {
    const table = tables.get(name)
    if (table === undefined) throw new StepFailed(`no table ${name}`)
    return rowsOf(name, table)
  }
  if (step.kind === 'sample') {
    const rows = read(step.reads[0])
    return { rows: sampleRows(rows, step.limit, step.order, step.seed), of: rows.length }
  }
  if (step.kind === 'map') {
    return { rows: await runMap(ctx, step.command, step.parallel, read(step.reads[0])) }
  }
  if (step.kind === 'call') {
    return { rows: await runCall(ctx, step, read(step.reads[0])) }
  }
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
  return { rows: [...(await runScript(ctx, step.command, inputs)), ...errors] }
}

function outcomeLine(s: StepRecord): string {
  const counts =
    s.rows === null ? '' : ` · ${s.rows} rows${s.errors === 0 ? '' : `, ${s.errors} errors`}`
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
}

/** The steps in order: each reused or run, and none after one that fails. */
async function runSteps(
  r: Runner,
  pipeline: Pipeline,
  tables: Map<string, Table>,
  stopped: () => string | null,
): Promise<boolean> {
  const code = codeHash(r.takeDir)
  const prior = priorSteps(r.takeDir)
  const width = Math.max(...pipeline.steps.map((s) => s.writes.length))
  const records: StepRecord[] = []
  let failed = false
  for (const step of pipeline.steps) {
    let record = notRun(step)
    if (!failed && stopped() === null) {
      // In order, one at a time: each step reads the tables the steps before it wrote.
      // oxlint-disable-next-line eslint/no-await-in-loop
      record = await oneStep(r, step, code, prior, tables)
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

async function oneStep(
  r: Runner,
  step: Step,
  code: string,
  prior: ReadonlyMap<string, StepRecord>,
  tables: Map<string, Table>,
): Promise<StepRecord> {
  const inputs = Object.fromEntries(step.reads.map((name) => [name, tables.get(name)?.hash ?? '']))
  const fingerprint = hashText(JSON.stringify({ code, step, inputs }))
  const file = path.join(r.exhibits, exhibitOf(step.writes))
  const base = { writes: step.writes, kind: step.kind, fingerprint, inputs }
  const before = prior.get(step.writes)
  const never = step.kind !== 'sample' && step.never
  if (
    !never &&
    before?.fingerprint === fingerprint &&
    before.output !== null &&
    fs.existsSync(file) &&
    hashFile(file) === before.output
  ) {
    tables.set(step.writes, { path: file, format: 'jsonl', hash: before.output })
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
    const { rows, of } = await execute(step, r.ctx(step), tables)
    const text = rows.map((row) => `${JSON.stringify(row)}\n`).join('')
    const partial = path.join(r.exhibits, `.${exhibitOf(step.writes)}.partial`)
    fs.writeFileSync(partial, text)
    fs.renameSync(partial, file)
    const output = hashText(text)
    tables.set(step.writes, { path: file, format: 'jsonl', hash: output, rows })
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
    return { ...base, outcome: 'failed', made: null, output: null, rows: null, errors: null, error }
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

export async function runTake(options: RunOptions): Promise<RunResult> {
  const { root, at } = options
  const address = `${at.experiment}/${at.phase}/${at.take}`
  const takeDir = path.join(experimentsDir(root), at.experiment, at.phase, at.take)
  if (!fs.existsSync(path.join(takeDir, FILES.take))) {
    throw new UsageError(`no take ${address} — \`stillroom take\` makes one`)
  }
  const pipeline = pipelineOf(takeDir, address)
  const tables = inputTables(root, at, takeDir, pipeline)
  // An experiment written by hand, never through `take`, would otherwise have no ignore file
  // and show up in the host repository's status with every run's files.
  ensureIgnored(root)
  const exhibits = exhibitsOf(takeDir)
  prune(exhibits, pipeline)
  const n = nextRun(takeDir)
  const dir = path.join(takeDir, FILES.runs, String(n))
  fs.mkdirSync(dir, { recursive: true })
  const commit = git(root, ['rev-parse', 'HEAD'])
  const local = relativeTo(root)
  let record: RunFile = {
    command: `stillroom run ${address}`,
    // No dirty flag: the tree is dirty while an experiment is worked on, and what changed in
    // the take's own code is in every step's fingerprint already.
    commit,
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
  const env = { ...process.env, STILLROOM_TAKE: takeDir, PYTHONUNBUFFERED: '1' }
  const runner: Runner = {
    takeDir,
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
    const ok = await runSteps(runner, pipeline, tables, stopped)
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
