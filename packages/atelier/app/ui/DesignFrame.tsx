import { useEffect, useRef, useState } from 'react'
import type { Picture } from 'virtual:atelier-manifest'
import type { Values } from '../lib/controls'
import { frameUrl } from '../lib/frameUrl'
import { useGate, type Gate } from '../lib/gate'
import { parseMessage } from '../lib/messages'
import type { Anchor, Placed, PinRead } from '../lib/pin'
import { Icon } from '@tiniestfox/kit/ui/icons'
import { unbuilt, useDesignBuild, type RoundBuild } from '../lib/built'
import { usePicture } from '../lib/pictures'
import { Placeholder, Stamp, StandIn, whereOf } from './Built'

type Props = {
  designId: string
  /**
   * Which specimen of the design to render. Null renders the design — which for
   * one that produces several means all of them at once.
   */
  specimen?: string | null
  /** Null means "keep your own defaults" — the index has no tweaks loaded to send. */
  values: Values | null
  width: number
  /**
   * The box to lay out in — for a page. A widget is laid out at `width` and at
   * whatever height it reports, so this is its *floor* rather than its height:
   * something has to be on screen for the first paint, before the frame has had
   * a chance to measure itself and say.
   */
  height: number
  /** Visual scale. The iframe still lays out at `width`, so media queries fire honestly. */
  scale?: number
  /**
   * A widget grows to fit its content instead of filling the box.
   *
   * The width still comes from the caller, because the design declared it — see
   * `frameOf`. Only the height is the frame's to report, and until it does the
   * `height` prop stands in.
   */
  grows?: boolean
  /**
   * A fit shrinks to its content on *both* axes, where `grows` is height alone.
   *
   * `width` stays the cap and the iframe still lays out at it, so `max-width`
   * inside resolves against a real viewport and media queries fire honestly.
   * Only the visible box narrows — the content sits at the left of that
   * viewport, so trimming the right is exactly the empty part.
   */
  fits?: boolean
  interactive?: boolean
  /**
   * Pin mode: the frame catches its own clicks and reports what they landed on.
   *
   * Passed down rather than acted on here. The chrome cannot hit-test into an
   * iframe and must not put a sheet in front of one — see `atelier:pinning` for
   * why the overlay this used to draw was the wrong mechanism. All this side does
   * is say the word and draw the markers.
   *
   * It is a *mode* rather than the invisible affordance `IDEAS.md` wanted, because
   * a design's own handlers cannot otherwise be told apart from a pin. Looking at
   * the design cleanly stays the product, so nothing is drawn at all when it is off.
   */
  pinning?: boolean
  /**
   * This frame is the expanded view, so it relays the pointer and the chrome's keys.
   *
   * Said to the frame rather than listened for here, like `pinning` and for its
   * reason: the chrome cannot hear a pointer or a key inside an iframe. What comes
   * back is not this component's to read — `main.tsx` listens for it, because it
   * means the same thing whichever frame on an expanded sheet sent it.
   */
  expanded?: boolean
  /** A point was pinned. Null when it landed on nothing — see `pinAt`. */
  onPin?: (pin: PinRead | null) => void
  /**
   * Markers to draw, given as *anchors* rather than as coordinates.
   *
   * The chrome no longer knows where a pin belongs. It knows which element the pin
   * was left on, asks the frame where that element is now, and draws the answer —
   * so a marker follows its element through a re-render, a knob turn that reflows
   * the design, and a scroll, none of which a stored coordinate survives. When the
   * frame cannot find the element the answer is `null`, and null is the orphan: the
   * marker is not drawn, and the panel is what says why.
   *
   * Each carries the pass's own key rather than being identified by its position
   * in the array: two pins can land on the same element, and a list keyed by index
   * would have React reuse the wrong marker when one in the middle is dropped.
   */
  pins?: ReadonlyArray<{ key: string; anchor: Anchor }>
  /** Which of them could not be found. The chrome shows the reason; this just stops drawing. */
  onOrphans?: (keys: string[]) => void
  /**
   * Load only near the screen, and in turn — for a view that holds many frames.
   *
   * Left out, the frame loads at once, which is right for one alone on the stage.
   * Set, it waits; `app/lib/gate.ts` says what each value does once it has loaded
   * and scrolls away. The box is drawn at the frame's size while it waits, so the
   * layout is the same before and after.
   */
  gate?: Gate
  /** A picture that has been standing where this is now drawn, to stay until it has drawn. */
  standIn?: Picture | null
  /** What to call the design if it has to be reported as down. */
  label?: string
  /** `stack` is present when the frame's boundary caught it — see `atelier:error`. */
  onError?: (message: string, fatal: boolean, stack?: string) => void
}

/**
 * One design, rendered in a real iframe. The iframe is what makes viewport
 * presets meaningful — the design gets an actual viewport rather than a div that
 * merely looks narrow.
 *
 * In a built gallery whose round has no build to draw from, the design's picture or its
 * name stands in its place, and no frame is loaded: it could only report a design the gallery
 * does not hold yet. It mounts once the round's first build lands, and the picture stays over
 * it until it has drawn.
 */
export function DesignFrame(props: Props) {
  const build = useDesignBuild(props.designId)
  const picture = usePicture(props.designId)
  /** The picture that stood in, which goes on standing though a newer one may be taken. */
  const stood = useRef(props.standIn ? { designId: props.designId, of: props.standIn } : null)
  if (build === null || !unbuilt(build.state)) {
    // Focus hands one frame each design in turn, and a picture stands only for its own.
    const standIn = stood.current?.designId === props.designId ? stood.current.of : null
    return <LiveFrame {...props} build={build} standIn={standIn} />
  }
  const { designId, specimen = null, label, width, height, scale = 1, interactive = true } = props
  // A picture is of the whole design, so it cannot stand for one of its specimens.
  stood.current = specimen === null && picture !== null ? { designId, of: picture } : null
  return (
    <Placeholder
      build={build}
      name={label ?? designId.slice(designId.lastIndexOf('/') + 1)}
      where={whereOf(interactive, width * scale)}
      picture={stood.current}
      // A widget's height is a floor of a pixel until it reports; a placeholder needs room.
      style={{ width: width * scale, height: Math.max(height, 160) * scale }}
    />
  )
}

/** The frame itself, stamped when its round's newest build is not what it draws. */
function LiveFrame({
  build,
  standIn,
  designId,
  specimen = null,
  values,
  width,
  height,
  scale = 1,
  grows = false,
  fits = false,
  interactive = true,
  pinning = false,
  expanded = false,
  onPin,
  pins,
  onOrphans,
  gate,
  label,
  onError,
}: Props & { build: RoundBuild | null; standIn: Picture | null }) {
  const ref = useRef<HTMLIFrameElement>(null)
  const [holder, setHolder] = useState<HTMLDivElement | null>(null)
  const { open, loaded } = useGate(gate, holder)
  const [ready, setReady] = useState(false)
  const [down, setDown] = useState(false)
  const [grown, setGrown] = useState<number | null>(null)
  const [grownWidth, setGrownWidth] = useState<number | null>(null)

  // A frame can announce itself before this listener is attached — on a warm
  // reload it often does. Keep the latest values in a ref and answer every
  // announcement directly, so a missed first one costs nothing.
  //
  // `onPin` rides along for a different reason: the caller passes a closure over
  // its own pin list, so a fresh one arrives on every render, and putting it in
  // the effect's deps would tear down and rebuild the message listener each time.
  const latest = useRef({ values, onPin, onOrphans, pins })
  latest.current = { values, onPin, onOrphans, pins }

  /** Where the frame last said each anchor was, positionally against `pins`. */
  const [placed, setPlaced] = useState<Placed[]>([])

  /** How far the design has scrolled inside this frame, as it last reported. */
  const [scrolled, setScrolled] = useState({ x: 0, y: 0 })

  /*
   * Both, because the `src` is built from both. Two specimens of one design post
   * the same `designId`, and what keeps their messages apart is the
   * `event.source` check below rather than the id — which is why that guard has
   * to stay even though it looks redundant beside the id comparison.
   */
  useEffect(() => {
    setReady(false)
    setDown(false)
    // A measurement belongs to what reported it. Keeping it across a swap would
    // draw the next widget in the last one's box until it answered.
    setGrown(null)
    setGrownWidth(null)
    // Same reasoning as the measurement above: a scroll offset belongs to the
    // document that reported it, and keeping one across a swap would place the
    // next design's markers against the last one's scroll until it said otherwise.
    setScrolled({ x: 0, y: 0 })
    // Placements belong to the document that answered them. Keeping them across a
    // swap would draw the next design's markers at the last one's boxes.
    setPlaced([])
  }, [designId, specimen])

  useEffect(() => {
    // A gated frame not yet loaded has nothing to hear from, and a crowded view holds a
    // few hundred of them: each listening anyway made every message a frame sent cost a
    // few hundred calls, and that was most of what a library spent settling.
    if (!open) return undefined
    function onMessage(event: MessageEvent) {
      if (event.source !== ref.current?.contentWindow) return
      const message = parseMessage(event.data)
      if (message === null) return
      if (message.designId !== designId) return

      if (message.type === 'atelier:ready') {
        setReady(true)
        // Non-null: the guard above compared this frame's own contentWindow
        // against the event's source, so there is one.
        const target = ref.current.contentWindow
        // Answering with an empty object would overwrite the frame's reconciled
        // defaults with nothing, so silence is the way to say "you decide".
        if (latest.current.values) {
          target?.postMessage(
            { type: 'atelier:values', designId, values: latest.current.values },
            '*',
          )
        }
      }
      if (message.type === 'atelier:error') {
        if (message.fatal) setDown(true)
        onError?.(message.message, message.fatal, message.stack)
      }
      // Recorded whether or not this frame grows: `grows` can change between
      // screens for the same design, and a height already in hand means the
      // widget draws at its own size on the first frame rather than at the floor.
      if (message.type === 'atelier:size') {
        setGrown(message.height)
        if (message.width > 0) setGrownWidth(message.width)
      }
      if (message.type === 'atelier:pin') latest.current.onPin?.(message.pin)
      if (message.type === 'atelier:scrolled') setScrolled({ x: message.x, y: message.y })
      if (message.type === 'atelier:placed') {
        setPlaced(message.placed)
        const gone = (latest.current.pins ?? [])
          .filter((_, i) => message.placed[i] === null)
          .map((pin) => pin.key)
        latest.current.onOrphans?.(gone)
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [designId, onError, open])

  // A frame unloaded off screen comes back a new document, which has to announce
  // itself again before anything is sent to it. Its measurements stay: they are
  // what holds its box at size while it is gone.
  useEffect(() => {
    if (!open) setReady(false)
  }, [open])

  useEffect(() => {
    if (!ready || !values) return
    ref.current?.contentWindow?.postMessage({ type: 'atelier:values', designId, values }, '*')
  }, [ready, designId, values])

  /*
   * Hand the frame the anchors to place, and re-hand them when the set changes.
   *
   * The frame holds the request rather than answering once, so this is the only
   * time the chrome has to speak: everything after — a knob turn, a reflow, a font
   * landing — is re-answered from inside, where the change actually happens.
   */
  useEffect(() => {
    if (!ready) return
    ref.current?.contentWindow?.postMessage(
      { type: 'atelier:place', designId, anchors: (pins ?? []).map((pin) => pin.anchor) },
      '*',
    )
  }, [ready, designId, pins])

  /*
   * Tell the frame whether it is catching clicks.
   *
   * On `ready` as well as on `pinning`, because a frame that reloads — a design
   * file saved mid-pass — comes back knowing nothing about the mode it was in.
   */
  useEffect(() => {
    if (!ready) return
    ref.current?.contentWindow?.postMessage({ type: 'atelier:pinning', designId, on: pinning }, '*')
  }, [ready, designId, pinning])

  // On `ready` as well, for the reason above: a frame that reloads forgets the mode.
  useEffect(() => {
    if (!ready) return
    ref.current?.contentWindow?.postMessage(
      { type: 'atelier:expanded', designId, on: expanded },
      '*',
    )
  }, [ready, designId, expanded])

  /*
   * A stack trace is the right thing to see in focus, where you are debugging.
   * Among nine previews it reads as *atelier* being broken rather than as one
   * design being mid-edit — so away from focus, say which design and no more.
   */
  /*
   * A widget stands at the height it reported; a page fills the box it was given.
   * Until the first report the floor stands in, so there is something on screen
   * for the first paint rather than a collapsed frame that reads as a failure.
   */
  /*
   * A fit has not been measured yet, so nothing about its size is known.
   *
   * The obvious placeholder is the cap, and it is the wrong one: a fit lays out
   * at the full viewport, so the first paint would be a full-width, full-height
   * design that snaps to a fraction of itself a frame later. That flash reads as
   * the page loading twice.
   *
   * A collapsed box instead, which is the opposite of the floor a widget gets —
   * a widget's floor exists so an unmeasured frame is not mistaken for a failure,
   * and that reasoning depends on the floor being roughly right. Here it would be
   * wrong by the width of the screen, and appearing at the correct size beats
   * shrinking into it.
   *
   * Nothing stays collapsed: the frame document measures its mount on every
   * commit, including the one that renders a caught error, so every state of it
   * reports a size.
   */
  const unmeasured = fits && grownWidth === null
  const box = unmeasured ? 0 : grows ? Math.max(grown ?? height, 1) : height
  // Clamped to the cap, never above it — overflow past it is content the picture
  // would cut off anyway.
  const shown = fits ? Math.min(grownWidth ?? 0, width) : width

  if (down && !interactive) {
    return <Down holder={setHolder} label={label} width={shown * scale} height={box * scale} />
  }

  const src = frameUrl(designId, specimen, !interactive)
  // One that broke has a reason to show, which the picture would cover.
  const standing = ready || down ? null : standIn

  return (
    <div
      ref={setHolder}
      className={build === null ? undefined : 'at-built-stale'}
      style={{
        width: shown * scale,
        height: box * scale,
        overflow: 'hidden',
        // Only when there is something to place. A stacking context around every
        // frame on the grid would be paid for by nine cards to serve a mode none
        // of them is in.
        position:
          pinning || pins?.length || build !== null || standing !== null ? 'relative' : undefined,
      }}
    >
      {build !== null && (
        <Stamp build={build} where={whereOf(interactive, grows ? 0 : shown * scale)} />
      )}
      {open && (
        <iframe
          /*
           * The frame's identity *is* its address, so a new address is a new
           * element.
           *
           * Without this, switching designs inside focus reuses one iframe and
           * only mutates `src` — which reloads it on the dev server, where the
           * design id is a query parameter, and does nothing at all in an export,
           * where it is a fragment on a shared blob URL. A fragment-only change is
           * a same-document navigation: the browser scrolls to an anchor and stops.
           * So the tab strip moved its highlight, the URL and the title updated,
           * and the design on screen stayed the design you had left.
           *
           * Keyed here rather than at the call sites because it is this component's
           * promise to keep, and the grid only escaped the bug by accident — it
           * mounts one of these per card, so its frames were never reused.
           */
          key={src}
          ref={ref}
          className="at-frame"
          title={designId}
          src={src}
          // A preview is a picture. Without this, Tab walks into every frame on the
          // grid before it reaches the next thing you can actually operate.
          tabIndex={interactive ? undefined : -1}
          style={{
            width,
            /*
             * The *iframe's* box, which is not the wrapper's while a fit is still
             * unmeasured: the wrapper is collapsed so nothing is on screen, and
             * the iframe keeps a real viewport so the design has somewhere to lay
             * out and something to measure. Collapsing both would leave the mount
             * with no height, no report, and a frame stuck at zero forever.
             */
            height: unmeasured ? height : box,
            transform: scale === 1 ? undefined : `scale(${scale})`,
            transformOrigin: '0 0',
            pointerEvents: interactive ? undefined : 'none',
          }}
          // The document and its static imports are in, so its turn passes on.
          onLoad={loaded}
        />
      )}

      <StandIn designId={designId} of={standing} where={whereOf(interactive, shown * scale)} />

      {open && pins && <Markers pins={pins} placed={placed} scrolled={scrolled} scale={scale} />}
    </div>
  )
}

/** A picture of a design that is not rendering, at the size the frame would have been. */
function Down({
  holder,
  label,
  width,
  height,
}: {
  holder: (element: HTMLDivElement | null) => void
  label: string | undefined
  width: number
  height: number
}) {
  return (
    <div ref={holder} className="at-frame__down" style={{ width, height }}>
      {label && <b>{label}</b>}
      <span>not rendering</span>
    </div>
  )
}

/**
 * The markers already dropped.
 *
 * Outside any pinning guard, so a pass stays visible while you go back to
 * looking — they are the record of where you have been, and having them
 * vanish with the mode would make the mode the only place the pass exists.
 * `pointer-events: none` in the stylesheet: a marker is a drawing, and it
 * must not be what receives a click aimed at the design under it.
 */
function Markers({
  pins,
  placed,
  scrolled,
  scale,
}: {
  pins: ReadonlyArray<{ key: string; anchor: Anchor }>
  placed: Placed[]
  scrolled: { x: number; y: number }
  scale: number
}) {
  /*
   * A pin's stored point into a place on the glass.
   *
   * Two terms and both are needed. The **scroll** because the point is in the
   * design's coordinates and the design moves under the frame; the **scale**
   * because the iframe lays out at `width` and is only visually shrunk by
   * `transform`, so a design pixel is `scale` screen pixels. Markers are drawn as
   * siblings of the iframe rather than inside the transformed box, which is what
   * keeps them the same size at every zoom — a marker that scaled with the design
   * would be a speck at Fit, which is the zoom a whole page is usually looked at.
   */
  const place = (at: { x: number; y: number }) => ({
    left: (at.x - scrolled.x) * scale,
    top: (at.y - scrolled.y) * scale,
  })

  return pins.map((pin, i) => {
    // Not yet answered, or answered `null` — either way there is nothing
    // truthful to draw. An orphan's absence is the point rather than a gap:
    // the design no longer contains what this pointed at.
    const found = placed[i]
    if (!found) return null
    return (
      <span className="at-pin__mark" key={pin.key} style={place(found.at)}>
        <Icon name="pin" size={16} />
      </span>
    )
  })
}
