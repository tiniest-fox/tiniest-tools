import { useEffect, useRef, useState } from 'react'
import type { Values } from '../lib/controls'
import { frameUrl } from '../lib/frameUrl'
import { parseMessage } from '../lib/messages'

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
  /** What to call the design if it has to be reported as down. */
  label?: string
  /** `stack` is present when the frame's boundary caught it — see `atelier:error`. */
  onError?: (message: string, fatal: boolean, stack?: string) => void
}

/**
 * One design, rendered in a real iframe. The iframe is what makes viewport
 * presets meaningful — the design gets an actual viewport rather than a div that
 * merely looks narrow.
 */
export function DesignFrame({
  designId,
  specimen = null,
  values,
  width,
  height,
  scale = 1,
  grows = false,
  fits = false,
  interactive = true,
  label,
  onError,
}: Props) {
  const ref = useRef<HTMLIFrameElement>(null)
  const [ready, setReady] = useState(false)
  const [down, setDown] = useState(false)
  const [grown, setGrown] = useState<number | null>(null)
  const [grownWidth, setGrownWidth] = useState<number | null>(null)

  // A frame can announce itself before this listener is attached — on a warm
  // reload it often does. Keep the latest values in a ref and answer every
  // announcement directly, so a missed first one costs nothing.
  const latest = useRef({ values })
  latest.current = { values }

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
  }, [designId, specimen])

  useEffect(() => {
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
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [designId, onError])

  useEffect(() => {
    if (!ready || !values) return
    ref.current?.contentWindow?.postMessage({ type: 'atelier:values', designId, values }, '*')
  }, [ready, designId, values])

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
    return (
      <div className="at-frame__down" style={{ width: shown * scale, height: box * scale }}>
        {label && <b>{label}</b>}
        <span>not rendering</span>
      </div>
    )
  }

  const src = frameUrl(designId, specimen)

  return (
    <div style={{ width: shown * scale, height: box * scale, overflow: 'hidden' }}>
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
      />
    </div>
  )
}
