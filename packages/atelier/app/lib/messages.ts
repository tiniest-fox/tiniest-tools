import type { Controls, Primitive, Values } from './controls'

/**
 * The chrome ↔ frame protocol, in one place.
 *
 * Each design renders in its own iframe, so everything the panel knows about a
 * design and everything a design reports back crosses `postMessage`. The DOM
 * types `MessageEvent.data` as `any` — it cannot know what a page will post at a
 * window — and three handlers each used to read `.type` and `.designId` off it
 * with a slightly different guard. This is the guard, written once: anything
 * that is not one of these shapes never reaches a handler at all.
 */
export type AtelierMessage =
  /** frame → chrome: mounted, and asking for the values it should render. */
  | { type: 'atelier:ready'; designId: string }
  /** chrome → frame: render these. */
  | { type: 'atelier:values'; designId: string; values: Values }
  /**
   * frame → chrome: the design wrote to one of its own knobs — `useTweak`.
   *
   * The one message that travels *up* carrying state, and it is a single knob
   * rather than the whole object on purpose. A frame posting all its values back
   * would be posting a copy that is a beat old whenever the panel moved at the
   * same moment, and the newer half would lose. One path and one value is the
   * edit itself, so the two sides cannot fight over the rest.
   */
  | { type: 'atelier:set'; designId: string; path: string; value: Primitive }
  /** frame → chrome: the manifest it loaded, once the module resolved. */
  | { type: 'atelier:controls'; designId: string; controls: Controls }
  /**
   * frame → chrome: the design threw. `fatal` means nothing is on screen.
   *
   * `stack` is carried because the message alone rarely says what went wrong. A component
   * that needs a provider fails as *"Cannot read properties of null (reading 'isServer')"*,
   * which names neither the package nor the cause — the stack does, and the catalogue's
   * broken screen reads it to say which dependency the failure came out of.
   */
  | { type: 'atelier:error'; designId: string; message: string; fatal: boolean; stack?: string }
  /** frame → chrome: what the design's own manifest check found. */
  | { type: 'atelier:lint'; designId: string; issues: string[] }
  /**
   * frame → chrome: how tall the design turned out.
   *
   * Height only. A widget's *width* is declared in `meta.frame` and handed down,
   * so there is nothing to report and no round trip to settle — measuring it
   * would mean laying out at some guessed width first, which is the two-pass
   * problem the declaration exists to avoid. Pages ignore this entirely: their
   * height is the viewport's.
   */
  | { type: 'atelier:size'; designId: string; height: number; width: number }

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
  const designId = typeof data['designId'] === 'string' ? data['designId'] : null

  // Every message names a design. There is no chrome-wide state left to
  // broadcast — the gallery tells a frame what to render and nothing about how.
  if (designId === null) return null

  switch (type) {
    case 'atelier:ready':
      return { type, designId }

    case 'atelier:values': {
      const values = data['values']
      return isRecord(values) ? { type, designId, values: values as Values } : null
    }

    case 'atelier:set': {
      const path = data['path']
      const value = data['value']
      const scalar =
        typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
      return typeof path === 'string' && path !== '' && scalar
        ? { type, designId, path, value }
        : null
    }

    case 'atelier:controls': {
      const controls = data['controls']
      return isRecord(controls) ? { type, designId, controls: controls as Controls } : null
    }

    case 'atelier:error':
      return {
        type,
        designId,
        message: typeof data['message'] === 'string' ? data['message'] : 'unknown error',
        fatal: data['fatal'] === true,
        ...(typeof data['stack'] === 'string' ? { stack: data['stack'] } : {}),
      }

    case 'atelier:lint': {
      const issues = data['issues']
      return {
        type,
        designId,
        issues: Array.isArray(issues) ? issues.filter((i) => typeof i === 'string') : [],
      }
    }

    case 'atelier:size': {
      const height = data['height']
      const width = data['width']
      // A height that is not a finite number would size an iframe to `NaNpx` and
      // collapse it, which looks like the design failing to render. The width
      // falls back to 0, which every reader treats as "not measured" — only a
      // fit consumes it, and an older frame document does not send it at all.
      return typeof height === 'number' && Number.isFinite(height)
        ? {
            type,
            designId,
            height,
            width: typeof width === 'number' && Number.isFinite(width) ? width : 0,
          }
        : null
    }

    default:
      return null
  }
}
