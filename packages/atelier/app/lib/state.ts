import type { Values } from './controls'

const PREFIX = 'atelier:v1:'

export function loadValues(variantId: string): Values | null {
  try {
    const raw = localStorage.getItem(PREFIX + variantId)
    return raw ? (JSON.parse(raw) as Values) : null
  } catch {
    return null
  }
}

export function storeValues(variantId: string, values: Values): void {
  try {
    localStorage.setItem(PREFIX + variantId, JSON.stringify(values))
  } catch {
    /* private browsing, quota — tweaking still works, it just won't survive a reload */
  }
}

export function clearValues(variantId: string): void {
  try {
    localStorage.removeItem(PREFIX + variantId)
  } catch {
    /* ignore */
  }
}

/**
 * View preferences — theme, viewport and zoom. These belong to the person, not
 * to a variant, so they live under one key and survive reloads. Losing them on
 * every hot reload is the single most annoying thing this tool can do.
 */
export type Prefs = { theme: 'light' | 'dark'; viewport: number; zoom: number }

const PREFS_KEY = PREFIX + 'prefs'

export function loadPrefs(fallback: Prefs): Prefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY)
    if (!raw) return fallback
    const stored = JSON.parse(raw) as Partial<Prefs>
    return {
      theme: stored.theme === 'dark' ? 'dark' : 'light',
      viewport: typeof stored.viewport === 'number' ? stored.viewport : fallback.viewport,
      zoom: typeof stored.zoom === 'number' ? stored.zoom : fallback.zoom,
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
