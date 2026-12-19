// # The manifest, in a built frame
//
// What `virtual:atelier-manifest` is in a built gallery's frame. Every frame on the page
// loads the same document, built once, so what it draws cannot be built into it: it reads
// the gallery's state off its chrome, imports the build of each round it was asked for, and
// hands the frame that round's loaders as the dev server's manifest would.
//
// It also keeps the frame current. The chrome passes each new state down, and a frame
// whose design's chunk has a new name reloads; one whose design did not change keeps
// running, and only takes its round's new stylesheet.

import type {
  CatalogueEntry,
  ManifestStudy,
  captured as Captured,
  remote as Remote,
} from 'virtual:atelier-manifest'
import { isObject } from '@tiniestfox/kit/json'
import { CATALOGUE } from '../lib/frameUrl'
import {
  CATALOGUE_UNIT,
  chunkOf,
  FRAMES,
  BUILT_GLOBAL,
  isBuiltState,
  STATE,
  unitOf,
  type BuiltState,
} from './state'

/** What the frame calls to import one design or component. */
type Loader = () => Promise<Record<string, unknown>>

/**
 * The state, from the chrome above when there is one, from the server when not.
 *
 * Off the chrome first because it is already there, and newer than any request could be
 * by the time this runs: the chrome writes each state onto its window before telling
 * frames about it.
 */
async function boot(): Promise<BuiltState> {
  try {
    const above: unknown =
      window.parent === window ? undefined : Reflect.get(window.parent, BUILT_GLOBAL)
    if (isBuiltState(above)) return above
  } catch {
    // A parent on another origin: ask the server instead.
  }
  const answer: unknown = await fetch(STATE).then((res) => res.json())
  if (!isBuiltState(answer)) throw new Error('the built gallery answered with no state')
  return answer
}

/** The ids this document draws or reads, from its address as `frame.tsx` reads it. */
function asked(): string[] {
  const params = new URLSearchParams(
    location.search === '' ? location.hash.slice(1) : location.search,
  )
  const declare = params.get('declare')
  if (declare !== null) return declare.split(',').filter((id) => id !== '')
  const cat = params.get('cat')
  if (cat !== null) return [CATALOGUE + cat]
  const id = params.get('d')
  return id === null ? [] : [id]
}

/**
 * A round's stylesheet, ahead of the wireframe skin, once it has loaded.
 *
 * Waited for, as a stylesheet the dev server serves is: a design measured before its
 * styles land reports a size it does not have.
 */
function stylesheet(href: string): Promise<HTMLLinkElement> {
  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = href
  const before = document.querySelector('[data-atelier-wire]')
  document.head.insertBefore(link, before)
  return new Promise((resolve) => {
    link.addEventListener('load', () => resolve(link), { once: true })
    link.addEventListener('error', () => resolve(link), { once: true })
  })
}

/** A design's module as the frame takes it: a module is always an object. */
function moduleOf(mod: unknown): Record<string, unknown> {
  return isObject(mod) ? mod : {}
}

/** A map of loaders off a built module, or nothing when it holds none under that name. */
function loadersIn(mod: unknown, name: string): Record<string, Loader> {
  const found = isObject(mod) ? mod[name] : undefined
  if (!isObject(found)) return {}
  const loaders: Record<string, Loader> = {}
  for (const [key, load] of Object.entries(found)) {
    if (typeof load === 'function') loaders[key] = load as Loader
  }
  return loaders
}

const state = await boot()
const ids = asked()
const units = [...new Set(ids.map((id) => unitOf(state, id)))].filter(
  (unit): unit is string => unit !== null,
)

/**
 * Each unit this frame needs, its stylesheet on the page, and the catalogue's build
 * imported.
 *
 * A round's build is not imported: each design's chunk is named in the state, so the frame
 * imports the chunk it draws and nothing else. The round's entry would only have said the
 * same names, at the cost of a round trip per round a page shows.
 */
const built = await Promise.all(
  units.map(async (unit) => {
    const good = state.units[unit]?.good ?? null
    if (good === null) return { unit, mod: null, sheet: null }
    const [mod, sheet] = await Promise.all([
      unit === CATALOGUE_UNIT ? (import(/* @vite-ignore */ good.entry) as Promise<unknown>) : null,
      good.css === null ? null : stylesheet(good.css),
    ])
    return { unit, mod, sheet }
  }),
)

export const studies: ManifestStudy[] = state.studies
export const catalogue: CatalogueEntry[] = state.catalogue
export const remote: typeof Remote = state.remote
export const captured: typeof Captured = null

export const loaders: Record<string, Loader> = {}
for (const id of ids) {
  const chunk = state.designs[id]?.chunk ?? null
  if (chunk !== null) loaders[id] = async () => moduleOf(await import(/* @vite-ignore */ chunk))
}

const catalogued = built.find((one) => one.unit === CATALOGUE_UNIT)?.mod ?? null
export const entryLoaders = loadersIn(catalogued, 'entryLoaders')
export const previewLoaders = loadersIn(catalogued, 'previewLoaders')
export const fixtureLoaders = loadersIn(catalogued, 'fixtureLoaders')
const wrapper: unknown = isObject(catalogued) ? catalogued['wrapperLoader'] : null
export const wrapperLoader: Loader | null =
  typeof wrapper === 'function' ? (wrapper as Loader) : null

// ## Keeping current

/** What each id was drawn from, to tell a new build of it from one that left it alone. */
const drawn = new Map(ids.map((id) => [id, chunkOf(state, id)]))
/** Each unit's stylesheet on the page, swapped in place when only the stylesheet moved. */
const sheets = new Map(built.flatMap((one) => (one.sheet === null ? [] : [[one.unit, one.sheet]])))
/** The stylesheet each unit should have, which runs ahead of `sheets` while one loads. */
const wanted = new Map([...sheets].map(([unit, sheet]) => [unit, sheet.href]))

/**
 * A new state from the chrome: reload when anything drawn here has a new build, else
 * take any unit's new stylesheet without a reload.
 *
 * Reloaded rather than re-imported, because a design's module cannot be unloaded: its
 * effects, its styles and its registrations stay in the realm. The knob values come back
 * from the chrome, as they do on any reload.
 */
function follow(next: BuiltState): void {
  if (ids.some((id) => chunkOf(next, id) !== drawn.get(id))) {
    location.reload()
    return
  }
  for (const unit of wanted.keys()) {
    const css = next.units[unit]?.good?.css ?? null
    if (css === null) continue
    const href = new URL(css, location.href).href
    if (wanted.get(unit) === href) continue
    wanted.set(unit, href)
    // The old one goes once the new one has loaded, so nothing is drawn unstyled between.
    void stylesheet(href).then((fresh) => {
      sheets.get(unit)?.remove()
      sheets.set(unit, fresh)
    })
  }
}

new BroadcastChannel(FRAMES).addEventListener('message', (event: MessageEvent<unknown>) => {
  if (isBuiltState(event.data)) follow(event.data)
})
