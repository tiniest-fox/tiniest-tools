import { useEffect, useRef, useState } from 'react'

/**
 * Measure an element as it resizes.
 *
 * Previews are scaled from a fixed 1280px layout to whatever width they are
 * given, and working that width out arithmetically means the calculation has to
 * know about column counts, hairline widths and padding — three things that
 * change independently. Measuring is exact and stays correct.
 */
export function useElementSize<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })

  useEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  return [ref, size] as const
}
