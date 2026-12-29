import type { Values } from './controls'
import { exported } from './exported'
import { isObject } from '@tiniestfox/kit/json'

/**
 * The namespace every key this gallery stores sits under, shared so that
 * bumping the version moves all of them at once — including the held export in
 * `held.ts`, which is the one that lives outside this file.
 */
export const PREFIX = 'atelier:v1:'

/**
 * This reader's own state, or — in an exported file — what was saved.
 *
 * The fallback is the whole reason an export shows the design that was chosen
 * rather than the design's defaults. `localStorage` is per-machine, so a file
 * opened by someone who has never run atelier finds nothing there; `exported`
 * carries `saved/<design>.json` baked in at build time. Local state still wins
 * when there is any, so a reader tweaking a `--tweakable` export sees their own
 * changes survive a reload.
 */
export function loadValues(designId: string): Values | null {
  try {
    const raw = localStorage.getItem(PREFIX + designId)
    if (raw !== null) return JSON.parse(raw) as Values
  } catch {
    /* private browsing, or a value written by an older shape — fall through */
  }
  return exported?.values[designId] ?? null
}

export function storeValues(designId: string, values: Values): void {
  try {
    localStorage.setItem(PREFIX + designId, JSON.stringify(values))
  } catch {
    /* private browsing, quota — tweaking still works, it just won't survive a reload */
  }
}

const PASS_KEY = PREFIX + 'pass'
/** The pins on references, kept apart: a design's pin holds an element, and these a point. */
export const REFERENCE_PASS = PREFIX + 'reference-pass'

/**
 * The review pass, so that editing a design does not throw away what you typed.
 *
 * **This reverses a decision, and the evidence is why.**
 * `notes/2026-08/pointing-at-a-design.md` argued a pass must not be persisted: an
 * unwritten pin that outlives the looking becomes a second record competing with
 * `notes.md`, which is the one thing that survives a context clear. That reasoning
 * still holds for a pass outliving a *session*. It turned out to be answering the
 * wrong question.
 *
 * What actually destroys a pass is not a stray reload — it is **editing the design
 * you are pinning**, which is the single most likely thing to happen next. A change
 * to any design invalidates the manifest, the manifest is imported by `main.tsx`,
 * `main.tsx` cannot Fast Refresh, so Vite re-executes it and React remounts the
 * whole gallery. Measured in a browser: two committed pins, one source edit, zero
 * marks left and no warning of any kind. The `beforeunload` guard beside this does
 * not fire, because nothing unloaded.
 *
 * So this is a **draft, not a record** — the distinction the original argument
 * needed and did not draw. `sessionStorage` rather than `localStorage` scopes it to
 * the tab and the sitting; writing the pass clears it. Nothing here outlives the
 * looking, which is all the original rule ever asked for.
 *
 * The comment on `storePrefs` below already made this argument about a different
 * kind of state: losing it on every hot reload is the single most annoying thing
 * this tool can do.
 */
export function loadPass<T>(key: string = PASS_KEY): T[] {
  try {
    const raw = sessionStorage.getItem(key)
    if (raw === null) return []
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as T[]) : []
  } catch {
    /* private browsing, or a shape written by an older build — start empty */
    return []
  }
}

export function storePass(pass: readonly unknown[], key: string = PASS_KEY): void {
  try {
    if (pass.length === 0) sessionStorage.removeItem(key)
    else sessionStorage.setItem(key, JSON.stringify(pass))
  } catch {
    /* quota, or private browsing — pinning still works, it just will not survive */
  }
}

/**
 * View preferences — viewport, zoom and the tweaks card. These belong to the
 * person, not to a design, so they live under one key and survive reloads.
 * Losing them on every hot reload is the single most annoying thing this tool
 * can do.
 *
 * Nothing here says anything about a design. Whatever a design *is* — including
 * whether it is dark — is a knob it declared, which travels in the address and
 * in `saved/`, not in this.
 */
export type Prefs = {
  viewport: number
  zoom: number
  /**
   * Which edge the tweaks card is on, whether the canvas is allowed under it,
   * and whether you closed it. Not a position: the card snaps to one of two
   * edges rather than being dragged, so there is nothing else to remember.
   */
  tweaks: Card
  /**
   * The same for the notes beside an opened reference. Its own, because it starts attached: a
   * page's capture is as wide as the stage, and a card over it would cover what is being read.
   */
  beside: Card
}

/** Where a panel is and whether it is shut. */
export type Card = { side: 'left' | 'right'; mode: 'attached' | 'detached'; hidden: boolean }

/** A panel's place out of storage, field by field, with `fallback` for a field that is not there. */
const cardFrom = (raw: unknown, fallback: Card): Card => {
  const held = isObject(raw) ? raw : {}
  const { side, mode, hidden } = held
  return {
    side: side === 'left' || side === 'right' ? side : fallback.side,
    mode: mode === 'attached' || mode === 'detached' ? mode : fallback.mode,
    hidden: typeof hidden === 'boolean' ? hidden : fallback.hidden,
  }
}

const PREFS_KEY = PREFIX + 'prefs'

const finite = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback

export function loadPrefs(fallback: Prefs): Prefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY)
    if (!raw) return fallback
    // Read field by field rather than cast: this is localStorage, which the user
    // can edit, and half of these end up as CSS lengths.
    const stored: unknown = JSON.parse(raw)
    if (!isObject(stored)) return fallback
    return {
      viewport: finite(stored['viewport'], fallback.viewport),
      zoom: finite(stored['zoom'], fallback.zoom),
      tweaks: cardFrom(stored['tweaks'], fallback.tweaks),
      beside: cardFrom(stored['beside'], fallback.beside),
    }
  } catch {
    return fallback
  }
}

export function storePrefs(prefs: Prefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs))
  } catch {
    /* private browsing, quota — the session still works, it just won't be remembered */
  }
}

/** URL-safe base64 so a tuned state can be pasted to someone else (or to a screenshot). */
export function encodeValues(values: Values): string {
  const json = JSON.stringify(values)
  const bytes = new TextEncoder().encode(json)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function decodeValues(encoded: string): Values | null {
  try {
    const padded = encoded.replace(/-/g, '+').replace(/_/g, '/')
    const binary = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4))
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
    return JSON.parse(new TextDecoder().decode(bytes)) as Values
  } catch {
    return null
  }
}
