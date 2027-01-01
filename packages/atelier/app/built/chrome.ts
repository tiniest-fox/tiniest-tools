// # The manifest, in a built chrome
//
// What `virtual:atelier-manifest` is in a built gallery's chrome: the state the server
// wrote into the page, read once as the chrome starts. The chrome never imports a design,
// so its loaders are empty; a frame is what draws one, and `frame.ts` is its manifest.
//
// A change to what is listed reloads the page rather than reaching a module read once —
// see `app/lib/built.ts`.

import type {
  CatalogueEntry,
  ManifestStudy,
  captured as Captured,
  remote as Remote,
} from 'virtual:atelier-manifest'
import { BUILT_GLOBAL, isBuiltState } from './state'

const state: unknown = Reflect.get(window, BUILT_GLOBAL)
if (!isBuiltState(state)) throw new Error('a built chrome was served without its state')

export const studies: ManifestStudy[] = state.studies
export const catalogue: CatalogueEntry[] = state.catalogue
/** Never: the gallery's stream sends a page its catalogue, and reloads it — see `startBuilt`. */
export const surveying = false
export const remote: typeof Remote = state.remote
export const captured: typeof Captured = null

/** Nothing: the chrome never imports a design or a component. */
export const loaders: Record<string, () => Promise<Record<string, unknown>>> = {}
export const entryLoaders: Record<string, () => Promise<Record<string, unknown>>> = {}
export const previewLoaders: Record<string, () => Promise<Record<string, unknown>>> = {}
export const fixtureLoaders: Record<string, () => Promise<Record<string, unknown>>> = {}
export const wrapperLoader: (() => Promise<Record<string, unknown>>) | null = null
