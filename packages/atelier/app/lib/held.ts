import { useSyncExternalStore } from 'react'
import { answerFrom, runExport, type ExportAnswer, type ExportChoice } from './exporting'
import { isObject } from '@tiniestfox/kit/json'
import { PREFIX } from './state'

/**
 * The most recent export, kept until it is dismissed — on every screen, and
 * across a reload.
 *
 * Outside the cell that started it, because the cell is keyed by what the
 * screen would export and remounts when that changes. A password shown once
 * and a failure's whole message are the two things the control exists to keep,
 * so they cannot live in a component that a second Escape unmounts. This is the
 * one copy: the cell reads it, the running export writes it, and localStorage
 * carries it over a reload. Settled in
 * `.atelier/2026-09/export-control/2026-09-11-final` — the result leads
 * wherever the person goes, and `dismiss` is the only thing that clears it.
 *
 * `waiting` is kept too, so a reload mid-export does not show a choosing form
 * over a build that is still running. But the request that would finish it is
 * not kept, and a waiting result cannot be dismissed — so one read back from
 * storage is turned into a failure that says what happened, rather than an
 * "Exporting…" nothing can end.
 */

/** What the result was for, named so it reads on a screen that is about something else. */
export type HeldTarget = { ref: string; title: string; sub: string }

export type Held =
  | { at: 'waiting'; target: HeldTarget }
  | { at: 'done'; target: HeldTarget; answer: ExportAnswer }
  | { at: 'failed'; target: HeldTarget; error: string }

const KEY = `${PREFIX}export`

const STRANDED =
  'The page was reloaded while this export was running, so its result never arrived here. If it finished, the file is in .atelier/.exports/ — export again to see it here.'

function targetFrom(raw: unknown): HeldTarget | null {
  if (!isObject(raw)) return null
  const { ref, title, sub } = raw
  if (typeof ref !== 'string' || typeof title !== 'string' || typeof sub !== 'string') return null
  return { ref, title, sub }
}

function read(): Held | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw === null) return null
    const stored: unknown = JSON.parse(raw)
    if (!isObject(stored)) return null
    const target = targetFrom(stored['target'])
    if (target === null) return null
    if (stored['at'] === 'waiting') return { at: 'failed', target, error: STRANDED }
    if (stored['at'] === 'done' && isObject(stored['answer'])) {
      return { at: 'done', target, answer: answerFrom(stored['answer']) }
    }
    if (stored['at'] === 'failed' && typeof stored['error'] === 'string') {
      return { at: 'failed', target, error: stored['error'] }
    }
    return null
  } catch {
    /* private browsing, or a shape written by an older build — nothing held */
    return null
  }
}

let current: Held | null = read()
const listeners = new Set<() => void>()

function write(next: Held | null): void {
  current = next
  try {
    if (next === null) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    /* private browsing, quota — held for this page, not across a reload */
  }
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The held result, re-rendering whoever asks when it changes. */
export function useHeld(): Held | null {
  return useSyncExternalStore(subscribe, () => current)
}

/**
 * Starts an export and holds its result. `andThen` runs on success whether or
 * not the cell that started it is still mounted — the download has to fire for
 * a person who stepped to the grid while the build ran.
 */
export function startExport(
  target: HeldTarget,
  choice: ExportChoice,
  andThen: (answer: ExportAnswer) => void,
): void {
  write({ at: 'waiting', target })
  runExport(target.ref, choice).then(
    (answer) => {
      write({ at: 'done', target, answer })
      andThen(answer)
    },
    (err: unknown) =>
      write({ at: 'failed', target, error: err instanceof Error ? err.message : String(err) }),
  )
}

export function clearHeld(): void {
  write(null)
}
