// # A built gallery, in the chrome
//
// The chrome's side of `atelier dev --built`: one event stream from the server, carrying
// the gallery's state whole each time a round's build starts, finishes or fails. Each one
// is kept for the chrome's own screens and passed down to the frames, which decide for
// themselves whether what they draw was rebuilt — see `app/built/frame.ts`.
//
// Inert on the dev server and in an export, where the server writes no state into the page.

import { useSyncExternalStore } from 'react'
import { heardPictures, picturesIn } from './pictures'
import {
  BUILT_GLOBAL,
  EVENTS,
  FRAMES,
  isBuiltState,
  unitOf,
  type BuiltState,
  type UnitState,
} from '../built/state'

const booted: unknown = Reflect.get(window, BUILT_GLOBAL)
let state: BuiltState | null = isBuiltState(booted) ? booted : null
const listeners = new Set<() => void>()

/**
 * Listen for the gallery's state, when this chrome is a built gallery's.
 *
 * A state that lists other studies than this page was drawn from reloads the page: the
 * list is read once, as the chrome starts, the way the dev server's manifest is, and the
 * reload costs one uncached request, since everything else the page loads is kept.
 */
export function startBuilt(): void {
  if (state === null) return
  const listed = state.manifest
  const frames = new BroadcastChannel(FRAMES)
  new EventSource(EVENTS).addEventListener('message', (event: MessageEvent<string>) => {
    const next: unknown = JSON.parse(event.data)
    if (!isBuiltState(next)) return
    if (next.manifest !== listed) {
      location.reload()
      return
    }
    state = next
    // On the window first: a frame told to reload reads its state from here.
    Reflect.set(window, BUILT_GLOBAL, next)
    // A channel's message has no origin to name: it only reaches this origin's pages.
    // oxlint-disable-next-line unicorn/require-post-message-target-origin
    frames.postMessage(next)
    for (const listener of listeners) listener()
    heardPictures(picturesIn(next.studies))
  })
}

/** A component's way of hearing that the state moved. */
const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The gallery's state as it stands, or null when this is not a built gallery. */
export function useBuilt(): BuiltState | null {
  return useSyncExternalStore(subscribe, () => state)
}

/**
 * Ask for these units to be built before the rest, because they are on screen.
 *
 * One waiting goes to the front and one at rest joins it there; one already built or building
 * is left alone.
 */
export function look(units: readonly string[]): void {
  if (state === null || units.length === 0) return
  void fetch('/__atelier/built/look', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ units }),
  }).catch(() => undefined)
}

// ## What a round reads as
//
// The states the chrome draws a round in, and nothing for one that is current.

/**
 * How a round reads while it is not simply current. `resting` is one nobody has opened, so it
 * is not built nor about to be, and nothing says it is building.
 */
export type BuildState = 'resting' | 'pending' | 'rebuilding' | 'staleFailed' | 'firstFailed'

/** One round's state, with what the chrome says about it. */
export type RoundBuild = {
  state: BuildState
  unit: UnitState
  /** Where it stands in the queue: 0 is building now or next. */
  ahead: number
  /** How many units wait behind it. */
  behind: number
}

/**
 * How a unit reads, or null when it is current.
 *
 * A failure outranks a build running after it: until a build finishes, what is on screen
 * is still the old picture, and the failure is still the reason.
 */
export function roundBuild(built: BuiltState, key: string): RoundBuild | null {
  const unit = built.units[key]
  if (unit === undefined) return null
  const busy = unit.started !== null || unit.queued
  const at = built.queue.indexOf(key)
  const where = {
    unit,
    ahead: at < 0 ? 0 : at,
    behind: at < 0 ? built.queue.length : built.queue.length - at - 1,
  }
  if (unit.failure !== null)
    return { state: unit.good === null ? 'firstFailed' : 'staleFailed', ...where }
  if (unit.good === null) return { state: busy ? 'pending' : 'resting', ...where }
  if (busy) return { state: 'rebuilding', ...where }
  return null
}

/** The state of the round a design or catalogue entry is drawn from. */
export function useDesignBuild(id: string): RoundBuild | null {
  const built = useBuilt()
  if (built === null) return null
  const unit = unitOf(built, id)
  return unit === null ? null : roundBuild(built, unit)
}

/** Whether a state means there is no good build to draw. */
export function unbuilt(which: BuildState): boolean {
  return which === 'resting' || which === 'pending' || which === 'firstFailed'
}

/** A moment as the chrome prints it: the hour and minute, in the reader's own clock. */
export function clock(at: number): string {
  return new Date(at).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
}

/**
 * The failure, written for an agent to act on: which round, what is still shown, the file
 * and line, and the whole log.
 */
export function forAgent(round: string, unit: UnitState): string {
  const failure = unit.failure
  if (failure === null) return ''
  const where =
    failure.file === null
      ? ''
      : `${failure.file}${failure.line === null ? '' : `:${failure.line}`}\n`
  const shown =
    unit.good === null
      ? 'It has never built, so the gallery shows none of its designs.'
      : `The gallery still shows its last good build, from ${clock(unit.good.at)}.`
  return `Round ${round} failed to build in the atelier gallery at ${clock(failure.at)}. ${shown}\n\n${where}${failure.message}\n\n${failure.log}\n`
}
