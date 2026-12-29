import { sectionsOf, specimensOf, type Controls, type Meta, type Specimens } from './controls'
import {
  boxOf,
  describeElement,
  originOf,
  regionOf,
  type Box,
  type Notice,
  type RegionRead,
  type Walk,
} from './read'

/*
 * One point in a design, resolved.
 *
 * `atelier read` answers *what is on screen*; this answers *what is here*, and the
 * difference is who chose the subject. A read is aimed by a name — a scope, a
 * specimen — so it can only ever reach the things somebody thought to tag. A pin is
 * aimed by a person with a cursor, which is the only instrument that reaches the
 * things a design has no name for: the gap between two rows, the edge that does not
 * line up, the shadow. Those are most of what is actually wrong with a design and
 * none of what `data-atelier` can address.
 *
 * **Identity is the half that is hard, not measurement.** A coordinate says where
 * you pointed and nothing an agent can act on: "this button is too small" needs
 * *which button*, and which button means which element in the `.tsx`, not which
 * pixel on screen. So the three things below do three different jobs and none of
 * them is redundant — the point aims, the identity finds the source, and the
 * measurements give "too small" a number. Drop any one and the pin stops being
 * actionable.
 *
 * Nothing here computes a colour, a box or a contrast ratio of its own. `regionOf`
 * in `app/lib/read.ts` does all of it and is exported for exactly this reason.
 */

/**
 * How far out from the element the chain is walked.
 *
 * Enough to place a leaf inside its card inside its section, and short of
 * reprinting the whole tree — past this the extra ancestors are the design's
 * outermost wrappers, which are the same for every pin and so distinguish nothing.
 */
const CHAIN = 6

/**
 * Text nodes described under the pinned element.
 *
 * Far below the read's own limit on purpose. A pin usually lands on a leaf, where
 * this is one; where it lands on a container the interesting text is the first
 * few, and the rest is the subtree the person was not pointing at.
 */
const MAX_NODES = 8

/** The pinned element's own words, cut where a note stops being readable. */
const MAX_TEXT = 80

export type PinAt = { x: number; y: number }

/**
 * What a pin keeps so it can find its element again later.
 *
 * **This is the anchor; `at` below is not.** A stage coordinate only means anything
 * at the scroll position, viewport and revision it was taken at, and an atelier
 * design re-renders from its `.tsx` on every save — so a stored point drifts onto
 * whatever slid underneath it. That is the loudest complaint in the whole field and
 * it is sharper here than in any tool that has it, because every one of those
 * annotates something stable.
 *
 * **A structural path rather than a compile-time id, for now.** A Babel plugin
 * stamping an id into every JSX element would survive more — it is what Lovable
 * does and `notes/2026-08/a-note-that-can-be-done.md` says it is what the durable
 * identity ultimately wants. It is not what this builds, and the reason is that no
 * anchor survives arbitrary edits: if the element is rewritten it is gone under any
 * scheme, which is why the honest goal is not permanence but
 *
 *   1. survive a **re-render** — same source, new DOM;
 *   2. survive an **unrelated edit** elsewhere in the file;
 *   3. **fail loudly** when the element really is gone.
 *
 * A path plus a tag plus the element's own words gets all three at a fraction of the
 * cost, and the orphan state makes the third visible rather than silent. If orphan
 * rates turn out high in use, the compile-time id drops in behind this same shape
 * with nothing above it changing — which is the argument for not guessing at it now.
 */
export type Anchor = {
  /**
   * Index-in-parent from the specimen root down to the element.
   *
   * Positional within the *tree*, not within the file — so a line inserted
   * elsewhere in the `.tsx` does not move it, which line-and-column would.
   */
  path: number[]
  /** Checked when the path is followed. A different tag means the tree moved. */
  tag: string
  /** The fallback when the path no longer leads anywhere, and the grep handle. */
  text: string | null
  /** Which of the identically-named siblings, for the mapped-list case. */
  nth: number
  /**
   * Where in the element the point fell, as a fraction of its box.
   *
   * The tiebreak `notes/2026-08/pointing-at-a-design.md` argues for: an element says
   * *which thing*, and this says *which part of it* — the left third of an image,
   * the right edge of a row. Kept as a fraction rather than pixels so it survives
   * the element being a different size next time.
   */
  within: { x: number; y: number }
}

export type PinRead = {
  /**
   * Where the point landed, relative to the specimen rather than the viewport.
   *
   * True at the moment of the pin and not afterwards — `anchor` is what a stored pin
   * is placed by. Kept because it is what the chrome draws the marker at *now*,
   * before anything has moved, and because a read of the same point should agree.
   */
  at: PinAt
  /** How to find this element again. See `Anchor`. */
  anchor: Anchor
  /** Which specimen it fell in, for a design that draws several. */
  specimen: string | null
  /** The element under the point — `button[submit]`, `div.row`, `span`. */
  element: string
  /**
   * The element's own text, which is the cheapest handle back to the source: a
   * design is one `.tsx` file, so a distinctive string in it is a grep away from
   * the line that drew this. Null for anything that owns no words of its own,
   * which is the case `nth` and `chain` exist to cover.
   */
  text: string | null
  /**
   * Which of several indistinguishable siblings — a mapped list, a row of icons.
   *
   * Null unless there is genuinely more than one, because the common case is one
   * and `1 of 1` is noise on every pin that does not need it.
   */
  nth: { index: number; of: number } | null
  /** Out from the element toward the specimen, nearest first. */
  chain: string[]
  /** The nearest `data-atelier` name at or above the point. */
  scope: string | null
  /** True when the point landed on the tagged element rather than inside it. */
  onScope: boolean
  /**
   * Knob paths the manifest files under that scope.
   *
   * The one thing a pin can say that saves a round trip in the other direction:
   * *there is already a control for this*. `SKILL.md` routes feedback by altitude
   * and treats "make it bigger" as a knob the user should be dragging — this is
   * how the chrome finds out whether that is true before anybody is told to go
   * looking.
   */
  knobs: string[]
  /** The pinned element's box, relative to the specimen. */
  box: Box
  /** Everything `atelier read` would say about this element. */
  region: RegionRead
  /** What could not be answered, and why. Never silence — the read's rule. */
  notices: Notice[]
}

/** What a row says a pin is on: an element of a design, or a place on a reference's picture. */
export type PinNamed = Pick<PinRead, 'element' | 'text'>

export type PinContext = {
  designId: string
  meta: Meta
  specimens: Specimens | undefined
  controls: Controls
  /**
   * Which specimen this document was asked for — the frame's `?i=`.
   *
   * Load-bearing, and the thing the first cut got wrong. `data-atelier-specimen`
   * is written only by `AllSpecimens`, which draws the whole set into one
   * document; the sheet gives each specimen its *own* frame at `?i=<key>`, so
   * there is no paper in it to read the key off and every pin on the sheet came
   * back unable to say which state it landed in — on the one surface where "the
   * third one" is the entire question.
   *
   * `rootsOf` in `read.ts` takes the same value as `only` and prefers it over the
   * lone-specimen guess, which is why a read already answered correctly where this
   * did not. Two answers to one question, which is exactly what `regionOf` was
   * exported to prevent.
   */
  specimenKey: string | null
}

/**
 * The element at a point in *this document's* viewport.
 *
 * Client coordinates, which is what the chrome can actually supply: it owns an
 * iframe and a scale factor, and knows nothing about scrolling inside the frame.
 * `elementFromPoint` speaks the same coordinates, so the conversion is the
 * chrome's `/ scale` and nothing else — see `app/ui/DesignFrame.tsx`.
 *
 * Null when the point is outside the viewport or lands on nothing, which the
 * caller reports rather than swallows: a pin that silently resolved to the body
 * would be a note pointing at the whole design.
 */
export function pinAt(point: PinAt, context: PinContext): PinRead | null {
  const hit = document.elementFromPoint(point.x, point.y)
  if (hit === null) return null

  const mount = document.getElementById('root')
  // Outside the design entirely — the chrome's overlay can be a pixel wider than
  // the frame it covers, and a pin on the document is not a pin on anything.
  if (mount === null || !mount.contains(hit)) return null

  const paper = hit.closest('[data-atelier-specimen]')
  const specimen =
    paper?.getAttribute('data-atelier-specimen') ?? context.specimenKey ?? loneSpecimen(context)
  const root = paper ?? mount
  const origin = originOf(root, getComputedStyle(root))

  const tagged = hit.closest('[data-atelier]')
  // Only a tag *inside* this specimen counts. A `closest` walk does not stop at
  // the paper, so without this a pin on an untagged specimen would borrow the
  // scope of whatever wrapper the design put around the whole set.
  const scopeEl = tagged !== null && root.contains(tagged) ? tagged : null
  const scope = scopeEl?.getAttribute('data-atelier')?.trim() ?? null

  const notices: Notice[] = []
  const walk: Walk = { notices, skipped: [], where: specimen ?? 'design' }

  const rect = hit.getBoundingClientRect()

  return {
    at: {
      x: round2(point.x - origin.left),
      y: round2(point.y - origin.top),
    },
    anchor: anchorOf(hit, root, point, rect),
    specimen,
    element: describeElement(hit),
    text: ownWords(hit),
    nth: nthOf(hit),
    chain: chainOf(hit, root),
    scope: scope === '' ? null : scope,
    onScope: scopeEl === hit,
    knobs: knobsUnder(context.controls, scope),
    box: boxOf(rect, origin),
    region: regionOf(hit, scope, 0, { maxNodes: MAX_NODES, css: [] }, walk),
    notices,
  }
}

const round2 = (n: number): number => Math.round(n * 100) / 100

/* ------------------------------------------------------------------------- *
 * The anchor, and finding it again
 * ------------------------------------------------------------------------- */

/** Everything a stored pin needs to find its element in a later render. */
function anchorOf(el: Element, root: Element, point: PinAt, rect: DOMRect): Anchor {
  return {
    path: pathOf(el, root),
    tag: el.localName,
    text: ownWords(el),
    nth: nthOf(el)?.index ?? 1,
    // Guarded: a zero-area element would divide to Infinity, and an element can
    // legitimately have no height — an `hr`, a collapsed row — while still being
    // the thing somebody pointed at.
    within: {
      x: rect.width > 0 ? round2((point.x - rect.left) / rect.width) : 0.5,
      y: rect.height > 0 ? round2((point.y - rect.top) / rect.height) : 0.5,
    },
  }
}

/** Index-in-parent from the root down. The reverse of `walk` in `placeAnchor`. */
function pathOf(el: Element, root: Element): number[] {
  const path: number[] = []
  let node: Element = el
  while (node !== root) {
    const parent = node.parentElement
    if (parent === null) break
    path.unshift([...parent.children].indexOf(node))
    node = parent
  }
  return path
}

/**
 * Where an anchored pin's element is *now*, or null if it is gone.
 *
 * Three attempts, deliberately in this order, and each is weaker and more forgiving
 * than the one before:
 *
 * 1. **Follow the path and check the tag.** Right whenever the tree is unchanged,
 *    which is every re-render and every edit that did not touch this branch.
 * 2. **Search by tag and own text.** Covers the tree moving around the element —
 *    a wrapper added, a sibling inserted above — which is the ordinary shape of
 *    editing a design and the case a path alone loses.
 * 3. **Give up.** Null is the orphan condition: derived, never set, and the whole
 *    reason it is worth being strict here rather than matching loosely. A confident
 *    wrong answer puts a marker on the wrong element and says nothing; a null says
 *    the design moved, which is true and actionable.
 *
 * `nth` breaks the tie in step 2, because a mapped list is exactly where tag and
 * text stop telling siblings apart — and it is why `nth` is stored rather than being
 * computed for display only.
 */
export function placeAnchor(anchor: Anchor, root: Element): Element | null {
  let node: Element | null = root
  for (const index of anchor.path) {
    const next: Element | null = node.children[index] ?? null
    if (next === null) {
      node = null
      break
    }
    node = next
  }
  if (node !== null && node.localName === anchor.tag) return node

  const alike = [...root.querySelectorAll(anchor.tag)].filter(
    (candidate) => ownWords(candidate) === anchor.text,
  )
  // Only when the text actually distinguishes something. An element with no words
  // of its own matches every one of its untagged siblings, and picking the `nth` of
  // a set that large is a guess wearing a number.
  if (anchor.text !== null && alike.length > 0) {
    return alike[Math.min(anchor.nth, alike.length) - 1] ?? alike[0] ?? null
  }
  return null
}

/** Where a stored pin should be drawn, or null when its element is gone. */
export type Placed = { box: Box; at: PinAt } | null

/**
 * Place a set of anchors against the document as it stands.
 *
 * The whole set in one call rather than one call each, because the answer is only
 * coherent as a group: they are all being measured against the same layout, and a
 * caller asking one at a time would be placing markers against a document that
 * could reflow between questions.
 */
export function placeAll(anchors: Anchor[], context: PinContext): Placed[] {
  const mount = document.getElementById('root')
  if (mount === null) return anchors.map(() => null)

  const paper =
    context.specimenKey === null
      ? null
      : document.querySelector(`[data-atelier-specimen="${cssEscape(context.specimenKey)}"]`)
  const root = paper ?? mount
  const origin = originOf(root, getComputedStyle(root))

  return anchors.map((anchor) => {
    const el = placeAnchor(anchor, root)
    if (el === null) return null
    const rect = el.getBoundingClientRect()
    return {
      box: boxOf(rect, origin),
      // The point back inside the element, wherever it now is and whatever size it
      // now is — which is the whole reason `within` is a fraction.
      at: {
        x: round2(rect.left - origin.left + rect.width * anchor.within.x),
        y: round2(rect.top - origin.top + rect.height * anchor.within.y),
      },
    }
  })
}

/** `CSS.escape`, with a fallback for the attribute-selector build above. */
const cssEscape = (value: string): string =>
  typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
    ? CSS.escape(value)
    : value.replace(/["\\]/g, '\\$&')

/**
 * The specimen key for a design that draws exactly one, and never asked which.
 *
 * The last resort, behind the paper and behind `?i=`: a design with no `specimens`
 * export is a set of one, so the only specimen there is is the one under the point.
 * `rootsOf` in `read.ts` falls back the same way and in the same order, and a pin
 * naming a different specimen than a read of the identical point would be the sort
 * of quiet disagreement this codebase spends its comments on.
 */
function loneSpecimen(context: PinContext): string | null {
  const cells = specimensOf(context.meta, context.specimens)
  return cells?.length === 1 ? (cells[0]?.key ?? null) : null
}

/**
 * The element's own text, not its subtree's.
 *
 * `textContent` on a card returns every word inside it, which as a handle back to
 * the source points at the card rather than at the thing pointed to — and as a
 * note line is a paragraph. Own text nodes only, which is the same unit
 * `textNodesIn` reads and `ownsText` tests.
 */
function ownWords(el: Element): string | null {
  let text = ''
  for (const node of el.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) text += node.textContent ?? ''
  }
  const trimmed = text.replace(/\s+/g, ' ').trim()
  if (trimmed === '') return null
  return trimmed.length > MAX_TEXT ? `${trimmed.slice(0, MAX_TEXT - 1)}…` : trimmed
}

/**
 * Which of its identical siblings this is.
 *
 * The case `text` cannot cover: eight rows out of one `map`, six icon buttons with
 * no words between them. Identity is `describeElement`, so siblings count as the
 * same thing when they carry the same tag and the same first class — which is what
 * a mapped list produces and what a heading beside a paragraph does not.
 */
function nthOf(el: Element): { index: number; of: number } | null {
  const parent = el.parentElement
  if (parent === null) return null
  const key = describeElement(el)
  const alike = [...parent.children].filter((child) => describeElement(child) === key)
  if (alike.length < 2) return null
  return { index: alike.indexOf(el) + 1, of: alike.length }
}

/** Out from the element to the specimen, nearest first and capped at `CHAIN`. */
function chainOf(el: Element, root: Element): string[] {
  const chain: string[] = []
  let node = el.parentElement
  while (node !== null && node !== root && chain.length < CHAIN) {
    chain.push(describeElement(node))
    node = node.parentElement
  }
  return chain
}

/**
 * The knob paths filed under a scope, as `scope.knob`.
 *
 * Through `sectionsOf` rather than reading `controls` directly, so the pin and the
 * panel agree about what a scope holds — a scope is a nested object and a control
 * is not, and that test lives in `isControl`, in one place.
 */
function knobsUnder(controls: Controls, scope: string | null): string[] {
  if (scope === null) return []
  const section = sectionsOf(controls).find((s) => s.scope === scope)
  return section === undefined ? [] : section.entries.map(([key]) => `${scope}.${key}`)
}

/**
 * A pin as the one line that goes into `notes.md`.
 *
 * The words first and the anchor in a trailing bracket, because `notes.md` is read
 * by a person and by `atelier brief` before it is read by anything that parses. A
 * block of structured records would make the file a database, and the file's whole
 * value is that a decision and a pin sit in the same list in the order they were
 * said.
 *
 * Built here rather than on the server so the clipboard and the file get the same
 * string by construction — two formatters would drift, and the one you checked
 * would be the one that was right.
 */
export function pinLine(pin: PinRead, design: string, words: string): string {
  const where: string[] = [design]
  if (pin.specimen !== null) where.push(pin.specimen)

  let what = pin.element
  if (pin.text !== null) what += ` "${pin.text}"`
  if (pin.nth !== null) what += ` (${pin.nth.index} of ${pin.nth.of})`
  where.push(what)

  where.push(`${Math.round(pin.box.width)}×${Math.round(pin.box.height)}`)
  where.push(`at ${Math.round(pin.at.x)},${Math.round(pin.at.y)}`)
  if (pin.knobs.length > 0) where.push(`knobs: ${pin.knobs.join(', ')}`)

  return `${words.trim()}  ⟨${where.join(' · ')}⟩`
}

/**
 * One pin in a review pass — dropped, given words, not yet written.
 *
 * `designId` and `specimen` are the chrome's own record of which frame was clicked
 * rather than being read back off the pin. `pinAt` resolves a specimen key from the
 * document, which is the right answer to *what is on screen here* and the wrong one
 * for *which frame is this marker drawn on*: a design producing one specimen reports
 * that specimen's key whether it was drawn on the sheet under that key or alone on
 * the stage under none. Keeping the chrome's answer makes the marker filter an
 * equality rather than a reconciliation.
 */
export type Pinned = {
  key: string
  designId: string
  /**
   * The design's short name, taken when the pin was dropped rather than looked up
   * when the pass is written — a pass may walk more than one round, and a name
   * resolved later would resolve against whichever round is loaded then.
   */
  design: string
  specimen: string | null
  pin: PinRead
  words: string
}
