import { spawn, type ChildProcess, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { StringDecoder } from 'node:string_decoder'
import { isObject } from '@tiniestfox/kit/json'
import type { Row } from '../exhibit/table.ts'

/*
 * The three kinds of step, each from rows in to rows out. A command runs through `sh -c` from
 * the repository root, so `bin/rails runner` and `$STILLROOM_TAKE/judge.py` work as written.
 * On every channel stdout carries data and stderr carries logs, and a line on stdout that is
 * not what the protocol expects fails the step with the line quoted: a stray `print` or a boot
 * warning read as a row would be a wrong answer nobody sees.
 */

export interface StepContext {
  readonly root: string
  readonly env: NodeJS.ProcessEnv
  /** One line of the step's stderr, for the run's log. */
  readonly log: (line: string) => void
  /** Every live child, so a signal reaches all of them. */
  readonly children: Set<ChildProcess>
  /** The signal the run was stopped by, once it is. */
  readonly stopped: () => string | null
  /** Aborted when the run is stopped, for the work that is not a child: a call in flight. */
  readonly signal: AbortSignal
  /** The experiment's response cache, which a call step reads and writes. */
  readonly responses: string
}

/** A step that could not finish. Its message says why, and goes into the run record. */
export class StepFailed extends Error {}

export const isErrorRow = (row: Row): boolean => '_error' in row

/** A failed row: the input row as it was, so it keeps its key columns, plus why and where from. */
export const errorRow = (row: Row, i: number, error: unknown): Row => ({
  ...row,
  _error: typeof error === 'string' ? error : JSON.stringify(error),
  _from: i + 1,
})

const cut = (line: string): string => (line.length > 200 ? `${line.slice(0, 200)}…` : line)

/** Splits a stream into lines as chunks arrive, a character never split across two. */
function lines(onLine: (line: string) => void): { push: (c: Buffer) => void; end: () => void } {
  const decoder = new StringDecoder('utf8')
  let rest = ''
  const take = (text: string): void => {
    const parts = (rest + text).split('\n')
    rest = parts.pop() ?? ''
    for (const p of parts) onLine(p.replace(/\r$/, ''))
  }
  return {
    push: (c) => take(decoder.write(c)),
    end: () => {
      take(decoder.end())
      if (rest !== '') onLine(rest)
      rest = ''
    },
  }
}

const ended = (code: number | null, signal: string | null): string =>
  signal === null ? `exited ${code ?? '?'}` : `ended by ${signal}`

function start(ctx: StepContext, command: string): ChildProcessWithoutNullStreams {
  const child = spawn('sh', ['-c', command], { cwd: ctx.root, env: ctx.env })
  ctx.children.add(child)
  // Writing to a child that has exited is EPIPE; its `close` is what reports the exit.
  child.stdin.on('error', () => undefined)
  child.on('error', (e) => ctx.log(`could not start: ${e.message}`))
  const err = lines(ctx.log)
  child.stderr.on('data', (c: Buffer) => err.push(c))
  child.on('close', () => {
    err.end()
    ctx.children.delete(child)
  })
  return child
}

/** A table step: one process, every input on stdin as JSON, its table as JSONL on stdout. */
export function runScript(
  ctx: StepContext,
  command: string,
  inputs: Record<string, { path: string; rows: Row[]; errors: Row[] }>,
): Promise<Row[]> {
  return new Promise((resolve, reject) => {
    const child = start(ctx, command)
    const rows: Row[] = []
    let bad: string | null = null
    const out = lines((line) => {
      if (line.trim() === '' || bad !== null) return
      const value = parsed(line)
      if (isObject(value)) rows.push(value)
      else bad = line
    })
    child.stdout.on('data', (c: Buffer) => out.push(c))
    child.on('close', (code, signal) => {
      out.end()
      if (code !== 0 || signal !== null) reject(new StepFailed(ended(code, signal)))
      else if (bad !== null)
        reject(new StepFailed(`printed a line that is not a JSON object: ${cut(bad)}`))
      else resolve(rows)
    })
    child.stdin.end(JSON.stringify({ inputs }))
  })
}

function parsed(line: string): unknown {
  try {
    return JSON.parse(line)
  } catch {
    return undefined
  }
}

/** A row's line, or how the worker ended without one and whether the row was ever written to it. */
type Answer = { readonly line: string } | { readonly exit: string; readonly sent: boolean }

/** One long-lived map worker, with one row in flight: the next is sent when its line comes back. */
class Worker {
  readonly #child: ChildProcessWithoutNullStreams
  #waiting: ((a: Answer) => void) | null = null
  #ended: string | null = null
  #closed: Promise<void>
  /** A line printed when no row was waiting for one. */
  stray: string | null = null
  /** How many rows it has answered: none means the row it is sent is the first it reads. */
  answered = 0

  constructor(ctx: StepContext, command: string) {
    this.#child = start(ctx, command)
    const out = lines((line) => {
      const waiting = this.#waiting
      if (waiting === null) this.stray ??= line
      else {
        this.#waiting = null
        this.answered++
        waiting({ line })
      }
    })
    this.#child.stdout.on('data', (c: Buffer) => out.push(c))
    this.#closed = new Promise((resolve) => {
      this.#child.on('close', (code, signal) => {
        out.end()
        this.#ended = ended(code, signal)
        const waiting = this.#waiting
        this.#waiting = null
        waiting?.({ exit: this.#ended, sent: true })
        resolve()
      })
    })
  }

  ask(row: Row): Promise<Answer> {
    if (this.#ended !== null) return Promise.resolve({ exit: this.#ended, sent: false })
    return new Promise((resolve) => {
      this.#waiting = resolve
      this.#child.stdin.write(`${JSON.stringify(row)}\n`)
    })
  }

  /** Ends its stdin, which tells a worker reading lines that there are no more. */
  close(): Promise<void> {
    this.#child.stdin.end()
    return this.#closed
  }

  kill(): void {
    if (this.#ended === null) this.#child.kill()
  }
}

/** What one answer line makes of its row, or why the step fails. */
function answerOf(line: string, row: Row, i: number): Row[] | string {
  const value = parsed(line)
  if (value === undefined) return `a worker answered with a line that is not JSON: ${cut(line)}`
  if (Array.isArray(value)) {
    const rows = value.filter(isObject)
    if (rows.length !== value.length) {
      return `a worker's array holds something that is not an object: ${cut(line)}`
    }
    // Fresh from `JSON.parse`, so tagging them in place changes nothing anyone else holds.
    for (const r of rows) r['_from'] = i + 1
    return rows
  }
  if (isObject(value) && '_error' in value) return [errorRow(row, i, value['_error'])]
  return `a worker answers each row with an array or {"_error": …}, not: ${cut(line)}`
}

/**
 * Fresh-worker crashes in a row in one lane, with no row answered between them, after which
 * the step fails: past that it is the command that is broken, not a row. Only a fresh worker's
 * crash counts. A used worker has already shown the command works, and its crash is settled
 * by resending the row to a fresh worker; counting both would let two bad rows in a row fail
 * the step.
 */
const CRASHES = 3

/**
 * A row step. Rows go out to `parallel` workers and come back in any order; each answer is
 * kept at its input row's position and the table is written in input order, so the output's
 * bytes, and the next step's fingerprint, do not depend on which worker was quicker. Error
 * rows from earlier steps are never sent: they pass through where they stood.
 */
export async function runMap(
  ctx: StepContext,
  command: string,
  parallel: number,
  rows: readonly Row[],
): Promise<Row[]> {
  const out: Row[][] = rows.map((r) => (isErrorRow(r) ? [r] : []))
  const todo = rows.flatMap((r, i) => (isErrorRow(r) ? [] : [i]))
  const workers = new Set<Worker>()
  let next = 0
  // Read through a function: another lane sets it while this one awaits, and narrowing would
  // otherwise keep the value it had before the await.
  const state: { failure: string | null } = { failure: null }
  const failure = (): string | null => state.failure
  const fail = (why: string): void => {
    state.failure ??= why
    for (const w of workers) w.kill()
  }
  const spawnWorker = (): Worker => {
    const w = new Worker(ctx, command)
    workers.add(w)
    return w
  }
  const lane = async (): Promise<void> => {
    let worker = spawnWorker()
    // Counted per lane: lanes crash at the same moment when their workers end together, and a
    // shared count would add those up into a broken command that is not one.
    let crashes = 0
    const replace = (): void => {
      workers.delete(worker)
      worker = spawnWorker()
    }
    /**
     * One row to its answer. A row is blamed only on a fresh worker, for which it was surely
     * the first line read. A worker that has answered rows before may have ended between its
     * last answer and this row, whatever its exit code, so the row goes to a new worker
     * instead, uncounted: blaming it would make an error row of a row nothing ever read. The
     * resend always goes to a fresh worker, so it recurses once at most.
     */
    const settle = async (row: Row, i: number): Promise<void> => {
      const fresh = worker.answered === 0
      // One row in flight per worker is the point: sending the next before this one's line
      // comes back fills both pipes and blocks the worker and stillroom on each other.
      const answer = await worker.ask(row)
      if (worker.stray !== null)
        fail(`a worker printed a line no row asked for: ${cut(worker.stray)}`)
      if (failure() !== null || ctx.stopped() !== null) return
      if ('line' in answer) {
        crashes = 0
        const result = answerOf(answer.line, row, i)
        if (typeof result === 'string') fail(result)
        else out[i] = result
        return
      }
      replace()
      if (!fresh) {
        await settle(row, i)
        return
      }
      out[i] = [errorRow(row, i, `the worker ${answer.exit} on this row`)]
      if (++crashes >= CRASHES) fail(`${CRASHES} workers in a row ${answer.exit} without answering`)
    }
    for (let i = todo[next++]; i !== undefined; i = todo[next++]) {
      const row = rows[i]
      if (failure() !== null || ctx.stopped() !== null || row === undefined) break
      // oxlint-disable-next-line eslint/no-await-in-loop
      await settle(row, i)
    }
    await worker.close()
    // A line after the last answer is as stray as one between answers.
    if (worker.stray !== null)
      fail(`a worker printed a line no row asked for: ${cut(worker.stray)}`)
    workers.delete(worker)
  }
  await Promise.all(Array.from({ length: Math.min(parallel, todo.length) }, lane))
  const stopped = ctx.stopped()
  if (stopped !== null) throw new StepFailed(`stopped by ${stopped}`)
  if (state.failure !== null) throw new StepFailed(state.failure)
  return out.flat()
}

/** A seeded generator (mulberry32): the same seed picks the same rows on every machine. */
function generator(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * The built-in sample step. The picked rows keep their input order, so a sample reads like
 * the table it came from, and the same seed over the same table always picks the same rows,
 * which is what lets every step after it be reused.
 */
export function sampleRows(
  rows: readonly Row[],
  limit: number,
  order: 'random' | 'first',
  seed: number,
): Row[] {
  if (order === 'first' || limit >= rows.length) return rows.slice(0, limit)
  const random = generator(seed)
  const picks = rows.map((_, i) => i)
  for (let i = 0; i < limit; i++) {
    const j = i + Math.floor(random() * (picks.length - i))
    const [a = 0, b = 0] = [picks[i], picks[j]]
    picks[i] = b
    picks[j] = a
  }
  return picks
    .slice(0, limit)
    .toSorted((a, b) => a - b)
    .flatMap((i) => {
      const row = rows[i]
      return row === undefined ? [] : [row]
    })
}
