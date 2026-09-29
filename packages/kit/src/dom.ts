/*
 * Measuring what a page drew, from inside it: the layer atelier's `read` and walkdown's audit
 * probe both stand on. Each asks its own questions — what contrast a line of text has, whether
 * a label is hidden under a step box — and both need the same answers underneath: whether an
 * element paints, where the text is, how opaque it is drawn, what cuts it off and what is
 * stacked over it.
 *
 * Browser-only, and it imports nothing, so a bundler, Vite in a host repository and a test's
 * script tag can all load it as it is. Checked under the DOM lib by `tsconfig.dom.json`.
 */

/**
 * The alpha of a computed colour: the last number after a `,` or a `/`, or 1. Computed
 * colours come back as `rgb()`/`rgba()` in sRGB and as `color()`, `oklch()` and the rest
 * otherwise, and every one of those writes its alpha last, after one of the two.
 */
function alphaOf(colour: string): number {
  if (colour === 'transparent') return 0
  const match = /[,/]\s*([\d.]+)(%?)\s*\)$/.exec(colour)
  const digits = match?.at(1)
  if (digits === undefined) return 1
  return match?.at(2) === '%' ? Number(digits) / 100 : Number(digits)
}

/**
 * Does this element put anything on screen, or is it only in the way of a hit test? A
 * modal scrim or a wrapper with no background is returned by `elementsFromPoint` and hides
 * nothing a person can see.
 */
export function paints(el: Element): boolean {
  const style = getComputedStyle(el)
  if (Number(style.opacity) === 0 || style.visibility === 'hidden') return false
  if (style.backgroundImage !== 'none' && style.backgroundImage !== '') return true
  return alphaOf(style.backgroundColor) > 0
}

/**
 * The text nodes under `root` a person could read: not blank, and not inside `script`,
 * `style` or `template`. Text nodes rather than elements, because a label is the unit of
 * the question and the wrappers holding it are not more things to look at; blank ones go,
 * which also drops the `&nbsp;` spacer a design uses to hold a line open.
 */
export function textNodesIn(root: Node): Text[] {
  const found: Text[] = []
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (node.textContent === null || node.textContent.trim() === '') {
        return NodeFilter.FILTER_REJECT
      }
      const tag = node.parentElement?.localName
      if (tag === undefined || tag === 'script' || tag === 'style' || tag === 'template') {
        return NodeFilter.FILTER_REJECT
      }
      return NodeFilter.FILTER_ACCEPT
    },
  })
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    if (node instanceof Text) found.push(node)
  }
  return found
}

/**
 * How opaque `el` is drawn: its own opacity times every ancestor's, up to the root, or up to
 * and not including `stop` when the question is how it is drawn within that.
 */
export function opacityThrough(el: Element, stop: Element | null = null): number {
  let value = 1
  for (let at: Element | null = el; at !== null && at !== stop; at = at.parentElement) {
    value *= Number(getComputedStyle(at).opacity)
  }
  return value
}

export const within = (r: DOMRect, x: number, y: number): boolean =>
  x >= r.left && x <= r.right && y >= r.top && y <= r.bottom

export const inViewport = (r: DOMRect): boolean =>
  r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight

/** Whether this element cuts off what overflows it, on either axis. */
export function clipsOverflow(el: Element): boolean {
  const style = getComputedStyle(el)
  return `${style.overflowX}${style.overflowY}`.replaceAll('visible', '') !== ''
}

/**
 * How an element that cuts off its content on `axis` meant it. `ellipsis` and `clamp` say so
 * in the CSS and `scroll` lets a person reach the rest; `hidden` is the one nobody asked for.
 * Intent is read off the CSS, so a design need declare nothing: one that wrote
 * `text-overflow: ellipsis` has said so already, and one that wrote `overflow: hidden` has
 * not.
 */
export function clipKind(el: Element, axis: 'x' | 'y'): 'ellipsis' | 'clamp' | 'scroll' | 'hidden' {
  const style = getComputedStyle(el)
  if (style.textOverflow === 'ellipsis') return 'ellipsis'
  const clamp = style.getPropertyValue('-webkit-line-clamp') || style.getPropertyValue('line-clamp')
  if (clamp !== '' && clamp !== 'none') return 'clamp'
  // Only the axis that overflows: `overflow-x: auto` does not let a person reach text cut
  // off at the bottom.
  const overflow = axis === 'x' ? style.overflowX : style.overflowY
  return /auto|scroll/.test(overflow) ? 'scroll' : 'hidden'
}

/**
 * What is stacked over `el` at a point, top first, as a hit test sees it: stacking decides
 * what a person sees, where two rects only say that boxes meet. Empty when `el`, something
 * inside it or something holding it is on top there, and when the point is off the
 * viewport, where a hit test returns nothing at all.
 *
 * When `el` is not in the hit test — it takes no pointer events — everything at the point
 * comes back, since nothing there says which of it is below `el`. A caller that needs `el`
 * hit turns its pointer events on first, as walkdown's probe does for its labels.
 */
export function above(el: Element, x: number, y: number): Element[] {
  const over: Element[] = []
  for (const hit of document.elementsFromPoint(x, y)) {
    if (hit === el || el.contains(hit) || hit.contains(el)) return over
    over.push(hit)
  }
  return over
}
