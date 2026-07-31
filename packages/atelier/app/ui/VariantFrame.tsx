import { useEffect, useRef, useState } from 'react'
import type { Values } from '../lib/controls'
import { parseMessage } from '../lib/messages'

type Props = {
  variantId: string
  /** Null means "keep your own defaults" — the index has no tweaks loaded to send. */
  values: Values | null
  theme: 'light' | 'dark'
  width: number
  height: number
  /** Visual scale. The iframe still lays out at `width`, so media queries fire honestly. */
  scale?: number
  interactive?: boolean
  /** What to call the design if it has to be reported as down. */
  label?: string
  onError?: (message: string, fatal: boolean) => void
}

/**
 * One variant, rendered in a real iframe. The iframe is what makes viewport
 * presets meaningful — the design gets an actual viewport rather than a div that
 * merely looks narrow.
 */
export function VariantFrame({
  variantId,
  values,
  theme,
  width,
  height,
  scale = 1,
  interactive = true,
  label,
  onError,
}: Props) {
  const ref = useRef<HTMLIFrameElement>(null)
  const [ready, setReady] = useState(false)
  const [down, setDown] = useState(false)

  // A frame can announce itself before this listener is attached — on a warm
  // reload it often does. Keep the latest values in a ref and answer every
  // announcement directly, so a missed first one costs nothing.
  const latest = useRef({ values, theme })
  latest.current = { values, theme }

  useEffect(() => {
    setReady(false)
    setDown(false)
  }, [variantId])

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (event.source !== ref.current?.contentWindow) return
      const message = parseMessage(event.data)
      if (message === null || message.type === 'atelier:theme') return
      if (message.variantId !== variantId) return

      if (message.type === 'atelier:ready') {
        setReady(true)
        // Non-null: the guard above compared this frame's own contentWindow
        // against the event's source, so there is one.
        const target = ref.current.contentWindow
        // Answering with an empty object would overwrite the frame's reconciled
        // defaults with nothing, so silence is the way to say "you decide".
        if (latest.current.values) {
          target?.postMessage(
            { type: 'atelier:values', variantId, values: latest.current.values },
            '*',
          )
        }
        target?.postMessage({ type: 'atelier:theme', theme: latest.current.theme }, '*')
      }
      if (message.type === 'atelier:error') {
        if (message.fatal) setDown(true)
        onError?.(message.message, message.fatal)
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [variantId, onError])

  useEffect(() => {
    if (!ready || !values) return
    ref.current?.contentWindow?.postMessage({ type: 'atelier:values', variantId, values }, '*')
  }, [ready, variantId, values])

  useEffect(() => {
    if (!ready) return
    ref.current?.contentWindow?.postMessage({ type: 'atelier:theme', theme }, '*')
  }, [ready, theme])

  /*
   * A stack trace is the right thing to see in focus, where you are debugging.
   * Among nine previews it reads as *atelier* being broken rather than as one
   * design being mid-edit — so away from focus, say which design and no more.
   */
  if (down && !interactive) {
    return (
      <div className="at-frame__down" style={{ width: width * scale, height: height * scale }}>
        {label && <b>{label}</b>}
        <span>not rendering</span>
      </div>
    )
  }

  return (
    <div style={{ width: width * scale, height: height * scale, overflow: 'hidden' }}>
      <iframe
        ref={ref}
        className="at-frame"
        title={variantId}
        src={`/frame.html?v=${encodeURIComponent(variantId)}&theme=${theme}`}
        // A preview is a picture. Without this, Tab walks into every frame on the
        // grid before it reaches the next thing you can actually operate.
        tabIndex={interactive ? undefined : -1}
        style={{
          width,
          height,
          transform: scale === 1 ? undefined : `scale(${scale})`,
          transformOrigin: '0 0',
          pointerEvents: interactive ? undefined : 'none',
        }}
      />
    </div>
  )
}
