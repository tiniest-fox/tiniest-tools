import type { Controls, Meta, Primitive, SpecimenDeclarations, Values } from './controls'
import type { Anchor, Placed, PinRead } from './pin'
import { isRelayedKey, type RelayedKey } from './full'
import { isObject } from '@tiniestfox/kit/json'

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
  /**
   * reader → chrome: what a design declares about itself, once its module resolved.
   *
   * The chrome's whole layout is a function of these — the panel is derived from
   * `controls`, the cell's name and claim from `meta`, and how many frames a design
   * opens from `specimens` — so it has to hold them *before* it opens a frame. It
   * used to get them by importing the design module itself, which is what made it
   * wear the design's stylesheet; `readerUrl` is where that moved and why.
   *
   * `specimens` arrives without its `render`, which is both what the chrome wants
   * and the only part of a declaration that could not travel. Everything else is
   * data by type: an option's value is a string or a bundle of primitives, so a
   * manifest clones. A design that lies to that type is reported as a lint issue
   * rather than dropped, since a design with no panel and no explanation is the
   * failure this protocol is least able to describe.
   */
  | {
      type: 'atelier:declared'
      designId: string
      controls: Controls
      meta: Meta
      specimens?: SpecimenDeclarations
    }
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
  /**
   * chrome → frame: catch clicks and tell me where they landed.
   *
   * **The frame catches its own, rather than the chrome holding a sheet over it.**
   * The first cut did the latter — an absolutely-positioned div across the iframe,
   * converting its coordinates through the scale — and it was wrong in the way an
   * overlay always is: it took the wheel too. A page taller than the stage could
   * not be scrolled while pinning, so two thirds of it were unreachable without
   * leaving the mode, and forwarding the delta would still have scrolled the
   * document rather than whatever nested scroller was under the cursor.
   *
   * A capture-phase listener on the frame's own window has none of that. Scroll,
   * hover and every other native behaviour are untouched, because nothing is in
   * front of the design — and it still beats the design's own handlers, since
   * React binds at the root container and a capture listener on `window` runs
   * first. Clicking a link in pin mode leaves a pin instead of navigating.
   */
  | { type: 'atelier:pinning'; designId: string; on: boolean }
  /**
   * frame → chrome: what was there. Null when the point landed on nothing.
   *
   * The frame reports the point as well as what was under it, because after the
   * overlay went away the chrome no longer knows where the click was — which is
   * the right way round. `pin.at` is in the design's own coordinates and survives
   * a scroll; the chrome subtracts the scroll below to place the marker.
   */
  | { type: 'atelier:pin'; designId: string; pin: PinRead | null }
  /**
   * frame → chrome: how far the design is scrolled, so markers can follow it.
   *
   * Without this a marker is painted at a stage coordinate and the content slides
   * out from under it — the pin stays where it was on the glass while the thing it
   * points at scrolls away. A pin's stored point is design-relative precisely so
   * that this is a subtraction rather than a second source of truth.
   */
  | { type: 'atelier:scrolled'; designId: string; x: number; y: number }
  /**
   * chrome → frame: where are these anchors now?
   *
   * The chrome holds the pins and cannot see into the iframe, so placement has to
   * be a round trip — the same reason pinning is. Sent as a set rather than one at
   * a time because the answers are only coherent together: they are all measured
   * against one layout, and asking singly would place markers against a document
   * free to reflow between questions.
   */
  | { type: 'atelier:place'; designId: string; anchors: Anchor[] }
  /**
   * frame → chrome: where each of them is, in order, `null` for gone.
   *
   * **`null` is the orphan**, and it is derived here rather than stored anywhere:
   * either the element is found or it is not. Positional against the request so the
   * chrome can match answers to pins without either side inventing an id.
   */
  | { type: 'atelier:placed'; designId: string; placed: Placed[] }
  /**
   * chrome → frame: you are the whole window now, so say what happens in you.
   *
   * Expanded, the design covers the chrome's document edge to edge, and a pointer or
   * a key over an iframe belongs to the iframe's document: the chrome hears neither.
   * That is harmless in focus, where the header is a click away, and fatal here — the
   * bar that holds the close only shows when the pointer moves, and Escape is the
   * other way out. So the frame is told the mode, the way it is told `pinning`, and
   * relays the two things below while it holds.
   */
  | { type: 'atelier:expanded'; designId: string; on: boolean }
  /** frame → chrome: the pointer moved over the design. Throttled at the source. */
  | { type: 'atelier:stir'; designId: string }
  /**
   * frame → chrome: a key the chrome acts on was pressed inside the design, and the
   * design did not take it for itself.
   */
  | { type: 'atelier:key'; designId: string; key: RelayedKey }

/**
 * A message, or null for anything else on the wire — a browser extension, a dev
 * tool, another page. Null is the common case and not an error.
 *
 * `values` and `controls` are checked as far as being objects and no further:
 * both were built by this same bundle a moment ago, and `reconcile` drops
 * whatever no longer matches the manifest downstream of here anyway.
 */
export function parseMessage(data: unknown): AtelierMessage | null {
  if (!isObject(data)) return null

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
      return isObject(values) ? { type, designId, values: values as Values } : null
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

    case 'atelier:declared': {
      const controls = data['controls']
      const meta = data['meta']
      const specimens = data['specimens']
      return isObject(controls) && isObject(meta)
        ? {
            type,
            designId,
            controls: controls as Controls,
            meta,
            ...(isObject(specimens)
              ? { specimens: specimens as SpecimenDeclarations }
              : /* A design that produces exactly itself declares no set at all,
                   and `specimensOf` reads undefined as that. An empty object
                   would read as a set with nothing in it. */
                {}),
          }
        : null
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

    case 'atelier:pinning':
    case 'atelier:expanded':
      return { type, designId, on: data['on'] === true }

    case 'atelier:stir':
      return { type, designId }

    // Only the three the chrome acts on: anything else is what the person typed
    // into a design, which is not the chrome's.
    case 'atelier:key':
      return isRelayedKey(data['key']) ? { type, designId, key: data['key'] } : null

    case 'atelier:scrolled': {
      const x = data['x']
      const y = data['y']
      // Anything but two finite numbers would place every marker at `NaNpx`,
      // which collapses them into the corner rather than failing visibly.
      return typeof x === 'number' &&
        Number.isFinite(x) &&
        typeof y === 'number' &&
        Number.isFinite(y)
        ? { type, designId, x, y }
        : null
    }

    case 'atelier:place': {
      const anchors = data['anchors']
      // Checked as far as being an array, like `values` and `controls` above: this
      // bundle built these a moment ago, and `placeAnchor` refuses anything whose
      // path leads nowhere rather than trusting the shape.
      return { type, designId, anchors: Array.isArray(anchors) ? (anchors as Anchor[]) : [] }
    }

    case 'atelier:placed': {
      const placed = data['placed']
      return { type, designId, placed: Array.isArray(placed) ? (placed as Placed[]) : [] }
    }

    case 'atelier:pin': {
      const pin = data['pin']
      // Checked as far as being an object, like `values` and `controls` above and
      // for the same reason: this bundle built it a moment ago.
      return { type, designId, pin: isObject(pin) ? (pin as PinRead) : null }
    }

    default:
      return null
  }
}
