import { blend, contrast, hexOf, parseComputed, type Rgba } from './colour'
import {
  frameOf,
  widgetFrameOf,
  specimensOf,
  type Controls,
  type Meta,
  type Specimens,
} from './controls'

/*
 * What is actually on screen, as data.
 *
 * An agent writing a function can read it back and know whether it is right. An
 * agent writing a design can read it back and know only what it *intended* —
 * whether the header is the red that was asked for, whether the total ended up
 * right-aligned, is not in the source. It is in the render, and until this existed
 * the only bridge was a screenshot: the most expensive thing in a session, and the
 * perception task models are least reliable at.
 *
 * **This reports and does not rule.** No verdict, no score, and no thresholds
 * anywhere in this file — every ratio comes back and `src/cli/read.ts` decides what
 * earns a flag. That is not tidiness: a tool that judges gets argued with and a
 * tool that reports gets used, and the agent's question is different every time
 * and already in its hands. The one thing this owes it is arithmetic it can trust.
 *
 * It lives in `app/` because it needs a DOM and `src/cli/shot.ts` says of itself
 * that it "has no DOM and must not grow one". It is the fifth tenant on the
 * `window.__atelier*` channel `app/frame.tsx` already hangs four things on.
 */

export type ReadOptions = {
  /** A `data-atelier` name. Null reads the whole thing. */
  scope?: string | null
  /** One exhibit of a design that draws several. Null reads all of them. */
  specimen?: string | null
  /** Extra computed properties to report per region, named by the caller. */
  css?: string[]
  /** The distinct-value tally. Off for a `--scope` read — see `censusOf`. */
  census?: boolean
  /** Text nodes per region before the rest are counted rather than described. */
  maxNodes?: number
}

export type Box = { x: number; y: number; width: number; height: number }

/** What is behind a thing: a flat colour, or something this cannot flatten. */
export type Over = 'colour' | 'gradient' | 'image'

export type Clipped = {
  axis: 'x' | 'y'
  /** How many pixels do not fit. */
  by: number
  /**
   * Whether the design said it meant this. `ellipsis` and `clamp` are truncation
   * the design chose, `scroll` leaves the content reachable, and `hidden` is
   * content that is simply gone with nothing said about it.
   */
  kind: 'ellipsis' | 'clamp' | 'scroll' | 'hidden'
}

export type TextRead = {
  /** Whatever `--css` asked for, read here rather than off the container. */
  css: Record<string, string>
  text: string
  tag: string
  size: number
  weight: number
  /** Line boxes — how many rows this actually wrapped onto. */
  lines: number
  box: Box
  /** The colour as painted, after every ancestor's opacity. */
  ink: string
  /** The colour before any of that — this is what matches a knob. */
  declaredInk: string
  /**
   * The non-colour attributes that could tell this node apart from a sibling —
   * decoration and slant. Read so `codingOf` can refuse a pair that has a second
   * cue; nothing else uses it.
   */
  cue: string
  backdrop: string
  over: Over
  /** Null when the backdrop could not be flattened; then `bounds` may hold. */
  ratio: number | null
  /** A gradient gives a range rather than a number. */
  bounds: [number, number] | null
  clipped: Clipped | null
  occluded: { by: string; lines: string } | null
  /** Not painted at all — `visibility: hidden`, or opacity down to nothing. */
  hidden: boolean
  /** Outside the viewport, so the hit test could not answer for it. */
  offscreen: boolean
}

/**
 * Two nodes inside a region that nothing but their colour tells apart, and the
 * ratio between those colours.
 */
export type Coding = { ratio: number; a: string; b: string; sample: string }

export type RegionRead = {
  /** The `data-atelier` name, or null for the specimen itself. */
  scope: string | null
  /** Which of several carrying the same name — a scope is not an id. */
  index: number
  tag: string
  box: Box
  bg: string
  over: Over
  pad: string | null
  gap: string | null
  radius: string | null
  /** Whatever `--css` asked for, in the order it asked. */
  css: Record<string, string>
  text: TextRead[]
  /** Text nodes past `maxNodes`, counted rather than described. */
  more: number
  /** The closest pair told apart by colour alone, or null when there is none. */
  coding: Coding | null
}

export type Tally = { value: string; count: number }

export type Census = Record<string, Tally[]>

export type SpecimenRead = {
  key: string | null
  name: string | null
  /** A widget's declared size, or null for a page. */
  frame: {
    width: number
    ground: string | null
    groundSource: 'declared' | 'themed'
    /** Sized by its own content rather than by a number anyone wrote down. */
    fit?: boolean
  } | null
  regions: RegionRead[]
}

/** Something worth saying that a formatter could not recompute from the arrays. */
export type Notice = { kind: string; where: string; detail: string }

export type ReadReport = {
  design: string
  specimens: SpecimenRead[]
  census: Census | null
  notices: Notice[]
  /** What could not be answered, and why. Never silence. */
  skipped: string[]
  /** Blind spots this method has, stated rather than left to be discovered. */
  blind: string[]
}

export type ReadContext = {
  designId: string
  meta: Meta
  specimens: Specimens | undefined
  controls: Controls
}

/** Text nodes described per region before the rest are merely counted. */
const MAX_NODES = 60

/** Line boxes hit-tested per text node. A wall of text does not need all of them. */
const MAX_RECTS = 12

/** Distinct backdrops carried through a gradient. Past this the bound is wide enough. */
const MAX_CANDIDATES = 8

export function read(options: ReadOptions, context: ReadContext): ReadReport {
  const notices: Notice[] = []
  const skipped: string[] = []

  const cells = specimensOf(context.meta, context.specimens)
  const roots = rootsOf(cells, options.specimen ?? null)

  /*
   * A design that exports no `specimens` produces exactly one — itself — and
   * `specimensOf` returns null for that case rather than a set of one. So the
   * frame has to come off `meta` directly here, or every lone widget reports
   * itself as a page: laid out at its declared width, described as taking its
   * width from the chrome.
   *
   * `widgetFrameOf` returns null for an actual page, so that case is unchanged. It
   * went unnoticed because every widget round in this repo happens to export
   * specimens; `atelier proof` seeds a lone widget, which is what made it
   * routine.
   */
  const own = widgetFrameOf(context.meta)
  /*
   * A fit declares no width, so it is reported at the one it turned out to be.
   * Saying `page` here would be the same lie the lone-widget case above used to
   * tell: laid out at one size, described as taking another.
   */
  const fits = frameOf(context.meta) === 'fit'

  const specimens = roots.map(({ key, root }): SpecimenRead => {
    const cell = cells?.find((c) => c.key === key) ?? null
    const frame = cell?.frame ?? own
    const declared = frame?.ground ?? null
    const regions = regionsOf(root, options, { notices, skipped, where: key ?? 'design' })
    // What was painted, not what the window offered: a fit lays out at the cap,
    // so the root's own box is always the cap and would say nothing. This is the
    // number `atelier shot` crops to, so a read and a shot describe one object.
    const painted = (window as { __atelierWidth?: number }).__atelierWidth ?? 0
    const measured = fits && cell === null ? painted : 0
    return {
      key,
      name: cell?.name ?? null,
      frame:
        measured > 0
          ? { width: measured, ground: null, groundSource: 'themed' as const, fit: true }
          : frame
            ? {
                width: frame.width,
                ground: declared,
                // A ground nobody declared is painted by the harness from
                // `var(--design-surface)`, which is a different colour in light and
                // dark. Every ratio measured against it is a ratio for the scheme this
                // page happened to render in, and saying so is cheaper than a footnote.
                groundSource: declared === null ? 'themed' : 'declared',
              }
            : null,
      regions,
    }
  })

  const scope = options.scope ?? null
  if (scope !== null && specimens.every((s) => s.regions.length === 0)) {
    notices.push({
      kind: 'no-such-scope',
      where: context.designId,
      detail: `nothing on screen carries data-atelier="${scope}"`,
    })
  }

  return {
    design: context.designId,
    specimens,
    census: options.census === true ? censusOf(roots.map((r) => r.root)) : null,
    notices,
    skipped,
    blind: BLIND,
  }
}

/**
 * Known false negatives, reported alongside the answer.
 *
 * Stated because the alternative is someone discovering them and concluding the
 * whole read is untrustworthy. A tool that names its own blind spots is worth more
 * than one that appears to have none.
 */
const BLIND = [
  'occlusion is a hit test, so an overlay with `pointer-events: none` paints over text without being seen',
]

/**
 * Everything on screen, as one number — for asking whether a knob changed
 * anything at all.
 *
 * **The whole computed style, not the report above.** A read describes what
 * someone asked about: boxes, backgrounds, ink, spacing. A knob moving
 * `letter-spacing`, `box-shadow`, `border-color`, `font-style` or a `cursor` would
 * come back byte-identical from it and be called dead, which is the false positive
 * that gets a gate switched off.
 *
 * **Enumerated by index, never `cssText`.** A computed style's `cssText` is
 * specified to return the empty string, and Chromium obeys — so hashing it
 * compiles, runs, and silently fingerprints nothing but geometry. It was written
 * that way here first, and the sweep confidently reported every colour knob in the
 * repo as dead while a magenta label sat on screen. Indexing gives the resolved
 * property names, which is the only way to actually read them.
 *
 * One string per element, hashed as it goes so nothing large is ever held or sent
 * — the caller gets a number and compares it with another number.
 *
 * FNV-1a, because this needs to be *stable and fast*, not unforgeable. Nothing
 * adversarial is on the other side of it; the only failure that matters is two
 * genuinely different trees colliding, and at 32 bits over a few hundred elements
 * that is not a risk worth a crypto digest.
 */
export function fingerprint(): number {
  let hash = 0x811c9dc5
  const feed = (text: string): void => {
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i)
      hash = Math.imul(hash, 0x01000193)
    }
  }

  const mount = document.getElementById('root')
  if (mount === null) return 0

  for (const el of [mount, ...mount.querySelectorAll('*')]) {
    const rect = el.getBoundingClientRect()
    feed(el.localName)
    feed(`${rect.x},${rect.y},${rect.width},${rect.height}`)
    const style = getComputedStyle(el)
    for (let i = 0; i < style.length; i++) {
      const property = style[i] ?? ''
      feed(property)
      feed(style.getPropertyValue(property))
    }
    // Own text only — a parent would otherwise repeat every descendant's.
    for (const node of el.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) feed(node.textContent ?? '')
    }
  }
  return hash >>> 0
}

/* ------------------------------------------------------------------------- *
 * Where to walk
 * ------------------------------------------------------------------------- */

type Root = { key: string | null; root: Element }

/**
 * The elements to walk, one per specimen on screen.
 *
 * **Not `#root`**, and that is load-bearing. `AllSpecimens` draws the set inside
 * the design's own document, and its chrome is in there with it: a 10px monospace
 * caption at `opacity: 0.45` over every cell, and a flex container carrying
 * `gap: 22` and `padding: 24`. A walk rooted at the mount reports the harness's
 * type stack and spacing as the design's own, and flags that caption for contrast
 * on every design in every round — a permanent false positive attached to the
 * harness rather than to anything anyone wrote.
 *
 * `data-atelier-specimen` is what makes this possible from one page load. A React
 * `key` is not a DOM attribute, so without it nothing in the document says which
 * section is which specimen, and the alternatives were trusting DOM order to match
 * `specimensOf` — the silently-wrong class this codebase is written against — or
 * paying one page load per specimen in the command whose whole argument is that it
 * is cheap.
 */
function rootsOf(cells: ReturnType<typeof specimensOf>, only: string | null): Root[] {
  const papers = [...document.querySelectorAll('[data-atelier-specimen]')]
  if (papers.length > 0) {
    return papers
      .map((root) => ({ key: root.getAttribute('data-atelier-specimen'), root }))
      .filter((r): r is Root => r.key !== null && (only === null || r.key === only))
  }

  // One specimen asked for by name renders alone, with no paper around it — and a
  // design that is simply one widget never had one. Either way the mount is the
  // design, because nothing else is in the document.
  const mount = document.getElementById('root')
  if (mount === null) return []
  const key = only ?? (cells?.length === 1 ? (cells[0]?.key ?? null) : null)
  return [{ key, root: mount }]
}

/**
 * The running record a walk keeps beside its answer.
 *
 * Exported for `app/lib/pin.ts`, which asks the same questions of one element
 * that this asks of every element — see the note on `regionOf` below.
 */
export type Walk = { notices: Notice[]; skipped: string[]; where: string }

/**
 * The regions inside one specimen.
 *
 * With `--scope`, **each tagged element is its own region** rather than their
 * union. `scopeBox` in `src/cli/shot.ts` unions them, correctly — a crop rectangle
 * is unionable. A background colour, a padding and a gap are not, and unioning
 * them would quietly answer a different question than the one asked. Identical
 * instances collapse to one line at print time, which is the right output for the
 * four-grid-cells case a scope is explicitly allowed to name.
 */
function regionsOf(root: Element, options: ReadOptions, walk: Walk): RegionRead[] {
  const scope = options.scope ?? null
  // Nothing is said when a specimen lacks the tag. A scope naming one state of a
  // set — the error message, the disabled fill — is absent from the other six by
  // construction, and a line per absence would bury the one specimen that has it.
  // Whether the tag exists *anywhere* is answered once, by the caller.
  const found =
    scope === null ? [root] : [...root.querySelectorAll(`[data-atelier="${cssEscape(scope)}"]`)]

  return found.map((el, index) => regionOf(el, scope, index, options, walk))
}

/**
 * One element, measured.
 *
 * Exported because a pin asks this exact question of the element under a point —
 * see `app/lib/pin.ts`. Recomputing it there would be a second answer to a
 * question with one right one, and the two would drift the first time either the
 * backdrop flattening or the clipping rule moved. A pin adds *identity* on top of
 * this; it does not do its own arithmetic.
 */
export function regionOf(
  el: Element,
  scope: string | null,
  index: number,
  options: ReadOptions,
  walk: Walk,
): RegionRead {
  const style = getComputedStyle(el)
  const origin = originOf(el, style)
  const backdrop = backdropOf(el, walk)

  const texts = textNodesIn(el)
  const described = texts.slice(0, options.maxNodes ?? MAX_NODES)
  const text = described.map((node) => textReadOf(node, origin, walk, options.css ?? []))

  const css = cssOf(style, options.css ?? [])

  if (origin.width === 0 || origin.height === 0) {
    walk.notices.push({
      kind: 'zero-box',
      where: `${walk.where}${scope === null ? '' : ` / ${scope}`}`,
      detail: `${origin.width}×${origin.height} — the region is on screen but has no area`,
    })
  }

  return {
    scope,
    index,
    tag: el.localName,
    box: boxOf(origin, origin),
    bg: backdrop.colour,
    over: backdrop.over,
    pad: shorthand(style, 'padding'),
    gap: gapOf(style),
    radius: radiusOf(style),
    css,
    text,
    more: texts.length - described.length,
    coding: codingOf(text),
  }
}

/**
 * The closest pair of text nodes that nothing but colour tells apart.
 *
 * WCAG 1.4.1 accepts a colour difference as a distinction in its own right, but
 * only when the two colours also differ in lightness — *"as long as the difference
 * in relative luminance between the colors leads to a contrast ratio of 3:1 or
 * greater"*. Under that, the difference is carrying meaning nobody who cannot
 * separate the hues can read.
 *
 * A pair is two nodes matching on every non-colour attribute the walk can see —
 * element, size, weight, decoration, slant — and differing on declared ink. A
 * second cue disqualifies the pair, which is why a bolded active nav item never
 * appears here and an underlined one does not either.
 *
 * **This asks a different question from every other ratio in this file.** The
 * rest measure text against the backdrop behind it; this measures two inks
 * against each other, and no backdrop enters into it. It is also the one number
 * here that cannot say whether the pair means anything — two unrelated strings
 * that happen to share a size are a pair to the arithmetic and nothing to a
 * reader. `src/cli/read.ts` only flags it on a region someone named, for that
 * reason.
 */
function codingOf(texts: TextRead[]): Coding | null {
  const groups = new Map<string, TextRead[]>()
  for (const text of texts) {
    if (text.hidden || text.declaredInk === '') continue
    const key = `${text.tag}|${text.size}|${text.weight}|${text.cue}`
    const held = groups.get(key)
    if (held === undefined) groups.set(key, [text])
    else held.push(text)
  }

  let worst: Coding | null = null
  for (const group of groups.values()) {
    const closest = closestOf(group)
    if (closest === null) continue
    if (worst === null || closest.ratio < worst.ratio) worst = closest
  }
  return worst
}

/** The two inks inside one group that sit closest together. */
function closestOf(group: TextRead[]): Coding | null {
  const inks = [...new Set(group.map((t) => t.declaredInk))]
  let worst: Coding | null = null
  for (let i = 0; i < inks.length; i += 1) {
    for (let j = i + 1; j < inks.length; j += 1) {
      const pair = pairOf(group, inks[i] ?? '', inks[j] ?? '')
      if (pair !== null && (worst === null || pair.ratio < worst.ratio)) worst = pair
    }
  }
  return worst
}

/**
 * One pair, or null when the arithmetic refuses it — `contrast` throws on a
 * translucent input by design, and a pair it cannot read is dropped rather than
 * reported, the same way the walk drops a backdrop it cannot flatten.
 */
function pairOf(group: TextRead[], a: string, b: string): Coding | null {
  try {
    return {
      ratio: round2(contrast(a, b)),
      a,
      b,
      sample: group.find((t) => t.declaredInk === a)?.text ?? '',
    }
  } catch {
    return null
  }
}

/**
 * Every text node under here that a person could read.
 *
 * Text nodes rather than elements, because that is the unit the question is about
 * — "3 text nodes, none clipped" over a field is its label, its value and its
 * hint, and the four wrapper divs holding them are not three more things to look
 * at. Blank nodes go, which also correctly drops the `&nbsp;` reserve spacer a
 * design uses to hold a line open.
 */
function textNodesIn(root: Element): Text[] {
  const found: Text[] = []
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (node.textContent === null || node.textContent.trim() === '') {
        return NodeFilter.FILTER_REJECT
      }
      const parent = node.parentElement
      if (parent === null) return NodeFilter.FILTER_REJECT
      const tag = parent.localName
      if (tag === 'script' || tag === 'style' || tag === 'template') return NodeFilter.FILTER_REJECT
      return NodeFilter.FILTER_ACCEPT
    },
  })
  let node = walker.nextNode()
  while (node !== null) {
    found.push(node as Text)
    node = walker.nextNode()
  }
  return found
}

/**
 * Whatever `--css` asked for, off one element.
 *
 * `getPropertyValue` rather than index access: it takes the hyphenated name people
 * actually write, and returns `''` for one that does not exist rather than
 * throwing — which the CLI reports as unknown rather than as empty.
 *
 * `font-family` gets a companion line, because the computed value is the whole
 * declared stack and never says which member of it won. That is the difference
 * between the flag answering "what did I ask for" and "what am I looking at", and
 * the second is the question.
 */
function cssOf(style: CSSStyleDeclaration, properties: string[]): Record<string, string> {
  const css: Record<string, string> = {}
  for (const property of properties) {
    css[property] = style.getPropertyValue(property)
    if (property === 'font-family') css['font-family (painted)'] = paintedFamily(style)
  }
  return css
}

function textReadOf(node: Text, origin: DOMRect, walk: Walk, properties: string[]): TextRead {
  const el = node.parentElement
  // The walker rejected parentless nodes, so this is for the type system only.
  if (el === null) throw new Error('atelier: text node with no element')

  const style = getComputedStyle(el)
  const range = document.createRange()
  range.selectNodeContents(node)
  const rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0)
  const bounds = range.getBoundingClientRect()

  const backdrop = backdropOf(el, walk)
  const opacity = opacityThrough(el)
  const declared = parseComputed(style.color)
  const hidden = style.visibility === 'hidden' || opacity === 0

  const ink =
    declared === null ? null : backdrop.candidates.map((c) => blend(hexOf(declared), opacity, c))

  const text = node.textContent.trim()
  const where = `${walk.where} “${text.slice(0, 24)}”`

  if (declared === null) {
    walk.skipped.push(`${where}: could not read color "${style.color}"`)
  }

  const ratios =
    ink === null
      ? []
      : ink.flatMap((painted, i) => {
          const behind = backdrop.candidates[i] ?? backdrop.colour
          try {
            return [contrast(painted, behind)]
          } catch (err) {
            // `contrast` throws on a translucent input by design, and `parseHex`
            // on anything it cannot read. One unguarded call would take the whole
            // report down through the channel, so a failure becomes a named line
            // rather than silence.
            walk.skipped.push(`${where}: ${err instanceof Error ? err.message : 'contrast failed'}`)
            return []
          }
        })

  const occluded = hidden ? null : occlusionOf(el, rects, walk, where)

  return {
    css: cssOf(style, properties),
    text: text.slice(0, 40),
    tag: el.localName,
    size: Math.round(Number.parseFloat(style.fontSize) * 10) / 10,
    weight: Number(style.fontWeight),
    lines: rects.length,
    box: boxOf(bounds, origin),
    ink: ink?.[0] ?? '',
    declaredInk: declared === null ? '' : hexOf(declared),
    cue: `${style.textDecorationLine} ${style.fontStyle}`,
    backdrop: backdrop.colour,
    over: backdrop.over,
    ratio: ratios.length === 1 ? round2(ratios[0] ?? 0) : null,
    bounds: ratios.length > 1 ? [round2(Math.min(...ratios)), round2(Math.max(...ratios))] : null,
    clipped: clippingOf(el),
    occluded,
    hidden,
    offscreen: rects.some((r) => !inViewport(r)),
  }
}

/* ------------------------------------------------------------------------- *
 * What is actually behind a thing
 * ------------------------------------------------------------------------- */

type Backdrop = { colour: string; candidates: string[]; over: Over }

/**
 * The painted backdrop, composited the way the browser composites it.
 *
 * The obvious implementation — walk up to the first ancestor with a
 * non-transparent `background-color` — is wrong, and wrong in the direction that
 * matters. `opacity` on an ancestor composites that element's *whole subtree,
 * including its own background*, as one group. So a field at `opacity: 0.55` over
 * white has ink that is declared `#18181b`, a 17.4:1 ratio, and painted about
 * `#808082`, which is 3.94:1. Nothing in that design's manifest is wrong, so no
 * amount of manifest lint reaches it, and the design's own prose names the risk
 * with nothing measuring it.
 *
 * So the fold runs **outermost inward** from the ground: each element's own
 * opacity applies to its own background, and every opacity between here and the
 * root multiplies into the ink separately.
 *
 * A gradient does not collapse to one colour, and returning "cannot tell" for it
 * is what axe does — which reads as a pass. Instead the backdrop becomes a *set*:
 * one candidate per colour stop, each folded onward normally, and the ratio comes
 * back as a range. Stop positions are deliberately ignored — this is a bound
 * rather than an interpolation, and for sRGB the true value lies inside it.
 */
function backdropOf(el: Element, walk: Walk): Backdrop {
  const chain: Element[] = []
  for (let node: Element | null = el; node !== null; node = node.parentElement) chain.push(node)

  let candidates = ['#ffffff']
  let over: Over = 'colour'

  // Outermost first: the ground is behind everything and everything paints onto it.
  for (let i = chain.length - 1; i >= 0; i--) {
    const node = chain[i]
    if (node === undefined) continue
    const style = getComputedStyle(node)
    // An element's own opacity applies to its own background, so it belongs here
    // and not in the ink. Everything outside it has already been folded in.
    const outside = opacityFrom(chain, i)
    if (outside === 0) continue

    const image = style.backgroundImage
    if (image !== 'none' && image !== '') {
      const stops = gradientStops(image)
      if (stops.length > 0) {
        over = 'gradient'
        candidates = stops
          .flatMap((stop) => candidates.map((base) => blend(hexOf(stop), outside, base)))
          .slice(0, MAX_CANDIDATES)
        continue
      }
      // A photograph or an SVG. There is no arithmetic that gets a ratio out of
      // it, and saying so in the output is worth more than an absence.
      over = 'image'
      walk.notices.push({
        kind: 'image-backdrop',
        where: walk.where,
        detail: `text sits over ${image.slice(0, 60)} — no ratio can be computed`,
      })
      continue
    }

    const colour = parseComputed(style.backgroundColor)
    if (colour === null || colour[3] === 0) continue
    candidates = candidates.map((base) => blend(hexOf(colour), outside, base))
  }

  return { colour: candidates[0] ?? '#ffffff', candidates, over }
}

/** The product of every opacity from `chain[i]` outward to the root. */
function opacityFrom(chain: Element[], i: number): number {
  let value = 1
  for (let j = i; j < chain.length; j++) {
    const node = chain[j]
    if (node !== undefined) value *= Number(getComputedStyle(node).opacity)
  }
  return value
}

/** The product of every opacity between this element and the root, inclusive. */
function opacityThrough(el: Element): number {
  let value = 1
  for (let node: Element | null = el; node !== null; node = node.parentElement) {
    value *= Number(getComputedStyle(node).opacity)
  }
  return value
}

/**
 * The colour stops of a gradient, in the order they are written.
 *
 * Only the colours — positions, angles and interpolation hints are all dropped on
 * purpose, because what this feeds is a bound rather than a rendering.
 */
function gradientStops(image: string): Rgba[] {
  if (!/gradient\(/.test(image)) return []
  const inner = image.slice(image.indexOf('(') + 1, image.lastIndexOf(')'))
  const found: Rgba[] = []
  // Colour functions first so their commas are consumed before the split, then
  // the plain tokens that are left.
  const functional = inner.match(/(?:rgba?|hsla?|oklch|oklab|lab|lch|color)\([^)]*\)/g) ?? []
  const rest = inner.replace(/(?:rgba?|hsla?|oklch|oklab|lab|lch|color)\([^)]*\)/g, ' ')
  const words = rest.split(/[\s,]+/).filter((w) => /^#|^[a-z]{3,}$/i.test(w))
  for (const token of [...functional, ...words]) {
    const parsed = parseComputed(token)
    if (parsed !== null && parsed[3] > 0) found.push(parsed)
  }
  return found
}

/* ------------------------------------------------------------------------- *
 * Clipping, occlusion, geometry
 * ------------------------------------------------------------------------- */

/**
 * Whether this text does not fit, and whether the design said it meant that.
 *
 * Measured on the nearest ancestor whose overflow is not `visible`, because that
 * is the only element that scrolls and therefore the only one where `scrollWidth`
 * against `clientWidth` means anything.
 *
 * The `+ 1` is load-bearing rather than defensive: Chromium rounds `scrollWidth`,
 * and fractional layout leaves a phantom pixel on a large fraction of elements.
 * Without it this is the rule Siteimprove shipped and then withdrew as too strict.
 *
 * **Intent comes from the CSS, so no manifest field is needed.** The spec for this
 * command reasoned that a design scaffold is the one place intent is declared and
 * left room for a declared `expect` to separate deliberate truncation from a bug.
 * It turns out not to be necessary here: a design that wrote `text-overflow:
 * ellipsis` has said so already, and a design that wrote plain `overflow: hidden`
 * has not. Reporting the kind rather than a boolean lets the caller flag only the
 * last one.
 */
function clippingOf(el: Element): Clipped | null {
  const container = scrollParent(el)
  if (container === null) return null
  const style = getComputedStyle(container)

  const overX = container.scrollWidth - container.clientWidth
  const overY = container.scrollHeight - container.clientHeight
  const axis = overX > 1 ? 'x' : overY > 1 ? 'y' : null
  if (axis === null) return null

  const clamp = style.getPropertyValue('-webkit-line-clamp') || style.getPropertyValue('line-clamp')
  const scrolls = /auto|scroll/.test(`${style.overflowX} ${style.overflowY}`)
  const kind =
    style.textOverflow === 'ellipsis'
      ? 'ellipsis'
      : clamp !== '' && clamp !== 'none'
        ? 'clamp'
        : scrolls
          ? 'scroll'
          : 'hidden'

  return { axis, by: axis === 'x' ? overX : overY, kind }
}

function scrollParent(el: Element): Element | null {
  for (let node: Element | null = el; node !== null; node = node.parentElement) {
    const style = getComputedStyle(node)
    if (`${style.overflowX}${style.overflowY}`.replace(/visible/g, '') !== '') return node
  }
  return null
}

/**
 * Whether something is painted over this text.
 *
 * This is the class an accessibility snapshot provably cannot reach: flipping an
 * overlapping banner's `z-index` from 99 to −1 leaves an a11y snapshot
 * byte-identical, because geometry makes it computable *that* two boxes intersect
 * and never *which one a person sees*. A hit test respects stacking, so being
 * inside the page gets this for free.
 *
 * Four details, each answering a way the obvious version is wrong:
 *
 * - **`Range` rects, not the element's box.** Testing an element's centre against
 *   itself hits a child constantly. A point inside the glyphs does not.
 * - **One rect per line box.** A banner covering only the second of three lines is
 *   invisible to a single-centre test.
 * - **`elementsFromPoint`, plural.** A modal scrim or a decorative overlay with a
 *   transparent background is returned by the hit test and occludes nothing a
 *   person can see; descending past anything that does not paint is what stops
 *   that being a false positive on every text node beneath it.
 * - **Off-viewport points return null silently**, which reads as occluded. They
 *   are reported as `offscreen` instead of guessed at.
 */
function occlusionOf(
  el: Element,
  rects: DOMRect[],
  walk: Walk,
  where: string,
): { by: string; lines: string } | null {
  const total = Math.min(rects.length, MAX_RECTS)
  let covered = 0
  let by = ''

  for (const rect of rects.slice(0, MAX_RECTS)) {
    if (!inViewport(rect)) continue
    const x = rect.left + rect.width / 2
    const y = rect.top + rect.height / 2
    for (const hit of document.elementsFromPoint(x, y)) {
      if (hit === el || el.contains(hit) || hit.contains(el)) break
      if (!paints(hit)) continue
      covered++
      by = describeElement(hit)
      break
    }
  }

  if (covered === 0) return null
  walk.notices.push({
    kind: 'occluded',
    where,
    detail: `${by} is painted over ${covered} of ${total} line${total === 1 ? '' : 's'}`,
  })
  return { by, lines: `${covered}/${total}` }
}

/** Does this element put anything on screen, or is it only catching clicks? */
function paints(el: Element): boolean {
  const style = getComputedStyle(el)
  if (Number(style.opacity) === 0 || style.visibility === 'hidden') return false
  if (style.backgroundImage !== 'none' && style.backgroundImage !== '') return true
  const colour = parseComputed(style.backgroundColor)
  return colour !== null && colour[3] > 0
}

const inViewport = (r: DOMRect): boolean =>
  r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight

/**
 * An element in a few characters — `button[submit]`, `div.row`, `span`.
 *
 * Exported as `describeElement` because `app/lib/controls.ts` already exports a
 * `describe` about designs, and a file importing both would have to rename one of
 * them at every call site.
 */
export function describeElement(el: Element): string {
  const tag = el.localName
  const tagged = el.getAttribute('data-atelier')
  if (tagged !== null) return `${tag}[${tagged}]`
  const first = el.classList[0]
  return first === undefined ? tag : `${tag}.${first}`
}

/**
 * The rectangle a region is measured by and measured against.
 *
 * For a specimen paper this is the **content** box, not the border box, and the
 * difference is the harness talking. `AllSpecimens` draws each cell at half its
 * declared padding so the set reads as a set, so a widget that declared 260px
 * comes back as 284 unless that is taken off — which would be reporting the
 * chrome's margin as the design's width, the same error as walking the caption.
 *
 * A tagged region keeps its border box, because there the padding belongs to
 * whoever wrote the tag.
 */
export function originOf(el: Element, style: CSSStyleDeclaration): DOMRect {
  const rect = el.getBoundingClientRect()

  if (el.hasAttribute('data-atelier-specimen')) {
    const left = Number.parseFloat(style.paddingLeft)
    const top = Number.parseFloat(style.paddingTop)
    const right = Number.parseFloat(style.paddingRight)
    const bottom = Number.parseFloat(style.paddingBottom)
    return new DOMRect(
      rect.left + left,
      rect.top + top,
      rect.width - left - right,
      rect.height - top - bottom,
    )
  }

  // Otherwise the mount, which the CLI has already sized to the design's own
  // frame — see `layOut` in `src/cli/read.ts`. A widget measured in a window
  // nobody narrowed reports the viewport's width rather than its own.
  return rect
}

/** Relative to the specimen, never the viewport — see `rootsOf`. */
export const boxOf = (r: DOMRect, origin: DOMRect): Box => ({
  x: round2(r.left - origin.left),
  y: round2(r.top - origin.top),
  width: round2(r.width),
  height: round2(r.height),
})

/* ------------------------------------------------------------------------- *
 * The census
 * ------------------------------------------------------------------------- */

/**
 * How many distinct type sizes, colours, radii and spacings a design actually
 * uses.
 *
 * Real design discipline, and the only route to it here: the shipped design
 * linters all measure this on *stylesheets*, and designs in atelier are
 * inline-styled JSX, so a stylesheet linter sees nothing whatsoever. The rendered
 * DOM is not the cheaper way to ask, it is the only way.
 *
 * Tallies rather than a count, because **the outlier is the finding**. A single
 * `13px` among a design's 12, 14 and 16 is the thing to look at, and `distinct: 4`
 * hides exactly that.
 *
 * Two collection rules do most of the work of making this signal rather than
 * noise, and both are easy to get wrong: type size and colour are read only from
 * elements that own real text, since otherwise every wrapper in the tree
 * contributes an inherited 16px; and a border colour counts only where the
 * matching border has width, since otherwise every element reports its `color`
 * four times over.
 */
function censusOf(roots: Element[]): Census {
  const axes: Record<string, Map<string, number>> = {
    type: new Map(),
    weight: new Map(),
    family: new Map(),
    ink: new Map(),
    fill: new Map(),
    radius: new Map(),
    spacing: new Map(),
    shadow: new Map(),
  }
  const add = (axis: string, value: string | null): void => {
    if (value === null || value === '') return
    const bucket = axes[axis]
    if (bucket !== undefined) bucket.set(value, (bucket.get(value) ?? 0) + 1)
  }

  for (const root of roots) {
    for (const el of [root, ...root.querySelectorAll('*')]) tallyOne(el, add)
  }

  const census: Census = {}
  for (const [axis, bucket] of Object.entries(axes)) {
    census[axis] = [...bucket]
      .map(([value, count]) => ({ value, count }))
      .toSorted((a, b) => b.count - a.count || a.value.localeCompare(b.value))
  }
  return census
}

type Add = (axis: string, value: string | null) => void

function tallyOne(el: Element, add: Add): void {
  const style = getComputedStyle(el)
  if (style.display === 'none' || style.visibility === 'hidden') return

  // Type and colour only where there is real text. Otherwise every wrapper in the
  // tree contributes an inherited 16px and the tally describes the DOM's shape
  // rather than the design's decisions.
  if (ownsText(el)) {
    add('type', `${round2(Number.parseFloat(style.fontSize))}px`)
    add('weight', style.fontWeight)
    // The face that is *painting*, not the head of the declared stack. Counting
    // what was asked for would report a design as using two families when one of
    // them was never installed and everything fell through to the same fallback —
    // which is the sprawl question answered backwards.
    add('family', paintedFamily(style).toLowerCase())
    const ink = parseComputed(style.color)
    add('ink', ink === null ? null : hexOf(ink))
  }

  const fill = parseComputed(style.backgroundColor)
  if (fill !== null && fill[3] > 0) add('fill', hexOf(fill))
  if (style.backgroundImage !== 'none') add('fill', style.backgroundImage.slice(0, 40))
  if (style.boxShadow !== 'none') add('shadow', style.boxShadow.slice(0, 40))

  // Border colour only where the border has width — otherwise every element
  // reports its `color` four times over and the axis says nothing at all.
  for (const side of ['top', 'right', 'bottom', 'left']) {
    if (Number.parseFloat(style.getPropertyValue(`border-${side}-width`)) > 0) {
      const edge = parseComputed(style.getPropertyValue(`border-${side}-color`))
      add('border', edge === null ? null : hexOf(edge))
    }
  }

  for (const corner of RADII) {
    const value = style.getPropertyValue(corner)
    if (value !== '0px' && value !== '') add('radius', value)
  }
  for (const edge of SPACING) {
    if (isLength(style.getPropertyValue(edge))) add('spacing', style.getPropertyValue(edge))
  }
}

const RADII = [
  'border-top-left-radius',
  'border-top-right-radius',
  'border-bottom-right-radius',
  'border-bottom-left-radius',
]

const SPACING = [
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'row-gap',
  'column-gap',
]

function ownsText(el: Element): boolean {
  for (const node of el.childNodes) {
    if (node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim() !== '') return true
  }
  return false
}

/* ------------------------------------------------------------------------- *
 * Small readers
 * ------------------------------------------------------------------------- */

const round2 = (n: number): number => Math.round(n * 100) / 100

/** `16px 24px` where the four sides collapse, the full four where they do not. */
function shorthand(style: CSSStyleDeclaration, property: string): string | null {
  const sides = ['top', 'right', 'bottom', 'left'].map((side) =>
    style.getPropertyValue(`${property}-${side}`),
  )
  if (sides.every((side) => side === '0px')) return null
  const [top, right, bottom, left] = sides
  if (top === bottom && right === left) return top === right ? `${top}` : `${top} ${right}`
  return sides.join(' ')
}

/**
 * A length that is actually there. `normal` is what the gap longhands report off
 * a box that is neither flex nor grid, and there is no computed `gap` shorthand
 * to read instead of them.
 */
const isLength = (value: string): boolean => value !== '' && value !== 'normal' && value !== '0px'

function gapOf(style: CSSStyleDeclaration): string | null {
  const row = style.rowGap
  const column = style.columnGap
  if (!isLength(row) && !isLength(column)) return null
  return row === column ? row : `${row} ${column}`
}

function radiusOf(style: CSSStyleDeclaration): string | null {
  const corners = RADII.map((corner) => style.getPropertyValue(corner))
  if (corners.every((corner) => corner === '0px' || corner === '')) return null
  const [first] = corners
  return corners.every((corner) => corner === first) ? (first ?? null) : corners.join(' ')
}

/**
 * Which family in the stack is actually drawing, rather than which were asked for.
 *
 * `getComputedStyle().fontFamily` hands back the whole declared list and never
 * says which one won, so `--css font-family` on its own cannot answer the question
 * it is most often asked for. That question is not hypothetical:
 * `notes/2026-07/chrome-typeface.md` records a silent font fallback that "the
 * review loop cannot see" — a design asks for a face nobody has installed, gets
 * something else, and every other signal says it worked.
 *
 * Measured rather than asked, because `document.fonts.check()` answers true for a
 * family that is not installed — system fallback counts as available, which makes
 * it useless for exactly this. Rendering a string that varies a lot between faces
 * and comparing its width against the generics is the technique that works.
 *
 * The honest caveat: a family metrically identical to its fallback is
 * indistinguishable this way, and a metric-compatible clone is precisely the case
 * where nobody minds. Reported as `?` rather than guessed when nothing separates.
 */
function paintedFamily(style: CSSStyleDeclaration): string {
  const families = style.fontFamily
    .split(',')
    .map((f) => f.trim().replace(/^["']|["']$/g, ''))
    .filter((f) => f !== '')

  const generic = widthIn('__atelier_no_such_family__')
  for (const family of families) {
    if (GENERIC.has(family.toLowerCase())) return family
    if (widthIn(family) !== generic) return family
  }
  return families.length === 0 ? '?' : `? — none of ${families.join(', ')} measured as installed`
}

/** A fixed string set in one family, for comparison against the same in another. */
function widthIn(family: string): number {
  if (ctx === undefined) ctx = document.createElement('canvas').getContext('2d')
  if (ctx === null) return 0
  ctx.font = `72px "${family}", monospace`
  // Wide coverage of shapes that differ between faces — a string of one letter
  // measures the same in a great many of them.
  return ctx.measureText('mmmliWQ@1234567890').width
}

const GENERIC = new Set([
  'serif',
  'sans-serif',
  'monospace',
  'cursive',
  'fantasy',
  'system-ui',
  'ui-monospace',
  'ui-serif',
  'ui-sans-serif',
  'ui-rounded',
])

/** One context for the life of the page — this only ever measures, never draws. */
let ctx: CanvasRenderingContext2D | null | undefined

/**
 * A scope name going into a selector.
 *
 * `CSS.escape` where it exists, which is everywhere this runs; the fallback keeps
 * a quoted attribute selector well-formed rather than trying to be complete.
 */
function cssEscape(value: string): string {
  return typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
    ? CSS.escape(value)
    : value.replace(/["\\]/g, '\\$&')
}
