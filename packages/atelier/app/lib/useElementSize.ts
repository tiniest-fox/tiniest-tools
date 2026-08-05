import { useEffect, useState } from 'react'

/**
 * Measure an element as it resizes.
 *
 * Previews are scaled from a fixed 1280px layout to whatever width they are
 * given, and working that width out arithmetically means the calculation has to
 * know about column counts, hairline widths and padding — three things that
 * change independently. Measuring is exact and stays correct.
 *
 * A callback ref rather than a ref object, because one measurement often gates
 * the rendering of the next thing to measure: a block is only drawn once its
 * container's width is known, so it is not in the tree on the render that would
 * have attached the observer. Holding the node in state re-runs the effect when
 * it arrives, instead of measuring `null` once and reporting zero forever.
 */
export function useElementSize<T extends HTMLElement>() {
  const [node, setNode] = useState<T | null>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })

  useEffect(() => {
    if (!node) return undefined
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [node])

  return [setNode, size] as const
}
