import { useCallback, useEffect, useRef, useState } from 'react'

export type Offset = { x: number; y: number }

/**
 * Pointer-drag returning an offset from wherever the element is anchored.
 *
 * `clamp` runs on every update rather than only on release, so the card cannot
 * be thrown off-screen in the first place. `onSettle` fires on release only —
 * persisting on every pointermove would write to localStorage a hundred times
 * a drag for a value nobody reads until the next load.
 */
export function useDrag({
  initial,
  clamp,
  onSettle,
}: {
  initial: Offset
  clamp?: (offset: Offset) => Offset
  onSettle?: (offset: Offset) => void
}) {
  const [offset, setOffset] = useState(initial)
  const [dragging, setDragging] = useState(false)
  const origin = useRef({ x: 0, y: 0, ox: 0, oy: 0 })
  const latest = useRef(initial)
  latest.current = offset

  const apply = useCallback((next: Offset) => setOffset(clamp ? clamp(next) : next), [clamp])

  const onPointerDown = useCallback((event: React.PointerEvent) => {
    if (event.button !== 0) return
    event.preventDefault()
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
    origin.current = {
      x: event.clientX,
      y: event.clientY,
      ox: latest.current.x,
      oy: latest.current.y,
    }
    setDragging(true)
  }, [])

  const onPointerMove = useCallback(
    (event: React.PointerEvent) => {
      if (!dragging) return
      const o = origin.current
      apply({ x: o.ox + (event.clientX - o.x), y: o.oy + (event.clientY - o.y) })
    },
    [dragging, apply],
  )

  const onPointerUp = useCallback(() => {
    if (!dragging) return
    setDragging(false)
    onSettle?.(latest.current)
  }, [dragging, onSettle])

  // A card parked in the corner of a large display would otherwise be off the
  // edge — and therefore unreachable — on a smaller one.
  useEffect(() => {
    // Read into a const first: `clamp` is a parameter, so narrowing it above
    // does not survive into the closure below.
    const bound = clamp
    if (!bound) return undefined
    const onResize = () => setOffset((current) => bound(current))
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [clamp])

  return {
    offset,
    dragging,
    reclamp: useCallback(() => apply(latest.current), [apply]),
    handleProps: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp },
  }
}
