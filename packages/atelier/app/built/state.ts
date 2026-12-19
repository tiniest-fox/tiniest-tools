// # A built gallery's state, in the browser
//
// What the server sends every page of a built gallery, whole, each time a round's build
// starts, finishes or fails. Declared first as `BuiltState` in `src/built/gallery.ts`; the
// two sides cannot import each other, so a field changed there changes here.

import type { CatalogueEntry, ManifestStudy } from 'virtual:atelier-manifest'
import { isObject } from '@tiniestfox/kit/json'
import { CATALOGUE } from '../lib/frameUrl'

/** A build that failed: the file and line its error names, its first line, and the rest. */
export type BuildFailure = {
  file: string | null
  line: number | null
  message: string
  log: string
  at: number
}

/** One round's builds, or the catalogue's. */
export type UnitState = {
  good: { entry: string; css: string | null; at: number } | null
  failure: BuildFailure | null
  started: number | null
  queued: boolean
}

/** The whole of what a page is sent: the round list, and each round's builds. */
export type BuiltState = {
  frame: string
  manifest: string
  studies: ManifestStudy[]
  catalogue: CatalogueEntry[]
  remote: { origin: string; stylesheets: string[] } | { failed: string } | null
  units: Record<string, UnitState>
  designs: Record<string, { unit: string; chunk: string | null }>
  queue: string[]
}

/** The catalogue's unit, which a `cat:` frame is drawn from. */
export const CATALOGUE_UNIT = 'catalogue'

/** Where the server sends the state, and where a frame without its chrome asks for it. */
export const EVENTS = '/__atelier/built/events'
export const STATE = '/__atelier/built/state'

/** The channel the chrome passes each new state down to its frames on. */
export const FRAMES = 'atelier:built'

/**
 * Where on the chrome's window the state is kept: written into the page by the server,
 * and replaced by each new state, which a frame reads off its parent.
 */
export const BUILT_GLOBAL = '__atelierBuilt'

/**
 * Whether something off the wire is the state, as far as anything here reads it.
 *
 * The fields every reader indexes are checked; the lists inside them are the server's own
 * output, read as it wrote them.
 */
export function isBuiltState(value: unknown): value is BuiltState {
  return (
    isObject(value) &&
    typeof value['frame'] === 'string' &&
    typeof value['manifest'] === 'string' &&
    Array.isArray(value['studies']) &&
    Array.isArray(value['catalogue']) &&
    isObject(value['units']) &&
    isObject(value['designs']) &&
    Array.isArray(value['queue'])
  )
}

/** The unit a design or catalogue frame is drawn from. */
export function unitOf(state: BuiltState, id: string): string | null {
  if (id.startsWith(CATALOGUE)) return CATALOGUE_UNIT
  return state.designs[id]?.unit ?? null
}

/**
 * What a frame drawing `id` was built from: its own chunk, or for a catalogue entry the
 * catalogue's entry, since any change to the catalogue may change any entry's picture.
 */
export function chunkOf(state: BuiltState, id: string): string | null {
  if (id.startsWith(CATALOGUE)) return state.units[CATALOGUE_UNIT]?.good?.entry ?? null
  return state.designs[id]?.chunk ?? null
}
