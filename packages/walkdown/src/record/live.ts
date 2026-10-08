import { isObject } from '@tiniestfox/kit/json'
import type { Diagnostic } from '@tiniestfox/kit/report'
import { type Embedded, readEmbedded } from './embed.ts'

/*
 * What `walkdown serve` tells an open page after each rebuild of the record: the whole new
 * state in one message, so the page never draws a payload from one rebuild beside the
 * diagnostics of another. Good carries the page to draw and any warnings; failing carries
 * only the diagnostics, and the page keeps drawing the last good payload it has.
 */

/**
 * Where a served page listens for the server's events, beside the page at `/`. A page an
 * index serves under its path reads them beside itself, so the page resolves this relative.
 */
export const LIVE_EVENTS = '/events'

/** The outcome of one rebuild, before the server stamps it. */
export type Rebuilt =
  | { readonly ok: true; readonly embedded: Embedded; readonly diagnostics: readonly Diagnostic[] }
  | { readonly ok: false; readonly diagnostics: readonly Diagnostic[] }

/**
 * A rebuild as the page receives it. `at` is milliseconds since the epoch: when a good
 * rebuild ran, or for a failing one when the record first stopped passing, so a run of
 * failing saves keeps the time it started failing.
 */
export type Live = Rebuilt & { readonly at: number }

const LEVELS: ReadonlySet<unknown> = new Set(['error', 'warning', 'note'])

const isDiagnostic = (v: unknown): v is Diagnostic =>
  isObject(v) &&
  LEVELS.has(v['level']) &&
  (v['where'] === null || typeof v['where'] === 'string') &&
  typeof v['message'] === 'string'

/** One event's state, or null when it is not one this page reads. */
export function readLive(raw: unknown): Live | null {
  if (!isObject(raw)) return null
  const { ok, at, diagnostics, embedded } = raw
  if (typeof at !== 'number' || !Array.isArray(diagnostics) || !diagnostics.every(isDiagnostic))
    return null
  if (ok === false) return { ok, at, diagnostics }
  if (ok !== true) return null
  const read = readEmbedded(embedded)
  return read === null ? null : { ok, at, diagnostics, embedded: read }
}
