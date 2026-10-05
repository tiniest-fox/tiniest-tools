import fs from 'node:fs'
import path from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { isObject } from '@tiniestfox/kit/json'
import type { Row } from '../exhibit/table.ts'
import { hashText } from './hash.ts'
import {
  canonical,
  filler,
  lookup,
  requestFor,
  sentForms,
  type CallRequest,
  type Filled,
} from './request.ts'
import { errorRow, isErrorRow, StepFailed, type StepContext } from './steps.ts'

/*
 * The call step: one request per row, sent `parallel` at a time, with no script. Its table is
 * its call log — one row per call, saying what was sent, what came back, whether the answer
 * came from the response cache, how long it took and how many times it was sent, and the
 * token counts where the request file says a response keeps them, beside the row's columns
 * the step keeps — so the step that parses the responses reads them like any other table, and the
 * trace keeps every call.
 *
 * The response cache is the experiment's, shared by its takes, so a trial's paid calls are
 * reused when the full take runs. It is keyed on what is actually sent: the method, the url,
 * the body as canonical JSON, and the headers. A failure is never cached, so a later run
 * sends it again.
 *
 * A secret reaches a request only through `{{env.X}}`, and nothing this step writes holds
 * one. The request it logs is filled with the placeholder kept as written, and everything
 * else it writes — a response, an error message, a cache entry, a log line — goes through
 * `mask`, because a server can echo a key back and a failed fetch can quote its url.
 */

/** How long one attempt may take before it counts as a network failure and is retried. */
const TIMEOUT = 5 * 60_000
/** The longest wait between attempts, whatever a `Retry-After` asks for. */
const MAX_WAIT = 60_000

/**
 * A pattern for one form of a secret. Percent-escapes match in either case, because a server
 * echoing a url may normalise `%2B` to `%2b`.
 */
function patternOf(form: string): RegExp {
  const source = form
    .split(/(%[0-9A-Fa-f]{2})/)
    .map((part, i) =>
      i % 2 === 1
        ? part.replace(/[A-Fa-f]/g, (c) => `[${c.toUpperCase()}${c.toLowerCase()}]`)
        : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    )
    .join('')
  return new RegExp(source, 'g')
}

/**
 * Masks every secret the request uses, in every form the request can carry it — as written
 * and URL-encoded — and each of those as it reads inside JSON, replaced by its placeholder.
 */
function masker(request: CallRequest, env: NodeJS.ProcessEnv): (text: string) => string {
  const pairs = request.env
    .flatMap((name) => {
      const value = env[name]
      if (value === undefined || value === '') return []
      const kept = `{{env.${name}}}`
      const forms = sentForms(value).flatMap((f) => [f, JSON.stringify(f).slice(1, -1)])
      return [...new Set(forms)].map((find) => ({ find, kept }))
    })
    // Longest first, so a secret that contains another is masked whole.
    .toSorted((a, b) => b.find.length - a.find.length)
    .map((p) => ({ pattern: patternOf(p.find), kept: p.kept }))
  return (text) => pairs.reduce((t, p) => t.replace(p.pattern, () => p.kept), text)
}

/** A value with every secret masked, read back through JSON so a nested one is reached too. */
const maskedValue = (mask: (text: string) => string, value: unknown): unknown =>
  value === undefined ? undefined : JSON.parse(mask(JSON.stringify(value)))

interface Cached {
  readonly stored: string
  readonly status: number
  readonly response: unknown
  /** The original call's time; `null` for an entry written before entries kept it. */
  readonly ms: number | null
}

/** The response cache: one file per request, named by the hash of what was sent. */
class Responses {
  readonly #dir: string
  readonly #lifetime: number | null

  constructor(dir: string, lifetime: number | null) {
    this.#dir = dir
    this.#lifetime = lifetime
  }

  static key(method: string, sent: Filled): string {
    return hashText(
      canonical([method, sent.url, sent.body ?? null, hashText(canonical(sent.headers))]),
    )
  }

  get(key: string): Cached | null {
    if (this.#lifetime === null) return null
    const file = path.join(this.#dir, `${key}.json`)
    if (!fs.existsSync(file)) return null
    let value: unknown
    try {
      value = JSON.parse(fs.readFileSync(file, 'utf8'))
    } catch {
      return null
    }
    if (!isObject(value)) return null
    const { stored, status, response, ms } = value
    if (typeof stored !== 'string' || typeof status !== 'number') return null
    if (Date.now() - Date.parse(stored) > this.#lifetime) return null
    // Optional, so an entry from before it was kept still answers.
    return { stored, status, response, ms: typeof ms === 'number' ? ms : null }
  }

  /** Written whole and renamed into place, so two lanes or two runs never read half a file. */
  put(key: string, entry: Cached & { readonly url: string; readonly body: unknown }): void {
    if (this.#lifetime === null) return
    fs.mkdirSync(this.#dir, { recursive: true })
    const file = path.join(this.#dir, `${key}.json`)
    const partial = path.join(this.#dir, `.${key}.${process.pid}.partial`)
    fs.writeFileSync(partial, `${JSON.stringify(entry)}\n`)
    fs.renameSync(partial, file)
  }
}

/**
 * What one send came to: an answer to log, or a failure, and whether it may succeed later. A
 * failure the server answered keeps its status and what it said, which the error row carries.
 */
type Sent =
  | { readonly status: number; readonly response: unknown }
  | {
      readonly failed: string
      readonly again: boolean
      readonly wait?: number
      readonly answer?: { readonly status: number; readonly response: unknown }
    }

const responseOf = (text: string): unknown => {
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

async function send(method: string, sent: Filled, signal: AbortSignal): Promise<Sent> {
  const headers = new Headers(sent.headers)
  if (sent.body !== undefined && !headers.has('content-type')) {
    headers.set('content-type', 'application/json')
  }
  try {
    const res = await fetch(sent.url, {
      method,
      headers,
      ...(sent.body === undefined ? {} : { body: JSON.stringify(sent.body) }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT)]),
    })
    const response = responseOf(await res.text())
    if (res.ok) return { status: res.status, response }
    const failed = `HTTP ${res.status}: ${JSON.stringify(response).slice(0, 500)}`
    const again = res.status === 429 || res.status >= 500
    const answer = { status: res.status, response }
    const after = Number(res.headers.get('retry-after') ?? Number.NaN)
    return Number.isFinite(after) && after >= 0
      ? { failed, again, wait: after * 1000, answer }
      : { failed, again, answer }
  } catch (err) {
    const cause = err instanceof Error && err.cause instanceof Error ? `: ${err.cause.message}` : ''
    return { failed: `${err instanceof Error ? err.message : String(err)}${cause}`, again: true }
  }
}

/** A token count at a path in a response; `null` when the response has no number there. */
const countAt = (response: unknown, at: string): number | null => {
  const value = lookup(response, at)
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/**
 * The token columns a request names, read from a response. Left off when the request names
 * none, so a call that has no tokens to count shows no columns for them.
 */
function tokensOf(request: CallRequest, response: unknown): Row {
  const { tokens } = request
  if (tokens === null) return {}
  return {
    ...(tokens.in === null ? {} : { tokens_in: countAt(response, tokens.in) }),
    ...(tokens.out === null ? {} : { tokens_out: countAt(response, tokens.out) }),
  }
}

/** Waits, or stops waiting when the run is stopped. */
const sleep = (ms: number, signal: AbortSignal): Promise<void> =>
  wait(ms, undefined, { signal }).catch(() => undefined)

export async function runCall(
  ctx: StepContext,
  step: {
    readonly request: CallRequest
    readonly parallel: number
    readonly keep: readonly string[]
    readonly repeat?: number
  },
  rows: readonly Row[],
): Promise<Row[]> {
  const { request, parallel } = step
  // Refused before anything is sent: an unset key would otherwise fail every row the same way.
  const unset = request.env.filter((name) => (ctx.env[name] ?? '') === '')
  if (unset.length > 0) {
    throw new StepFailed(`${unset.map((n) => `env.${n}`).join(', ')} is not set`)
  }
  const mask = masker(request, ctx.env)
  const cache = new Responses(ctx.responses, request.lifetime)
  // Error rows from earlier steps are never sent: they stay where they stood, once. Every other
  // row becomes its sends' lines, in order, whichever lane finished first.
  const sends = step.repeat ?? 1
  const out: Row[][] = rows.map((r) => (isErrorRow(r) ? [r] : []))
  const todo = rows.flatMap((r, i) =>
    isErrorRow(r) ? [] : Array.from({ length: sends }, (_, k) => ({ i, k })),
  )
  let next = 0

  /** `repeat` is the send's `_repeat` column, or nothing when the step does not repeat. */
  const one = async (row: Row, i: number, repeat: { _repeat?: number }): Promise<Row> => {
    const sending = requestFor(request, filler(row, ctx.env, true))
    const written = requestFor(request, filler(row, ctx.env, false))
    // A row that cannot be sent is never sent, so its attempts are 0.
    if (typeof sending === 'string') return { ...errorRow(row, i, sending), ...repeat, attempts: 0 }
    if (typeof written === 'string') return { ...errorRow(row, i, written), ...repeat, attempts: 0 }
    // A kept column the row lacks is written empty rather than left out, so every line of the
    // log has the same columns and a join on it sees the gap.
    const kept = Object.fromEntries(step.keep.map((col) => [col, row[col] ?? null]))
    const logged = {
      _from: i + 1,
      ...repeat,
      ...kept,
      url: written.url,
      body: written.body ?? null,
    }
    const began = performance.now()
    const ms = (): number => Math.round(performance.now() - began)
    const key = Responses.key(request.method, sending)
    const hit = step.repeat === undefined ? cache.get(key) : null
    if (hit !== null) {
      const answered = { status: hit.status, response: hit.response, cached: true, ms: hit.ms }
      return { ...logged, ...answered, attempts: 0, ...tokensOf(request, hit.response) }
    }
    for (let attempt = 0; ; attempt++) {
      // One call at a time per lane is the point: `parallel` is how many are in flight.
      // oxlint-disable-next-line eslint/no-await-in-loop
      const result = await send(request.method, sending, ctx.signal)
      if (ctx.stopped() !== null) return row
      if ('status' in result) {
        const response = maskedValue(mask, result.response)
        const took = ms()
        if (step.repeat === undefined) {
          cache.put(key, {
            stored: new Date().toISOString(),
            url: written.url,
            body: written.body ?? null,
            status: result.status,
            response,
            ms: took,
          })
        }
        const answered = { status: result.status, response, cached: false, ms: took }
        return { ...logged, ...answered, attempts: attempt + 1, ...tokensOf(request, response) }
      }
      const failed = mask(result.failed)
      if (!result.again || attempt >= request.retry) {
        if (result.answer === undefined)
          return { ...errorRow(row, i, failed), ...repeat, attempts: attempt + 1 }
        // A refusal is often the answer a check is after, so its status is a column a lens can
        // filter on, and its body sits in `response` rather than in `_error`, where the grid
        // would show the end of a page and never the status.
        const { status } = result.answer
        return {
          ...errorRow(row, i, `HTTP ${status}`),
          ...repeat,
          status,
          response: maskedValue(mask, result.answer.response),
          attempts: attempt + 1,
        }
      }
      const pause = Math.min(result.wait ?? 1000 * 2 ** attempt, MAX_WAIT)
      ctx.log(`row ${i + 1}: ${failed}; sending again in ${pause / 1000}s`)
      // oxlint-disable-next-line eslint/no-await-in-loop
      await sleep(pause, ctx.signal)
    }
  }

  const lane = async (): Promise<void> => {
    for (let t = todo[next++]; t !== undefined; t = todo[next++]) {
      const row = rows[t.i]
      const lines = out[t.i]
      if (ctx.stopped() !== null || row === undefined || lines === undefined) break
      const repeat = step.repeat === undefined ? {} : { _repeat: t.k + 1 }
      // oxlint-disable-next-line eslint/no-await-in-loop
      lines[t.k] = await one(row, t.i, repeat)
    }
  }
  await Promise.all(Array.from({ length: Math.min(parallel, todo.length) }, lane))
  const stopped = ctx.stopped()
  if (stopped !== null) throw new StepFailed(`stopped by ${stopped}`)
  // An error row is the input row as it was, which the agent's code wrote; mask it too.
  return out.flat().map((r) => {
    const value = maskedValue(mask, r)
    return isObject(value) ? value : r
  })
}
