import {
  Component,
  StrictMode,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { loaders } from 'virtual:atelier-manifest'
import { containScroll } from './lib/contain'
import { CATALOGUE } from './lib/frameUrl'
import { isObject } from '@tiniestfox/kit/json'
import {
  frameOf,
  propsOf,
  reconcile,
  specimensOf,
  writeValue,
  type Controls,
  type Meta,
  type Primitive,
  type ResolvedFrame,
  type Specimens,
  type Values,
} from './lib/controls'
import { isRelayedKey } from './lib/full'
import { parseMessage } from './lib/messages'
import { fingerprint, read, type ReadOptions } from './lib/read'
import { pinAt, placeAll, type Anchor, type PinAt, type PinRead } from './lib/pin'
import { decodeValues } from './lib/state'
import { getInjectReport } from './lib/inject'
import { fragments, settled } from './lib/remote'
import { getTweakReport, TweakContext, type TweakBinding } from './lib/tweak'
import { getWireReport } from './lib/wireReport'
import {
  checkControls,
  checkInjection,
  checkMeta,
  checkSpecimens,
  checkTags,
  checkTweaks,
  checkWire,
} from './lib/validate'
import './surface.css'
import 'virtual:atelier-css'

type Loaded = {
  /** Null when the design exports `specimens` instead. */
  Component: React.ComponentType<Record<string, unknown>> | null
  specimens: Specimens | undefined
  controls: Controls
  /** A claim about a hand-written export, same as `controls` beside it — `checkMeta` is where it gets checked. */
  meta: Meta
}

/*
 * The query string, or the fragment when there is no query string.
 *
 * `atelier export` builds this document once and hands every design frame the
 * same `blob:` URL — a blob's content is fixed at creation, so the frames cannot
 * be told apart by a query the way `/frame.html?d=…` tells them apart on the dev
 * server. A fragment is the one part of a blob URL that may differ per iframe
 * while still pointing at the same blob, so the export appends `#d=…` and this
 * reads it. Nothing else about the frame changes between the two.
 */
/**
 * This document *is* the artifact — `atelier export <design>`.
 *
 * A round's export ships the chrome and hands each frame a `blob:` URL; a
 * design's export ships this document and nothing else, because this document is
 * already the design with no gallery around it. There is no address to put a
 * query on then — the file is opened off a disk, out of an email, from wherever
 * it was put — so the export writes what the query would have said onto the
 * window before this script runs, and it is read the same way.
 *
 * Its presence is also the one thing that says *nothing is around this*, which
 * `standing` below needs: a frame in the gallery is laid out by the chrome, and
 * a frame that is the whole page has to lay itself out.
 */
const standalone = (window as { __atelierStandalone?: string }).__atelierStandalone ?? null

const params = new URLSearchParams(
  standalone ?? (location.search === '' ? location.hash.slice(1) : location.search),
)
/**
 * A catalogue entry rather than a design — `?cat=client/src/components/Chip`.
 *
 * It keys everything else the same way a design id does, because to every handshake,
 * measurement and lint below it *is* the design: `loadEntry` hands back the same
 * `{ Component, controls, meta }` a design module would, so nothing downstream of the
 * load has to know which it got.
 */
const catId = params.get('cat') ?? ''
/**
 * The id every handshake uses — and for a catalogue entry it carries the `cat:` prefix,
 * because that is what the *parent* built the frame with.
 *
 * They have to be the same string. `DesignFrame` matches the ready announcement against
 * the id it passed in, so a frame announcing the bare path is a frame the parent never
 * hears from: it stays hidden, forever, with its content rendered perfectly inside it.
 */
const designId = params.get('d') ?? (catId === '' ? '' : CATALOGUE + catId)
/*
 * Which specimen this frame is showing, for a design that produces several.
 *
 * Absent means *all of them*, stacked with their names — which is what the
 * round grid, the index thumb and `atelier shot` want, and is why none of
 * those had to learn anything about specimens. The bench is the one surface that
 * asks for them one at a time, because it is the one that gives each its own
 * page of paper.
 */
const specimenKey = params.get('i')
// Before anything mounts: the scroll this stops is one a design makes as it does.
if (params.has('preview')) containScroll()
const seedParam = params.get('s')
const initialFromUrl = seedParam === null ? null : decodeValues(seedParam)

/**
 * `fatal` says whether anything is still on screen. A render or import error
 * leaves the frame showing a stack; an error from a click handler leaves the
 * design standing, so the index must not swap a working preview for a
 * placeholder over one broken button.
 */
function report(message: string, fatal: boolean, stack?: string) {
  parent.postMessage({ type: 'atelier:error', designId, message, fatal, stack }, '*')
  /*
   * Parked on the window as well, because `atelier shot` cannot see this any
   * other way: Playwright's `pageerror` never fires for an error a boundary
   * caught, so a design that renders nothing but a stack trace would otherwise
   * be photographed and reported as a success.
   */
  const win = window as { __atelierErrors?: string[] }
  ;(win.__atelierErrors ??= []).push(fatal ? `not rendering — ${message}` : `threw — ${message}`)
}

const styles = {
  font: '12px/1.6 ui-monospace, SFMono-Regular, Menlo, monospace',
  color: '#b91c1c',
  background: '#fef2f2',
} as const

/*
 * Error boundaries see render, not the rest of the component's life — a design
 * that throws from an effect, a timer or a click handler would otherwise fail
 * with nothing said anywhere. Registered before React mounts so the load itself
 * is covered.
 */
window.addEventListener('error', (event) => {
  // `event.error` is `any` and is not always an Error — a `throw 'nope'` in a
  // design arrives here as a string, and `event.message` is what the browser
  // wrote down about it either way.
  const thrown: unknown = event.error
  report(thrown instanceof Error ? thrown.message : event.message, false)
})
window.addEventListener('unhandledrejection', (event) => {
  const reason: unknown = event.reason
  if (reason instanceof Error) report(reason.message, false)
  else report(typeof reason === 'string' ? reason : 'unhandled rejection', false)
})

class Boundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  override componentDidCatch(error: Error) {
    report(error.message, true, error.stack)
  }

  override render() {
    if (this.state.error) {
      return (
        <pre style={{ margin: 0, padding: 24, whiteSpace: 'pre-wrap', ...styles }}>
          {this.state.error.stack ?? this.state.error.message}
        </pre>
      )
    }
    return this.props.children
  }
}

/**
 * The rightmost edge anything inside the mount actually paints to.
 *
 * **A fit lays out at the full cap and is only *photographed* smaller.** The
 * first attempt sized the mount `max-content` instead, and it was wrong in a way
 * that took a picture to see: `max-content` only ever shrinks, so anything that
 * expects to be handed a width gets its content width, every internal `1fr` or
 * `flex: 1` collapses, and a panel row 316px wide in the app came out at 241 —
 * wrapping a line that does not wrap in the app. A harness that manufactures the
 * defect you are looking for is worse than one that shows you nothing.
 *
 * So nothing is resized and the measurement moves to the capture. A design that
 * paints to the cap reports the cap; a 64px mark reports 64. What it cannot do
 * is recover a width the component never had — a row whose width comes from its
 * parent has to be given that parent, which is what the proof brief means by
 * reproducing the container.
 *
 * Zero-area elements are skipped: an empty wrapper stretched by a flex parent
 * would otherwise report the cap on behalf of a design drawing nothing near it.
 */
function paintedWidth(mount: HTMLElement): number {
  const bounds = mount.getBoundingClientRect()
  let right = bounds.left
  for (const el of mount.querySelectorAll('*')) {
    const box = el.getBoundingClientRect()
    if (box.width <= 0 || box.height <= 0) continue
    if (box.right > right) right = box.right
  }
  // Clamped: overflow past the cap is content the picture would cut off anyway.
  return Math.ceil(Math.min(right - bounds.left, bounds.width)) || Math.ceil(bounds.width)
}

/**
 * Where the design sits when this document is the whole page — a standalone
 * export, and nothing else.
 *
 * **The frame decides, because the frame is the design's own claim about how wide
 * it is.** A page and a fit fill the window: a page declared no width because it
 * takes the viewport's, and a fit is measured rather than sized, so constraining
 * either would be the harness inventing a number the design refused to give. A
 * declared width is a number the design *did* give, and letting the window
 * stretch it would show something that never exists — the same failure the paper
 * in the gallery exists to prevent, arriving through an open file instead.
 *
 * So the mount takes the declared width, its padding and its ground, and centres.
 * Which is the paper, minus the caption, the rule and the shadow: those are the
 * gallery presenting a design, and this file is meant to arrive looking like the
 * design rather than like a tool's screenshot of one.
 *
 * A specimen sheet resolves to `null` here and fills, which is right for the same
 * reason `__atelierFrame` reports null for it: what is on screen is the *set*,
 * and a set is page-shaped however its members are framed.
 */
function standing(resolved: ResolvedFrame | 'fit' | null): void {
  if (resolved === null || resolved === 'fit') return
  const mount = document.getElementById('root')
  if (mount === null) return

  // Content-box, so the design is handed the width it asked for and the padding
  // sits outside it — the paper is sized this way for the same reason.
  mount.style.boxSizing = 'content-box'
  mount.style.width = `${resolved.width}px`
  mount.style.padding = `${resolved.pad}px`
  mount.style.margin = '0 auto'
  if (resolved.ground !== null) mount.style.background = resolved.ground
}

/** What both load paths hand their result to. Named so the catalogue's can live outside `Frame`. */
type Sink = {
  setLoaded: (loaded: Loaded) => void
  setValues: (update: (prev: Values) => Values) => void
  setFailure: (message: string) => void
  report: (message: string, fatal: boolean) => void
}

/**
 * A catalogue entry, loaded.
 *
 * Outside `Frame` because it is self-contained and `Frame` is already at its line budget
 * — but the shape is the point: an entry is *assembled* rather than imported, so it skips
 * the export checks a design module has to pass and arrives at `setLoaded` looking
 * identical to one.
 */
function loadCatalogue(id: string, sink: Sink): () => void {
  let cancelled = false
  // Imported here rather than at the top: only a catalogue entry needs it, and a
  // static import was a request every design frame paid for — see `app/lib/gate.ts`
  // for why a frame's own request count matters.
  import('./lib/catalogue')
    .then(({ loadEntry }) => loadEntry(id))
    .then((entry) => {
      if (cancelled) return
      const { controls } = entry
      sink.setLoaded({
        Component: entry.Component,
        specimens: undefined,
        controls,
        meta: entry.meta,
      })
      sink.setValues((prev) =>
        reconcile(controls, Object.keys(prev).length > 0 ? prev : initialFromUrl),
      )
    })
    .catch((err: Error) => {
      if (cancelled) return
      sink.setFailure(err.message)
      sink.report(err.message, true)
    })
  return () => {
    cancelled = true
  }
}

/**
 * A design module, loaded.
 *
 * The mirror of `loadCatalogue`, and pulled out for the same reason: the two paths differ
 * only in where the four things come from, so putting them side by side is what keeps the
 * catalogue from becoming a second rendering path rather than a second *source*.
 */
/**
 * The reason a design would not load, asked of the server that refused it.
 *
 * A failed dynamic import tells the importer one thing — *"Failed to fetch
 * dynamically imported module"* — and withholds the response body that says
 * why, so the useful half of the message is only ever on the other side of the
 * wire. `/__atelier/why` re-runs that module's transform and hands back what it
 * threw: the specifier that would not resolve, and where.
 *
 * Falls back to the browser's wording whenever the asking itself fails — in an
 * export, where there is no server to ask, and in a gallery that has since been
 * stopped. A design that will not render has already gone wrong once, and a
 * second error about the asking would bury the first.
 */
async function explain(id: string, fallback: string): Promise<string> {
  try {
    const answer: unknown = await fetch(`/__atelier/why?d=${encodeURIComponent(id)}`).then((res) =>
      res.ok ? res.json() : null,
    )
    if (isObject(answer) && typeof answer['reason'] === 'string') return answer['reason']
  } catch {
    // No server, or one answering something else. Say what we already knew.
  }
  return fallback
}

function loadDesign(id: string, sink: Sink): (() => void) | undefined {
  const load = loaders[id]
  if (!load) {
    /*
     * Reported as well as drawn, which every other failure here already was.
     *
     * `data-atelier-ready` is set only once a design has loaded, so a frame that
     * never got one is indistinguishable from a slow render — and this was the
     * single failure that told the CLI nothing at all. An import error goes down
     * the `report` channel and comes back as `not rendering — …`; a design the
     * manifest does not hold drew a message on screen that no command reads, so
     * `atelier check` said *did not signal ready within 15s* and left you with a
     * timeout to explain rather than an answer.
     *
     * Twice, right after a round was created, that is exactly what happened, and
     * the reason could not be recovered afterwards.
     */
    const missing = `Unknown design: ${id || '(none)'}`
    sink.setFailure(missing)
    sink.report(missing, true)
    return undefined
  }
  let cancelled = false
  load()
    .then((mod) => {
      if (cancelled) return
      const exported = mod['default'] as Loaded['Component'] | undefined
      const specimens = mod['specimens'] as Specimens | undefined
      // One or the other. A design that exports specimens *is* several
      // widgets, and a default export beside them would be a fifth nobody
      // asked for; a design with neither has nothing to render at all.
      if (typeof exported !== 'function' && specimens === undefined) {
        throw new Error(
          'design has neither a default export nor `specimens` — it needs one of them',
        )
      }
      const controls = (mod['controls'] ?? {}) as Controls
      const meta = (mod['meta'] ?? {}) as Meta
      sink.setLoaded({ Component: exported ?? null, specimens, controls, meta })
      // The parent may have answered the handshake before this import
      // resolved. Reconcile onto whatever is already here rather than
      // resetting to defaults and losing the user's tweaks.
      sink.setValues((prev: Values) =>
        reconcile(controls, Object.keys(prev).length > 0 ? prev : initialFromUrl),
      )
    })
    .catch((err: Error) => {
      if (cancelled) return
      // Shown once, with the better sentence if there is one. Setting the
      // browser's wording first and replacing it would flash one message and
      // then another for a cell nobody has looked at yet.
      void explain(id, err.message).then((reason) => {
        if (cancelled) return
        sink.setFailure(reason)
        sink.report(reason, true)
      })
    })
  return () => {
    cancelled = true
  }
}

/**
 * Pin mode, from inside the design's own document.
 *
 * **Capture on `window`, so nothing is in front of the design.** React binds its
 * handlers at the root container, which is a descendant of `window`, so a
 * capture-phase listener here runs first and `stopPropagation` means the design
 * never sees the click at all — a link does not navigate and a button does not
 * fire. That is the whole reason this is not an overlay in the chrome: an overlay
 * catches the wheel as well as the click, and a page taller than the stage then
 * cannot be scrolled while you are pinning it.
 *
 * The scroll position is reported for the same reason. A pin's point is stored in
 * the design's coordinates, so the chrome places its marker by subtracting this —
 * otherwise the marker sits on the glass while the content slides away underneath.
 *
 * Outside `Frame` because it is one job with one reason, like `hangDrivers` below,
 * and because `Frame` is at its line budget.
 */
function usePinning(pinning: boolean): void {
  useEffect(() => {
    if (!pinning || parent === window) return undefined

    const reportScroll = () => {
      parent.postMessage(
        { type: 'atelier:scrolled', designId, x: window.scrollX, y: window.scrollY },
        '*',
      )
    }

    const onClick = (event: MouseEvent) => {
      event.preventDefault()
      event.stopPropagation()
      /*
       * Through `__atelierPin` rather than calling `pinAt` here, so the resolver
       * has the manifest and specimens as they stand at the moment of the question
       * — the same reasoning as the lint getters, and the same channel a browser
       * tool reaches this page through.
       */
      const ask = (window as { __atelierPin?: (point: PinAt) => PinRead | null }).__atelierPin
      parent.postMessage(
        {
          type: 'atelier:pin',
          designId,
          pin: ask ? ask({ x: event.clientX, y: event.clientY }) : null,
        },
        '*',
      )
      // The frame may have scrolled since the last report — a pin dropped straight
      // after a scroll would otherwise be placed against a stale offset.
      reportScroll()
    }

    window.addEventListener('click', onClick, true)
    window.addEventListener('scroll', reportScroll, { passive: true })
    // Set here rather than by the chrome: the cursor over an iframe is decided by
    // the document under it, so a rule in the gallery's stylesheet cannot reach.
    const previous = document.documentElement.style.cursor
    document.documentElement.style.cursor = 'crosshair'
    reportScroll()

    return () => {
      window.removeEventListener('click', onClick, true)
      window.removeEventListener('scroll', reportScroll)
      document.documentElement.style.cursor = previous
    }
  }, [pinning])
}

/** How often a moving pointer is reported. The chrome only needs to know it has not stopped. */
const STIR_EVERY = 200

/**
 * Expanded: relay the pointer and the chrome's keys, since nothing else can.
 *
 * The design is the whole window then, so both land in this document and the chrome
 * above hears neither — see `atelier:expanded`.
 *
 * **Bubble, not capture, and that is the opposite of `usePinning` on purpose.** Pin
 * mode takes the click away from the design; this must not take anything. A design
 * that closes its own dialog on Escape, or walks its own tabs on the arrows, calls
 * `preventDefault` and the key stays its own. Typing is left alone for the same
 * reason the chrome's own listener leaves it alone.
 */
function useExpandedRelay(on: boolean): void {
  useEffect(() => {
    if (!on || parent === window) return undefined

    let last = 0
    const onMove = () => {
      const now = Date.now()
      if (now - last < STIR_EVERY) return
      last = now
      parent.postMessage({ type: 'atelier:stir', designId }, '*')
    }

    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !isRelayedKey(event.key)) return
      const target = event.target
      if (
        target instanceof HTMLElement &&
        (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable)
      ) {
        return
      }
      parent.postMessage({ type: 'atelier:key', designId, key: event.key }, '*')
    }

    // A finger moves nothing before it lands, so its tap is the only word it sends. A
    // mouse has always moved to where it clicks, and says nothing more by clicking.
    const onDown = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') onMove()
    }

    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerdown', onDown, { passive: true })
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [on])
}

/**
 * Answer the chrome's standing placement request, and again whenever anything moves.
 *
 * The request is *held* rather than answered once, and that is the whole design: a
 * knob turn reflows the design without the chrome knowing to ask again, so a marker
 * placed on the reply to a single question would be correct exactly until you touched
 * the panel. Re-answering from inside means the answer comes from where the change
 * happens.
 *
 * **Both triggers are needed and neither is redundant.** `values` in the deps covers a
 * knob commit; the `ResizeObserver` covers what moves without one — a font landing, an
 * image decoding, the viewport preset changing under it. Dropping `values` and leaning
 * on the observer alone *appears* to work, because a knob that reflows the design
 * usually resizes `#root` too and the observer fires on the way past. It is luck: a
 * knob that rearranges within an unchanged root box — a flex realignment, a colour
 * that swaps a font — commits without resizing anything, and every marker would sit
 * still while the design moved under it. Measured in a browser, so this is a repair
 * rather than a precaution.
 *
 * Cheap enough to run on every commit: one `getBoundingClientRect` per pin against a
 * handful of pins, the same order as the height measurement beside it.
 *
 * What neither trigger catches is a mutation from outside React that changes nothing
 * about the root's box. Nothing in a design does that — it is what a browser tool
 * poking at the DOM does — so it is left alone rather than answered with a
 * `MutationObserver` over the whole subtree.
 *
 * Outside `Frame` for the reason `usePinning` is: one job, one reason, and `Frame` is
 * at its line budget.
 */
function usePlacement(anchors: Anchor[], loaded: Loaded | null, values: Values): void {
  useEffect(() => {
    if (anchors.length === 0 || loaded === null || parent === window) return undefined

    const answer = () => {
      parent.postMessage(
        {
          type: 'atelier:placed',
          designId,
          placed: placeAll(anchors, {
            designId,
            meta: loaded.meta,
            specimens: loaded.specimens,
            controls: loaded.controls,
            specimenKey,
          }),
        },
        '*',
      )
    }

    answer()
    const mount = document.getElementById('root')
    if (mount === null) return undefined
    const observer = new ResizeObserver(answer)
    observer.observe(mount)
    return () => observer.disconnect()
  }, [anchors, loaded, values])
}

function Frame() {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [values, setValues] = useState<Values>({})
  /** The chrome has put this frame in pin mode — see `atelier:pinning`. */
  const [pinning, setPinning] = useState(false)
  /** The chrome has made this frame the whole window — see `atelier:expanded`. */
  const [expanded, setExpanded] = useState(false)
  /** The anchors the chrome is holding, so their boxes can be re-answered on reflow. */
  const [anchors, setAnchors] = useState<Anchor[]>([])
  /*
   * Whether this design is measured rather than sized. Read here so both the
   * measuring effect and the frame-publishing one below agree without either
   * having to look at what the other parked on `window`.
   */
  const fits = frameOf(loaded?.meta) === 'fit'

  useEffect(() => {
    if (catId !== '') return loadCatalogue(catId, { setLoaded, setValues, setFailure, report })
    return loadDesign(designId, { setLoaded, setValues, setFailure, report })
  }, [])

  /*
   * A knob the design wrote to itself — `useTweak`.
   *
   * Applied here *and* posted up, rather than posted and waited on. The local
   * write is what makes a design's own switch work with no chrome above it: a
   * frame opened directly, and `atelier shot`, which drives this page and has no
   * panel to answer. The parent's echo then arrives with the same value in it,
   * so the two agree and the second render is a no-op.
   *
   * Nothing is validated here. `useTweak` refuses a path or a value the manifest
   * cannot hold before it ever calls this, which is the only place with the
   * design's own stack under it to report against.
   */
  const write = useCallback((path: string, value: Primitive) => {
    setValues((prev) => writeValue(prev, path, value))
    if (parent !== window) parent.postMessage({ type: 'atelier:set', designId, path, value }, '*')
  }, [])

  const binding = useMemo<TweakBinding | null>(
    () => (loaded ? { controls: loaded.controls, write } : null),
    [loaded, write],
  )

  // The parent owns the knobs; this frame just renders whatever it is told.
  useEffect(() => {
    if (parent === window) return undefined

    let answered = false
    function onMessage(event: MessageEvent) {
      const message = parseMessage(event.data)
      if (message === null) return
      if (message.type === 'atelier:values' && message.designId === designId) {
        answered = true
        setValues(message.values)
      }
      if (message.type === 'atelier:pinning' && message.designId === designId) {
        setPinning(message.on)
      }
      if (message.type === 'atelier:expanded' && message.designId === designId) {
        setExpanded(message.on)
      }
      /*
       * Where these anchors are now.
       *
       * Held rather than answered-and-forgotten, because the answer goes stale on
       * its own: a knob turn reflows the design and every box moves without the
       * chrome having asked anything. Keeping the request lets the effect below
       * re-answer it whenever the document changes shape, which is the difference
       * between a marker that follows its element and one that follows it *until
       * you touch a knob*.
       */
      if (message.type === 'atelier:place' && message.designId === designId) {
        setAnchors(message.anchors)
      }
    }
    window.addEventListener('message', onMessage)

    // Keep announcing until the parent answers: whichever side mounts first, the
    // handshake completes.
    const announce = () => parent.postMessage({ type: 'atelier:ready', designId }, '*')
    announce()
    let tries = 0
    const timer = setInterval(() => {
      if (answered || ++tries > 30) clearInterval(timer)
      else announce()
    }, 100)

    return () => {
      clearInterval(timer)
      window.removeEventListener('message', onMessage)
    }
  }, [])

  usePinning(pinning)

  useExpandedRelay(expanded)

  usePlacement(anchors, loaded, values)

  /*
   * How tall this turned out, for a chrome showing it as a widget.
   *
   * A page ignores it — its height is the viewport's, and the parent never asked.
   * A widget is laid out at a width the parent handed down and grows to whatever
   * height its content needs, so the parent cannot know the box without being
   * told.
   *
   * **The mount, not `documentElement`.** The root element's `scrollHeight` never
   * reports less than the viewport it is in, so a 200px widget inside a 600px
   * iframe measures 600 — the parent sizes the iframe to that, the next
   * measurement says 600 again, and the frame never shrinks to its content. The
   * React mount is a plain block div whose height *is* its content's, so it has
   * no such floor. `scrollHeight` on it rather than a `contentRect`, because a
   * child with a bottom margin overflows the border box and the difference is a
   * clipped edge.
   *
   * Parked on `window` as well as posted, for the same reason `__atelierLint` is:
   * `atelier shot` never boots the chrome and has no way to hear a postMessage.
   */
  useEffect(() => {
    const mount = document.getElementById('root')
    if (!mount) return undefined

    const measure = () => {
      const height = mount.scrollHeight
      /*
       * A fit reports what it painted; everything else reports the width it was
       * given, which is what its consumers already assume. The walk is only paid
       * for by the mode that needs it.
       */
      const width = fits ? paintedWidth(mount) : Math.ceil(mount.getBoundingClientRect().width)
      const size = window as { __atelierSize?: number; __atelierWidth?: number }
      size.__atelierSize = height
      size.__atelierWidth = width
      if (parent !== window) {
        parent.postMessage({ type: 'atelier:size', designId, height, width }, '*')
      }
    }

    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(mount)
    return () => observer.disconnect()
  }, [loaded, values, fits])

  useEffect(() => {
    if (!loaded) return undefined
    /*
     * Signals to `atelier shot` that the design has painted with real values.
     *
     * Once nothing is in flight, and that qualifier is what makes it true: a
     * `RemoteComponent` starts its request in a layout effect, before this one
     * runs, so waiting here is waiting for its HTML. A design with none settles
     * at once and the flag lands in the same tick it always did.
     */
    void settled().then(() => document.documentElement.setAttribute('data-atelier-ready', 'true'))

    const look = () => {
      const injection = getInjectReport()
      return {
        injection,
        issues: [
          ...checkMeta(loaded.meta),
          ...checkSpecimens(loaded.specimens, loaded.controls),
          ...checkControls(loaded.controls),
          ...checkTags(loaded.controls, document),
          ...checkTweaks(loaded.controls, getTweakReport()),
          ...checkWire(loaded.controls, values, getWireReport()),
          ...checkInjection(injection),
        ],
      }
    }

    /*
     * Computed when read, not when this effect runs, and that is load-bearing.
     *
     * A rule that matched nothing is the one finding that makes a screenshot
     * actively misleading — the design looks fine, it is just the host with
     * nothing done to it — so `atelier shot` refuses to write a PNG for it and
     * reads this channel to find out. Which means a *false* miss costs the whole
     * picture, and reading at the first commit produces false misses for free:
     * a host that mounts asynchronously — a router resolving its initial route,
     * a Suspense boundary, a lazy import — has rendered none of its subtree yet,
     * so nothing has been offered to the registry and every rule looks dead.
     *
     * The frame cannot know when a host has finished mounting, and a guessed
     * delay is a race that fails on a slow machine. Answering at read time
     * removes the question: `atelier shot` asks after the design has signalled
     * ready and settled, and gets the tree as it stands then.
     *
     * The manifest and the markup are only both in hand here, which is why these
     * are parked on the window at all — it is what puts these findings in front
     * of the agent during its own review, before the user ever sees the design.
     */
    const channel = { configurable: true, enumerable: true }
    Object.defineProperty(window, '__atelierInject', { ...channel, get: () => look().injection })
    Object.defineProperty(window, '__atelierLint', { ...channel, get: () => look().issues })

    hangDrivers(designId, loaded, setValues)

    /*
     * The same reasoning one step further, for `atelier brief`. A design's
     * `meta` and `controls` are only readable by importing it, and importing it
     * from Node fails — the React the config pins is CJS and Vite's SSR runner
     * inlines it. So the browser that already imported it hands them over here.
     * Reading them from the page the viewer renders also means a brief can
     * never disagree with the gallery about what a design offers.
     */
    ;(window as { __atelierManifest?: unknown }).__atelierManifest = {
      meta: loaded.meta,
      controls: loaded.controls,
      // Names only. `atelier brief` is what an agent reads to find out what a
      // round holds, and a design that produces four widgets rather than one is
      // exactly the sort of thing it would otherwise have to open the file to
      // learn. The render functions are no use outside this document.
      specimens: loaded.specimens ? Object.keys(loaded.specimens) : null,
      /*
       * Which scopes each specimen claims, for `atelier pick --specimen`.
       *
       * `references/specimens.md` fixes the rule — one specimen's handoff is the
       * unscoped globals, plus any scope nobody claims, plus its own — and the
       * chrome already applies it in the `json` action on a caption. What was
       * missing was only the transport: names crossed this wire and `scopes` did
       * not, so the CLI could see a set had three members and never which knobs
       * belonged to which. Nothing can infer that from a render, which is why the
       * design has to declare it and why this has to carry it.
       */
      scopes: Object.fromEntries(
        Object.entries(loaded.specimens ?? {}).map(([key, specimen]) => [
          key,
          [...(specimen.scopes ?? [])],
        ]),
      ),
    }
    /*
     * The same channel again, for `atelier pick`, which writes a copy of a design
     * with its knobs replaced by the values that were settled on.
     *
     * It needs what the *component* receives, not what `saved/` records — an enum
     * stores the option's name and the design is handed whatever that name maps
     * to, and a `color` with options stores a name whose swatch was only ever for
     * the panel. `propsOf` is the one place those rules live, and it lives here,
     * so the resolution happens here too rather than as a second copy in the CLI
     * that would drift the first time an option shape changes.
     */
    ;(window as { __atelierResolve?: unknown }).__atelierResolve = (raw: unknown) =>
      propsOf(loaded.controls, reconcile(loaded.controls, isObject(raw) ? (raw as Values) : {}))
    /*
     * The resolved frame, for `atelier shot`, which has to know whether it is
     * photographing a page or a widget before it decides how big the picture is.
     *
     * Resolved here rather than in the CLI on purpose: `frameOf` lives in `app/`
     * and `src/` is forbidden from importing across that seam — the lint says so
     * in three places. Parking the answer is how the two halves already share
     * everything else that needs a browser to know it.
     */
    /*
     * The specimen's frame when one was asked for, the design's otherwise.
     *
     * Read off `specimensOf` rather than resolved here, and that is the point:
     * the chrome lays a specimen out from those cells, so anything computed
     * separately is a second answer to a question with one right one. It used to
     * be `resolveFrame(shown.frame) ?? frameOf(meta)`, which swallowed an
     * explicit `frame: 'page'` into the design's width and gave a frameless
     * specimen to `atelier shot` as a 1280×900 page while the bench drew it at
     * 360 — the same widget, two sizes, nothing said.
     *
     * `null` for the all-at-once view even on a design whose specimens are
     * widgets, and that is right: what is on screen then is the *set*, which is
     * page-shaped however its parts are framed. `atelier shot` photographing a
     * specimen sheet as a page is the correct picture of a sheet.
     */
    const cells = specimensOf(loaded.meta, loaded.specimens)
    const shown = specimenKey === null ? undefined : cells?.find((c) => c.key === specimenKey)
    const resolved =
      shown === undefined ? (loaded.specimens ? null : frameOf(loaded.meta)) : shown.frame
    ;(window as { __atelierFrame?: unknown }).__atelierFrame = resolved

    /*
     * A declared ground is painted **in this document**, not by the chrome behind
     * it, and that is what makes the gallery and the PNG agree.
     *
     * The chrome does paint it on the paper, but a paper is behind an iframe, and
     * an iframe with nothing of its own paints the UA canvas — which follows
     * `color-scheme`. So a widget declaring `ground: '#ffffff'` came out white in
     * light and *black* in dark, wherever its own markup happened not to paint:
     * the label row of a field went black while the input beside it stayed white.
     * `atelier shot` never had the bug because it already set this, which is how
     * the two disagreed.
     *
     * `var(--design-surface)` when nothing is declared — the same token the
     * chrome resolves for the paper behind this frame, so the two cannot drift.
     * Painted from here rather than by a rule in `surface.css`, because that
     * file is loaded by both documents and a `html { background }` in it would
     * repaint the gallery's own page.
     *
     * Not `transparent`, which is the obvious answer and the wrong one: an iframe
     * whose `color-scheme` differs from its embedder gets an *opaque* canvas in
     * the UA's default colour for that scheme, so a design rendered dark inside a
     * light gallery came out on black no matter how transparent everything in it
     * was. The frame has to paint the surface itself; the only question is which,
     * and `surface.css` is the one place that answers it for both documents.
     *
     * On `documentElement`, not `body`: canvas propagation starts at the root and
     * only falls through to the body when the root has nothing.
     */
    document.documentElement.style.background =
      resolved === 'fit' ? 'var(--design-surface)' : (resolved?.ground ?? 'var(--design-surface)')

    // Only when there is no chrome to do it. In the gallery the paper is what
    // gives a widget its width, and a mount that sized itself as well would be a
    // second answer to a question already answered outside this document.
    if (standalone !== null) {
      standing(resolved)
      // From the design rather than from the CLI, because the CLI cannot read it:
      // `meta` is only knowable by importing the module, and importing it from
      // Node fails — the same reason `__atelierManifest` exists. A tab reading
      // "atelier frame" is the tool's name on somebody else's desk.
      if (loaded.meta.name !== undefined) document.title = loaded.meta.name
    }

    /*
     * The gallery is told rather than asked, so it needs the second look the
     * getters above give `atelier shot` for free. Once more after a beat, and
     * only if the answer changed — which is exactly the asynchronous-host case:
     * every rule reads as dead at the first commit and alive once the host has
     * mounted, and warning about the first would train you to ignore the panel.
     */
    let said = ''
    const announce = () => {
      const { issues } = look()
      const key = issues.join('\n')
      if (key === said) return
      said = key
      if (issues.length === 0) return
      parent.postMessage({ type: 'atelier:lint', designId, issues }, '*')
      for (const issue of issues) console.warn(`atelier: ${designId} — ${issue}`)
    }

    announce()
    // Longer than the settle `atelier shot` allows, because this one is only for
    // the gallery and being late costs nothing but being early costs a false warning.
    const relook = setTimeout(announce, 250)
    // And once more when a remote fragment lands, which no timer can be tuned to.
    void settled().then(announce)
    return () => {
      clearTimeout(relook)
    }
  }, [loaded, values])

  if (failure) {
    return (
      <pre style={{ margin: 0, padding: 24, whiteSpace: 'pre-wrap', ...styles }}>{failure}</pre>
    )
  }

  if (!loaded) return null
  return (
    <TweakContext.Provider value={binding}>
      <Body loaded={loaded} values={values} />
    </TweakContext.Provider>
  )
}

/**
 * The three channels a driver uses — `atelier read` and `atelier check`.
 *
 * Split out of `Frame` because it is one job with one reason, not because the
 * function grew: these three exist for a process outside the page, where
 * everything else in that effect is the gallery talking to itself.
 *
 * Read and set at call time, like the lint getters beside them, because the DOM
 * they describe is the one standing at the moment of the question.
 */
function hangDrivers(id: string, loaded: Loaded, setValues: (next: Values) => void): void {
  /*
   * What is actually on screen, as data. A function rather than a getter, unlike
   * the lint channels, because it takes options: which scope, which specimen,
   * which extra properties.
   *
   * The walking is in `app/lib/read.ts`, not here and certainly not in the CLI:
   * `src/cli/shot.ts` says of itself that it "has no DOM and must not grow one",
   * and this is the seam that already carries everything needing a browser.
   */
  ;(window as { __atelierRead?: unknown }).__atelierRead = (options: ReadOptions = {}) =>
    read(options, {
      designId: id,
      meta: loaded.meta,
      specimens: loaded.specimens,
      controls: loaded.controls,
    })

  /*
   * Move the knobs without reloading the page.
   *
   * `?s=` is the other way to say this and it costs a navigation, an import, a
   * mount and a settle — fine for `atelier shot`, where a fresh page is wanted
   * anyway, and not fine for anything walking a design through every value it has.
   * Re-rendering with new props is what React is for.
   *
   * Through `reconcile` for the same reason the URL path is: a value the manifest
   * cannot hold must not reach the design, and defaults fill in for what was not
   * named.
   *
   * **`flushSync`, and it is the whole performance story.** React batches, so a
   * plain `setValues` leaves the DOM untouched until the next frame and a caller
   * has to wait one out before measuring. Measured on a 27-knob design that wait
   * *was* the cost — 33 ms a knob, of which the work was under one. Flushing
   * synchronously means the DOM is current when this returns, so a driver can set
   * and measure in one pass with nothing to wait for.
   */
  ;(window as { __atelierSet?: unknown }).__atelierSet = (next: Values) => {
    flushSync(() => {
      setValues(reconcile(loaded.controls, next))
    })
  }

  // Everything on screen as one number, for `atelier check` to ask whether a knob
  // moved anything at all.
  ;(window as { __atelierFingerprint?: unknown }).__atelierFingerprint = fingerprint

  /*
   * The half of `__atelierSet` that `flushSync` cannot cover.
   *
   * A `RemoteComponent` answers a knob with a request, so the DOM `__atelierSet`
   * leaves current is the one *before* the answer. `check` awaits this between
   * setting and measuring; for a design with nothing remote in it, it resolves in
   * the same tick and the sweep is as fast as it was.
   */
  ;(window as { __atelierSettle?: unknown }).__atelierSettle = settled

  // What a `RemoteComponent` has shown, for `atelier export` to carry into a file
  // that has no server to ask. Read once the flag above is set.
  ;(window as { __atelierFragments?: unknown }).__atelierFragments = fragments

  /*
   * What is at a point — the chrome's pin, and anything else driving this page.
   *
   * Hung here beside the other drivers rather than wired straight into the
   * message handler, because the chrome is not the only caller that matters:
   * `playwright-cli eval` reaches `frame.html` directly, and a pin resolved from
   * a browser tool has to be the same object the panel would have got. One
   * resolver, two callers, no second answer to compare.
   */
  ;(window as { __atelierPin?: unknown }).__atelierPin = (point: PinAt) =>
    pinAt(point, {
      designId: id,
      meta: loaded.meta,
      specimens: loaded.specimens,
      controls: loaded.controls,
      // The sheet gives each specimen its own frame, so this document's `?i=` is
      // the only thing in it that says which one — see `PinContext`.
      specimenKey,
    })
}

/**
 * What this frame is actually showing: one specimen, all of them, or the design.
 *
 * Split out of `Frame` because it is the one part that is a decision rather than
 * plumbing — everything above is handshakes, measurement and lint.
 */
function Body({ loaded, values }: { loaded: Loaded; values: Values }) {
  const { Component: Design, specimens } = loaded
  const props = propsOf(loaded.controls, values)

  if (!specimens) {
    // Non-null: `load` refuses a design that has neither, so one of the two is here.
    return <Boundary>{Design && <Design {...props} />}</Boundary>
  }

  const named = specimenKey === null ? null : specimens[specimenKey]
  if (specimenKey !== null && !named) {
    return (
      <pre style={{ margin: 0, padding: 24, whiteSpace: 'pre-wrap', ...styles }}>
        {`No specimen "${specimenKey}" — this design has ${Object.keys(specimens).join(', ')}`}
      </pre>
    )
  }

  return (
    <Boundary>
      {named ? named.render(props) : <AllSpecimens loaded={loaded} props={props} />}
    </Boundary>
  )
}

/**
 * Every specimen at once, for the surfaces that show a design rather than a
 * widget: a grid cell, the index thumb, `atelier shot`.
 *
 * Deliberately plain. This is not the bench — the bench gives each specimen its
 * own page of paper and its caption in the gallery's own faces, and it can,
 * because it is in the chrome's document. Here we are inside the design's, where
 * none of that is reachable, so the job is only to make the set legible in one
 * picture rather than to present it.
 */
function AllSpecimens({ loaded, props }: { loaded: Loaded; props: Record<string, unknown> }) {
  // The same cells the chrome lays out, so the set cannot be one size here and
  // another there — the divergence `__atelierFrame` above used to have.
  const cells = specimensOf(loaded.meta, loaded.specimens) ?? []

  return (
    <div
      style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 22, padding: 24 }}
    >
      {cells.map((cell) => {
        /*
         * Each at the width and on the ground it declared, not stretched to the
         * frame. The point of a specimen is that it has its own — showing four
         * 260px controls at 1280 would be a picture of something that never
         * exists, which is exactly the failure this whole layer removes.
         *
         * Half the declared padding, because here the papers sit on one surface
         * with a gap between them: the full margin is drawn once, by the sheet.
         */
        const render = loaded.specimens?.[cell.key]?.render
        return (
          <section key={cell.key} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span
              style={{
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                fontSize: 10,
                fontWeight: 600,
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
                opacity: 0.45,
              }}
            >
              {cell.name}
            </span>
            {/*
             * Tagged so `atelier read` can tell one specimen from another.
             *
             * A React `key` is not a DOM attribute, so without this nothing in the
             * document says which section is which — and reading the set would
             * have to either trust that DOM order matches `specimensOf` order, or
             * pay one page load per specimen. The first is the silently-wrong
             * class; the second is expensive in the one command whose whole
             * argument is that it is cheap.
             *
             * On the paper rather than the section, because the caption above it
             * is the harness talking, not the design.
             */}
            <div
              data-atelier-specimen={cell.key}
              style={{
                boxSizing: 'content-box',
                width: cell.frame.width,
                padding: cell.frame.pad / 2,
                ...(cell.frame.ground ? { background: cell.frame.ground } : {}),
              }}
            >
              {render?.(props)}
            </div>
          </section>
        )
      })}
    </div>
  )
}

/*
 * Two documents wearing one name, told apart by the address.
 *
 * `?declare=<ids>` is the reader: it imports the designs it was given, posts what
 * each one declares, and mounts nothing. `app/lib/declare.ts` has the argument for
 * why that work is not done in the chrome. Everything else is a frame drawing one
 * design, which is what this file otherwise is.
 *
 * Sharing the document is what keeps it free: `atelier export` builds exactly two
 * entries and hands this one out as a single blob, so a reader of its own would be
 * a third build and a second blob for a page with nothing on it.
 */
if (!params.has('declare')) {
  /*
   * The design is asked for now, before React has rendered the frame that will import
   * it, so its module and `atelier.ts` behind it arrive while the frame is still
   * starting. On a crowded view every frame shares one thread, and waiting for the
   * first render put a busy turn of it between the runtime arriving and the design
   * being fetched. `loadDesign` imports the same module and so gets this one; its
   * failure is reported there, and only there.
   */
  void loaders[designId]?.().catch(() => undefined)
  const root = document.getElementById('root')
  if (!root) throw new Error('frame.html has no #root to render into')

  createRoot(root).render(
    <StrictMode>
      <Frame />
    </StrictMode>,
  )
} else {
  // Imported only here, for the same reason `loadCatalogue` imports its loader: a
  // frame drawing a design never reads declarations.
  void import('./lib/declare').then(({ declareAll, declaring }) =>
    declareAll(declaring(params) ?? []),
  )
}
