import type { Values } from './controls'
import { exported } from './exported'
import { isRecord } from './json'

const PREFIX = 'atelier:v1:'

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
  tweaks: { side: 'left' | 'right'; mode: 'attached' | 'detached'; hidden: boolean }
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
    if (!isRecord(stored)) return fallback
    const tweaks = isRecord(stored['tweaks']) ? stored['tweaks'] : {}
    return {
      viewport: finite(stored['viewport'], fallback.viewport),
      zoom: finite(stored['zoom'], fallback.zoom),
      tweaks: {
        side: tweaks['side'] === 'left' ? 'left' : 'right',
        mode: tweaks['mode'] === 'attached' ? 'attached' : 'detached',
        hidden: tweaks['hidden'] === true,
      },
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
