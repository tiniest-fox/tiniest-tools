import type { Controls, Values } from './controls'

/**
 * The chrome ↔ frame protocol, in one place.
 *
 * Each variant renders in its own iframe, so everything the panel knows about a
 * design and everything a design reports back crosses `postMessage`. The DOM
 * types `MessageEvent.data` as `any` — it cannot know what a page will post at a
 * window — and three handlers each used to read `.type` and `.variantId` off it
 * with a slightly different guard. This is the guard, written once: anything
 * that is not one of these six shapes never reaches a handler at all.
 */
export type AtelierMessage =
  /** frame → chrome: mounted, and asking for the values it should render. */
  | { type: 'atelier:ready'; variantId: string }
  /** chrome → frame: render these. */
  | { type: 'atelier:values'; variantId: string; values: Values }
  /** chrome → frame: light or dark. */
  | { type: 'atelier:theme'; theme: 'light' | 'dark' }
  /** frame → chrome: the manifest it loaded, once the module resolved. */
  | { type: 'atelier:controls'; variantId: string; controls: Controls }
  /** frame → chrome: the variant threw. `fatal` means nothing is on screen. */
  | { type: 'atelier:error'; variantId: string; message: string; fatal: boolean }
  /** frame → chrome: what the variant's own manifest check found. */
  | { type: 'atelier:lint'; variantId: string; issues: string[] }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * A message, or null for anything else on the wire — a browser extension, a dev
 * tool, another page. Null is the common case and not an error.
 *
 * `values` and `controls` are checked as far as being objects and no further:
 * both were built by this same bundle a moment ago, and `reconcile` drops
 * whatever no longer matches the manifest downstream of here anyway.
 */
export function parseMessage(data: unknown): AtelierMessage | null {
  if (!isRecord(data)) return null

  const type = data['type']
  const variantId = typeof data['variantId'] === 'string' ? data['variantId'] : null

  if (type === 'atelier:theme') {
    const theme = data['theme']
    return theme === 'dark' || theme === 'light' ? { type, theme } : null
  }

  if (variantId === null) return null

  switch (type) {
    case 'atelier:ready':
      return { type, variantId }

    case 'atelier:values': {
      const values = data['values']
      return isRecord(values) ? { type, variantId, values: values as Values } : null
    }

    case 'atelier:controls': {
      const controls = data['controls']
      return isRecord(controls) ? { type, variantId, controls: controls as Controls } : null
    }

    case 'atelier:error':
      return {
        type,
        variantId,
        message: typeof data['message'] === 'string' ? data['message'] : 'unknown error',
        fatal: data['fatal'] === true,
      }

    case 'atelier:lint': {
      const issues = data['issues']
      return {
        type,
        variantId,
        issues: Array.isArray(issues) ? issues.filter((i) => typeof i === 'string') : [],
      }
    }

    default:
      return null
  }
}
