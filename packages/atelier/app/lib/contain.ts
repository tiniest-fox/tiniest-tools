/**
 * Keep a preview's scrolling inside its own document.
 *
 * **A same-origin frame's `scrollIntoView` does not stop at the frame.** Chromium
 * carries it on to every scrollable ancestor of the iframe in the chrome, so a design
 * that brings something into view as it mounts — the kit's tab strip and stillroom's
 * bench both do — scrolls the index or the round grid to wherever its card sits,
 * seconds after load, once that frame gets round to mounting. `focus()` does the same
 * unless told `preventScroll`.
 *
 * The designs are right to call it, and a design cannot know it is a thumbnail, so the
 * frame answers for them: in a preview the two calls keep their meaning inside the
 * design and lose their reach out of it. Not for a frame you operate — in focus, a
 * scroll reaching the chrome is the design behaving as it would in its app.
 */
export function containScroll(): void {
  Element.prototype.scrollIntoView = function (
    this: Element,
    arg?: boolean | ScrollIntoViewOptions,
  ) {
    reveal(this, typeof arg === 'object' ? arg : arg === false ? ALIGN_END : {})
  }

  for (const proto of [HTMLElement.prototype, SVGElement.prototype]) {
    // Taken as a value and applied, never called off the prototype: the wrapper below
    // replaces that very property, so the native one is reachable only from here.
    const focus: unknown = Reflect.get(proto, 'focus')
    if (typeof focus !== 'function') continue
    proto.focus = function (this: HTMLElement | SVGElement, options?: FocusOptions) {
      Reflect.apply(focus, this, [{ ...options, preventScroll: true }])
      // Native focus reveals as `nearest` does, so that is what stands in for it.
      if (options?.preventScroll !== true) reveal(this, { block: 'nearest', inline: 'nearest' })
    }
  }
}

type Edge = ScrollLogicalPosition

/** What `scrollIntoView(false)` means. */
const ALIGN_END: ScrollIntoViewOptions = { block: 'end', inline: 'nearest' }

/**
 * How far a view has to move to show `[near, far]` at `edge` — the spec's alignment,
 * along one axis. `nearest` moves the least it can, and not at all for something
 * already in view or larger than the view on both sides.
 */
function shift(edge: Edge, near: number, far: number, from: number, to: number): number {
  if (edge === 'start') return near - from
  if (edge === 'end') return far - to
  if (edge === 'center') return (near + far - from - to) / 2
  if (near >= from && far <= to) return 0
  if (near < from && far > to) return 0
  return near < from ? near - from : Math.min(far - to, near - from)
}

/**
 * `scrollIntoView` with the walk stopping at this document's viewport.
 *
 * Innermost first, re-measuring at each step, because scrolling a container moves
 * everything inside it — which is the order the browser's own takes.
 */
function reveal(el: Element, options: ScrollIntoViewOptions): void {
  const block = options.block ?? 'start'
  const inline = options.inline ?? 'nearest'
  const behavior = options.behavior ?? 'auto'
  const root = document.scrollingElement ?? document.documentElement

  for (let box = el.parentElement; box !== null; box = box.parentElement) {
    // The viewport is the last step below, measured as the window rather than as an
    // element's box.
    if (box === root || box === document.body) continue
    if (!scrolls(box)) continue
    const rect = el.getBoundingClientRect()
    const view = box.getBoundingClientRect()
    const top = view.top + box.clientTop
    const left = view.left + box.clientLeft
    box.scrollBy({
      top: shift(block, rect.top, rect.bottom, top, top + box.clientHeight),
      left: shift(inline, rect.left, rect.right, left, left + box.clientWidth),
      behavior,
    })
  }

  const rect = el.getBoundingClientRect()
  window.scrollBy({
    top: shift(block, rect.top, rect.bottom, 0, document.documentElement.clientHeight),
    left: shift(inline, rect.left, rect.right, 0, document.documentElement.clientWidth),
    behavior,
  })
}

/** A box the browser would scroll: overflow it may scroll, and more content than room. */
function scrolls(box: Element): boolean {
  const style = getComputedStyle(box)
  const y = style.overflowY !== 'visible' && style.overflowY !== 'clip'
  const x = style.overflowX !== 'visible' && style.overflowX !== 'clip'
  return (y && box.scrollHeight > box.clientHeight) || (x && box.scrollWidth > box.clientWidth)
}
