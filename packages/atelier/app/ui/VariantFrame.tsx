import { useEffect, useRef, useState } from 'react'
import type { Values } from '../lib/controls'

type Props = {
  variantId: string
  values: Values
  theme: 'light' | 'dark'
  width: number
  height: number
  /** Visual scale. The iframe still lays out at `width`, so media queries fire honestly. */
  scale?: number
  interactive?: boolean
  onError?: (message: string) => void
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
  onError,
}: Props) {
  const ref = useRef<HTMLIFrameElement>(null)
  const [ready, setReady] = useState(false)

  // A frame can announce itself before this listener is attached — on a warm
  // reload it often does. Keep the latest values in a ref and answer every
  // announcement directly, so a missed first one costs nothing.
  const latest = useRef({ values, theme })
  latest.current = { values, theme }

  useEffect(() => {
    setReady(false)
  }, [variantId])

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (event.source !== ref.current?.contentWindow) return
      const data = event.data
      if (!data || typeof data !== 'object') return
      if (data.type === 'atelier:ready' && data.variantId === variantId) {
        setReady(true)
        const target = ref.current?.contentWindow
        target?.postMessage({ type: 'atelier:values', variantId, values: latest.current.values }, '*')
        target?.postMessage({ type: 'atelier:theme', theme: latest.current.theme }, '*')
      }
      if (data.type === 'atelier:error' && data.variantId === variantId) onError?.(data.message)
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [variantId, onError])

  useEffect(() => {
    if (!ready) return
    ref.current?.contentWindow?.postMessage({ type: 'atelier:values', variantId, values }, '*')
  }, [ready, variantId, values])

  useEffect(() => {
    if (!ready) return
    ref.current?.contentWindow?.postMessage({ type: 'atelier:theme', theme }, '*')
  }, [ready, theme])

  return (
    <div style={{ width: width * scale, height: height * scale, overflow: 'hidden' }}>
      <iframe
        ref={ref}
        className="at-frame"
        title={variantId}
        src={`/frame.html?v=${encodeURIComponent(variantId)}&theme=${theme}`}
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
