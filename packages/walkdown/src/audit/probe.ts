import type { DefectKind, Found } from './defects.ts'

/*
 * The audit's probe: it runs inside a built page, not in Node, and measures what the page
 * drew. `pnpm bundle` bundles it into `dist/page/audit.js`, which `audit` injects into the
 * page it opened; `tsconfig.page.json` checks it under the browser's lib. It never ships
 * inside a built page, so every page stays the size it was.
 *
 * Two methods, taken from atelier's `read` (`app/lib/read.ts`). Whether something is
 * *hidden* is a hit test, `elementsFromPoint`, because stacking decides what a person sees
 * and two rects only say that boxes meet. Whether text *fits* is measured on `Range` rects,
 * because an element's box is not where its glyphs are.
 */

declare global {
  interface Window {
    walkdownAudit?: {
      readonly probe: (root: string) => Found[]
      readonly maps: (root: string) => number
      readonly showMap: (root: string, index: number) => void
      readonly probeMap: (root: string, index: number) => Found[]
      readonly showFigure: (root: string, index: number) => void
      readonly figureBox: (root: string, index: number) => FigureBox | null
    }
  }
}

/**
 * A figure as a screenshot takes it: the part of it inside the window it scrolls in, and
 * how tall it is whole. A drawer is fixed to the viewport, so what is past its foot is the
 * page beneath it, not more of the figure.
 */
interface FigureBox {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  readonly whole: number
}

function figureBox(figure: Element): FigureBox | null {
  const r = figure.getBoundingClientRect()
  const scroller = figure.closest('[data-scroll-root]')?.getBoundingClientRect()
  const top = Math.max(r.top, scroller?.top ?? 0)
  const bottom = Math.min(r.bottom, scroller?.bottom ?? window.innerHeight)
  if (bottom <= top || r.width === 0) return null
  return { x: r.left, y: top, width: r.width, height: bottom - top, whole: r.height }
}

function rootOf(selector: string): Element {
  const root = document.querySelector(selector)
  if (root === null) throw new Error(`audit: nothing on the page matches ${selector}`)
  return root
}

/** The `index`th match, or undefined past the last: the DOM's own `item` claims it never is. */
const nth = (root: Element, selector: string, index: number): Element | undefined =>
  [...root.querySelectorAll(selector)].at(index)

function figureOf(el: Element, root: Element): number | null {
  const figure = el.closest('[data-figure]')
  if (figure === null || !root.contains(figure)) return null
  return [...root.querySelectorAll('[data-figure]')].indexOf(figure)
}

const found = (kind: DefectKind, el: Element, root: Element, detail: string): Found => ({
  kind,
  figure: figureOf(el, root),
  detail,
})

const short = (text: string): string => {
  const one = text.replaceAll(/\s+/g, ' ').trim()
  return one.length > 48 ? `${one.slice(0, 47)}…` : one
}

/** Does this element put anything on screen, or is it only in the way of a hit test? */
function paints(el: Element): boolean {
  const style = getComputedStyle(el)
  if (Number(style.opacity) === 0 || style.visibility === 'hidden') return false
  if (style.backgroundImage !== 'none') return true
  const bg = style.backgroundColor
  return bg !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(bg)
}

const inside = (r: DOMRect, x: number, y: number): boolean =>
  x >= r.left && x <= r.right && y >= r.top && y <= r.bottom

/**
 * The step box painted over `self` at a point, or null when `self` is on top there or
 * something else is. A point off the viewport or outside the map's window says nothing:
 * the map pans, so what it clips is not hidden.
 */
function stationOver(self: Element, window: DOMRect, x: number, y: number): Element | null {
  if (!inside(window, x, y)) return null
  for (const hit of document.elementsFromPoint(x, y)) {
    if (hit === self || self.contains(hit)) return null
    const station = hit.closest('[data-station]')
    if (station !== null) return station
    if (paints(hit)) return null
  }
  return null
}

/**
 * Hit-tests `self` over `points` with pointer events on, since the labels and the SVG are
 * drawn with them off and a hit test skips what takes no pointer events.
 */
function stationsOver(
  self: HTMLElement | SVGElement,
  points: readonly DOMPoint[],
  events: string,
): Map<string, number> {
  const map = self.closest('[data-map]')
  const over = new Map<string, number>()
  if (map === null) return over
  const window = map.getBoundingClientRect()
  const was = self.style.pointerEvents
  self.style.pointerEvents = events
  for (const p of points) {
    const id = stationOver(self, window, p.x, p.y)?.getAttribute('data-station')
    if (id !== undefined && id !== null) over.set(id, (over.get(id) ?? 0) + 1)
  }
  self.style.pointerEvents = was
  return over
}

const hopName = (el: Element): string =>
  `${el.getAttribute('data-from') ?? '?'} → ${el.getAttribute('data-to') ?? '?'}`

function hiddenLabels(map: Element, root: Element): Found[] {
  return [...map.querySelectorAll<HTMLElement>('[data-hop-label]')].flatMap((label) => {
    const r = label.getBoundingClientRect()
    const cx = r.left + r.width / 2
    const cy = r.top + r.height / 2
    const points = [
      new DOMPoint(cx, cy),
      new DOMPoint(r.left + 2, cy),
      new DOMPoint(r.right - 2, cy),
    ]
    return [...stationsOver(label, points, 'auto')].map(([station, n]) =>
      found(
        'hidden-label',
        label,
        root,
        `the label "${short(label.textContent)}" on ${hopName(label)} is under step ${station} (${n} of ${points.length} points)`,
      ),
    )
  })
}

/** Points along a path in page coordinates, `step` apart, leaving its two ends alone. */
function along(path: SVGPathElement, step: number, margin: number): DOMPoint[] {
  const ctm = path.getScreenCTM()
  if (ctm === null) return []
  const length = path.getTotalLength()
  const out: DOMPoint[] = []
  for (let t = margin; t <= length - margin; t += step) {
    const p = path.getPointAtLength(t)
    out.push(new DOMPoint(p.x, p.y).matrixTransform(ctm))
  }
  return out
}

function hiddenEdges(map: Element, root: Element): Found[] {
  return [...map.querySelectorAll<SVGPathElement>('path[data-hop]')].flatMap((path) => {
    // The ends touch their own boxes' edges by design; 8px keeps the arrowhead out too.
    const points = along(path, 3, 8)
    return [...stationsOver(path, points, 'stroke')].map(([station, n]) =>
      found(
        'hidden-edge',
        path,
        root,
        `the hop ${hopName(path)} runs behind step ${station} for about ${n * 3}px`,
      ),
    )
  })
}

/** How opaque an element is drawn, its own opacity times each ancestor's up to `top`. */
function opacityIn(el: Element, top: Element): number {
  let o = 1
  for (let at: Element | null = el; at !== null && at !== top; at = at.parentElement) {
    o *= Number(getComputedStyle(at).opacity)
  }
  return o
}

/**
 * A hop's wire drawn through a fainter hop's label, as a lens draws a lit wire through a
 * label it fades: the label then reads as naming the wire. Where the label is drawn as
 * strongly as the wire, its ground covers the wire, as on the bar a fork's labels share,
 * and it is not reported. A hop runs under its own label by design. The test is
 * geometric: a faded label lets the wire through, so a hit test finds the label.
 */
function crossedLabels(map: Element, root: Element): Found[] {
  const paths = [...map.querySelectorAll<SVGPathElement>('path[data-hop]')]
  return [...map.querySelectorAll<HTMLElement>('[data-hop-label]')].flatMap((label) => {
    const r = label.getBoundingClientRect()
    const faint = opacityIn(label, map)
    // A pixel in from each edge, so a wire running along the label's box does not count.
    const within = (p: DOMPoint) =>
      p.x > r.left + 1 && p.x < r.right - 1 && p.y > r.top + 1 && p.y < r.bottom - 1
    // A hop may be drawn twice, once under the other for the open stage, and is named once.
    const crossing = new Set(
      paths
        .filter((path) => hopName(path) !== hopName(label) && opacityIn(path, map) > faint)
        .filter((path) => along(path, 2, 0).some(within))
        .map(hopName),
    )
    return [...crossing].map((hop) =>
      found(
        'crossed-label',
        label,
        root,
        `the hop ${hop} runs through the fainter label "${short(label.textContent)}" on ${hopName(label)}`,
      ),
    )
  })
}

/**
 * Arrowheads drawn within an arrowhead of each other. Only a hop carrying a marker draws
 * one: the map draws a join's head on one of its hops and leaves the rest bare, so
 * comparing where every hop ends would report each correct join.
 */
function stackedArrowheads(map: Element, root: Element): Found[] {
  const ends = [...map.querySelectorAll<SVGPathElement>('path[data-hop]')].flatMap((path) => {
    if (getComputedStyle(path).markerEnd === 'none') return []
    const ctm = path.getScreenCTM()
    if (ctm === null) return []
    const p = path.getPointAtLength(path.getTotalLength())
    return [{ path, at: new DOMPoint(p.x, p.y).matrixTransform(ctm) }]
  })
  const out: Found[] = []
  ends.forEach((a, i) => {
    for (const b of ends.slice(i + 1)) {
      // An arrowhead is 7 units of a 1px stroke, as `Wires` draws its markers.
      if (Math.hypot(a.at.x - b.at.x, a.at.y - b.at.y) >= 7) continue
      out.push(
        found(
          'stacked-arrowheads',
          a.path,
          root,
          `${hopName(a.path)} and ${hopName(b.path)} draw their arrowheads on the same spot`,
        ),
      )
    }
  })
  return out
}

/** Backticks, bold and links, as a figure's own text would show them unrendered. */
const MARKDOWN = [/`[^`\n]+`/, /\*\*[^*\n]+\*\*/, /\[[^\]\n]+\]\([^)\s]+\)/]

function textNodes(root: Node): Text[] {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const out: Text[] = []
  for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) {
    if (n instanceof Text) out.push(n)
  }
  return out
}

function literalMarkdown(root: Element): Found[] {
  return [...root.querySelectorAll('[data-figure]')].flatMap((figure) =>
    textNodes(figure).flatMap((text) => {
      const parent = text.parentElement
      // Code is shown as written, and a before-after draws its source's own punctuation.
      if (parent === null || parent.closest('pre, code, [data-figure-side]') !== null) return []
      const hit = MARKDOWN.map((re) => re.exec(text.data)?.[0]).find((m) => m !== undefined)
      if (hit === undefined) return []
      return [found('literal-markdown', parent, root, `"${short(hit)}" in "${short(text.data)}"`)]
    }),
  )
}

function emptyHeaders(root: Element): Found[] {
  return [...root.querySelectorAll('thead tr')].flatMap((row) => {
    const empty = [...row.children].every((cell) => cell.textContent.trim() === '')
    if (!empty || row.getBoundingClientRect().height === 0) return []
    return [found('empty-header', row, root, `a header row of ${row.children.length} empty cells`)]
  })
}

/** How many rows a run of text is drawn on: its rects' tops, clustered. */
function rowsOf(range: Range): number {
  const rects = range.getClientRects()
  const tops: number[] = []
  for (let i = 0; i < rects.length; i++) {
    const r = rects.item(i)
    if (r !== null && r.width > 0) tops.push(r.top)
  }
  tops.sort((a, b) => a - b)
  // Inline code sits a pixel or two off its line's top; a new row is a line-height down.
  return tops.filter((t, i) => i === 0 || t - (tops[i - 1] ?? t) > 6).length
}

/** Each line of an element's text, as a range: the text split at every newline. */
function lineRanges(el: Element): { text: string; range: Range }[] {
  const lines: { text: string; range: Range }[] = []
  let current: { text: string; range: Range } | null = null
  for (const node of textNodes(el)) {
    let start = 0
    for (const piece of node.data.split('\n')) {
      if (current === null) {
        current = { text: '', range: document.createRange() }
        current.range.setStart(node, start)
      }
      current.text += piece
      current.range.setEnd(node, start + piece.length)
      start += piece.length + 1
      if (start <= node.data.length) {
        lines.push(current)
        current = null
      }
    }
  }
  if (current !== null) lines.push(current)
  return lines
}

function wrappedCode(root: Element): Found[] {
  const blocks = [...root.querySelectorAll('pre, [data-figure-side] > *')]
  return blocks.flatMap((block) =>
    lineRanges(block).flatMap(({ text, range }, i) => {
      const rows = rowsOf(range)
      if (rows < 2) return []
      const which = block.closest('[data-figure-side]')?.getAttribute('data-figure-side')
      const where = which ?? `line ${i + 1}`
      return [
        found('wrapped-code', block, root, `${where} wraps onto ${rows} rows: "${short(text)}"`),
      ]
    }),
  )
}

/** How a container that cuts text off meant it, or null when it does not cut it off. */
function clipOf(container: Element, text: DOMRect): 'meant' | 'hidden' | null {
  const style = getComputedStyle(container)
  if (`${style.overflowX}${style.overflowY}`.replaceAll('visible', '') === '') return null
  const box = container.getBoundingClientRect()
  const x = text.left < box.left - 1 || text.right > box.right + 1
  const y = text.top < box.top - 1 || text.bottom > box.bottom + 1
  if (!x && !y) return null
  const clamp = style.getPropertyValue('-webkit-line-clamp')
  const scrolls = /auto|scroll/.test(x ? style.overflowX : style.overflowY)
  // A map window pans, an ellipsis and a clamp say so, and a scroller scrolls.
  const meant =
    container.hasAttribute('data-map') ||
    style.textOverflow === 'ellipsis' ||
    (clamp !== '' && clamp !== 'none') ||
    scrolls
  return meant ? 'meant' : 'hidden'
}

function clippedText(root: Element): Found[] {
  const owners = new Set(
    textNodes(root)
      .filter((t) => t.data.trim() !== '')
      .flatMap((t) => (t.parentElement === null ? [] : [t.parentElement])),
  )
  return [...owners].flatMap((el) => {
    const range = document.createRange()
    range.selectNodeContents(el)
    const text = range.getBoundingClientRect()
    if (text.width === 0 && text.height === 0) return []
    for (let c: Element | null = el; c !== null && c !== root.parentElement; c = c.parentElement) {
      const clip = clipOf(c, text)
      if (clip === 'meant') return []
      if (clip === 'hidden') {
        return [found('clipped-text', el, root, `"${short(el.textContent)}" is cut off`)]
      }
    }
    return []
  })
}

window.walkdownAudit = {
  probe: (selector) => {
    const root = rootOf(selector)
    return [
      ...literalMarkdown(root),
      ...emptyHeaders(root),
      ...wrappedCode(root),
      ...clippedText(root),
    ]
  },
  maps: (selector) => rootOf(selector).querySelectorAll('[data-map]').length,
  // A hit test sees only the viewport, so a map is scrolled into it, and left to glide to
  // the step now being read, before it is probed.
  showMap: (selector, index) => {
    nth(rootOf(selector), '[data-map]', index)?.scrollIntoView({ block: 'start' })
  },
  showFigure: (selector, index) => {
    nth(rootOf(selector), '[data-figure]', index)?.scrollIntoView({ block: 'start' })
  },
  figureBox: (selector, index) => {
    const figure = nth(rootOf(selector), '[data-figure]', index)
    return figure === undefined ? null : figureBox(figure)
  },
  probeMap: (selector, index) => {
    const root = rootOf(selector)
    const map = nth(root, '[data-map]', index)
    if (map === undefined) return []
    return [
      ...hiddenLabels(map, root),
      ...hiddenEdges(map, root),
      ...crossedLabels(map, root),
      ...stackedArrowheads(map, root),
    ]
  },
}
