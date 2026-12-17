// # The mount gate
//
// When a design frame on a crowded view is allowed to load.
//
// Every frame is a whole document: its own copy of the module graph, its own
// requests, its own Vite socket. A view that mounted all of them at once — the
// library, a large round, a long specimen sheet — paid for every one up front,
// which is tens of thousands of requests on a library of a few hundred designs
// and enough to make a hosted dev server fall over. So a gated frame waits until
// it is near the screen, and then waits for a turn: only a few load at a time,
// nearest the top of the page first, and one that scrolls away before its turn
// gives its place up.
//
// Each frame still keeps its own live-reload connection. Routing reload through
// the chrome was ruled out: gating alone brings the sockets down to what is on
// screen, without touching how an edit reaches a frame.

import { useEffect, useRef, useState } from 'react'

/**
 * What a gated frame does once it has loaded and then leaves the screen.
 *
 * `unload` gives the frame up and loads it again when it comes back. That is the
 * library's thumbnails: nothing is held in one, so unloading costs nothing and
 * keeps the number of live frames to what the screen shows. `keep` leaves it
 * loaded for good, which is a round's cells and a specimen sheet's papers — a
 * person is working in those, and a frame reloaded under them loses its state.
 */
export type Gate = 'keep' | 'unload'

/** How many gated frames may be loading at once, across the whole page. */
const LIMIT = 8

/** How far beyond the scroller's edge a frame counts as near enough to start. */
const MARGIN = '80px 0px'

// ## The queue
//
// One count of frames loading, shared by every gated frame on the page, and the
// frames waiting for a turn.

/** One gated frame, as the queue holds it. */
type Entry = {
  el: Element
  gate: Gate
  /** Waiting for its turn, loading in it, or loaded. */
  state: 'waiting' | 'loading' | 'open'
  set: (open: boolean) => void
  observer: IntersectionObserver
}

let loading = 0
const waiting = new Set<Entry>()

/**
 * Hand the free turns to the waiting frames nearest the top of the page.
 *
 * Document order rather than the order they asked in, because an observer reports
 * a screenful of frames in one batch and in no promised order — and the frames at
 * the top are the ones a person is looking at first.
 */
function pump(): void {
  if (loading >= LIMIT || waiting.size === 0) return
  const next = [...waiting].toSorted((a, b) =>
    a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
  )
  for (const entry of next) {
    if (loading >= LIMIT) break
    waiting.delete(entry)
    entry.state = 'loading'
    loading += 1
    entry.set(true)
  }
}

/** Give a turn back, if this frame held one. */
function release(entry: Entry): void {
  if (entry.state !== 'loading') return
  loading -= 1
  entry.state = 'open'
  pump()
}

/** What the observer said about one frame. */
function moved(entry: Entry, near: boolean): void {
  if (entry.state === 'waiting') {
    if (near) waiting.add(entry)
    else waiting.delete(entry)
    pump()
    return
  }
  if (near || entry.gate === 'keep') return
  // Leaving mid-load gives the turn up too: it was spent on nothing anyone sees.
  if (entry.state === 'loading') loading -= 1
  entry.state = 'waiting'
  entry.set(false)
  pump()
}

// ## Observers
//
// One per scroller, because a margin is only honoured on the observer's own root.

/**
 * The element a frame scrolls inside, or null for the page itself.
 *
 * Found rather than passed, because the chrome scrolls its canvas rather than the
 * window. An observer rooted at the viewport would still see a frame scroll into
 * the canvas, since intersection is clipped by every scrolling ancestor — but its
 * margin would extend the viewport and not the canvas, so nothing would start
 * loading until it was already on screen.
 */
function scrollerOf(el: Element): Element | null {
  for (let at = el.parentElement; at !== null; at = at.parentElement) {
    const { overflowY } = getComputedStyle(at)
    if (overflowY === 'auto' || overflowY === 'scroll') return at
  }
  return null
}

const observers = new Map<Element | null, IntersectionObserver>()
const entries = new WeakMap<Element, Entry>()

/** The observer for a scroller, made the first time a frame in it asks. */
function observerFor(root: Element | null): IntersectionObserver {
  const found = observers.get(root)
  if (found) return found
  const observer = new IntersectionObserver(
    (changes) => {
      for (const change of changes) {
        const entry = entries.get(change.target)
        if (entry) moved(entry, change.isIntersecting)
      }
    },
    { root, rootMargin: MARGIN },
  )
  observers.set(root, observer)
  return observer
}

// ## The hook

/**
 * Whether a gated frame may load now, and how it says it has.
 *
 * `gate` undefined is a frame on its own — the stage, an expanded specimen — which
 * loads at once and never waits: there is nothing to queue it behind. `node` is
 * the box the frame will fill, observed before there is any frame in it; holding
 * that box at the frame's own size is the caller's part, so nothing moves when
 * the frame arrives. `loaded` is to be called when the frame's document has
 * loaded, and gives its turn to the next.
 */
export function useGate(
  gate: Gate | undefined,
  node: Element | null,
): { open: boolean; loaded: () => void } {
  const [open, setOpen] = useState(gate === undefined)
  const [entry, setEntry] = useState<Entry | null>(null)
  // Read only to seed a new entry, so a change to it must not make one: the
  // entry is what changed it.
  const wasOpen = useRef(open)
  wasOpen.current = open

  useEffect(() => {
    if (gate === undefined) {
      setOpen(true)
      return undefined
    }
    if (node === null) return undefined
    const observer = observerFor(scrollerOf(node))
    const made: Entry = {
      el: node,
      gate,
      // A frame already open stays open when its box is swapped — a thumbnail
      // turning into its "not rendering" placard is the same frame.
      state: wasOpen.current ? 'open' : 'waiting',
      set: setOpen,
      observer,
    }
    entries.set(node, made)
    setEntry(made)
    // A frame open for good has nothing left to watch for.
    if (!(made.state === 'open' && gate === 'keep')) observer.observe(node)
    return () => {
      observer.unobserve(node)
      entries.delete(node)
      waiting.delete(made)
      if (made.state === 'loading') {
        loading -= 1
        made.state = 'open'
        pump()
      }
    }
  }, [gate, node])

  return {
    open,
    loaded: () => {
      if (entry === null) return
      release(entry)
      if (entry.gate === 'keep') entry.observer.unobserve(entry.el)
    },
  }
}
