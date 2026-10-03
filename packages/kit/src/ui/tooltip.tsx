import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

/*
 * A tooltip as the Exhibits round settled it (`.atelier/2026-10/stillroom-exhibits/2026-10-02-final/`):
 * light — the ground with a strong rule and a soft shadow — a mono title, then whatever the
 * tool builds from its data, at most 260px wide. It opens under its anchor, aligned to the
 * anchor's start or end, and above it when there is no room below.
 *
 * One tooltip per region rather than one per anchor: a grid's every heading and profile cell
 * is an anchor, and a component each would mount hundreds of hidden boxes. `useTooltip` keeps
 * the one that shows; each anchor spreads what `anchor()` returns. Hover and keyboard focus
 * both open it. Styled by `controls.css`.
 */

export interface TipContent {
  readonly title?: ReactNode
  readonly body: ReactNode
}

/** What an anchor spreads onto itself. */
export interface TipAnchor {
  readonly onMouseEnter: (e: { currentTarget: Element }) => void
  readonly onMouseLeave: () => void
  readonly onFocus: (e: { currentTarget: Element }) => void
  readonly onBlur: () => void
  readonly 'aria-describedby': string | undefined
}

interface Shown {
  readonly key: string
  readonly content: TipContent
  readonly rect: DOMRect
  readonly align: 'start' | 'end'
}

const GAP = 6
const EDGE = 8

/**
 * The tooltip for a region. `anchor(key, content, align)` gives one anchor its handlers, `key`
 * naming it among the region's anchors; a null `content` gives handlers that open nothing, so
 * an anchor with nothing to say need not be drawn differently. Render `tooltip` once, anywhere
 * in the region: it is fixed to the viewport.
 */
export function useTooltip(): {
  anchor: (key: string, content: TipContent | null, align?: 'start' | 'end') => TipAnchor
  tooltip: ReactNode
} {
  const id = useId()
  const [shown, setShown] = useState<Shown | null>(null)
  const box = useRef<HTMLDivElement>(null)

  // An anchor that scrolls away under a still pointer gets no mouseleave; close on any scroll.
  useEffect(() => {
    if (shown === null) return undefined
    const close = () => setShown(null)
    window.addEventListener('scroll', close, { capture: true, passive: true })
    return () => window.removeEventListener('scroll', close, { capture: true })
  }, [shown])

  // Placed once measured, so a tall tip can flip above its anchor and a wide one stay on screen.
  useLayoutEffect(() => {
    const el = box.current
    if (shown === null || el === null) return
    const { rect, align } = shown
    const w = el.offsetWidth
    const h = el.offsetHeight
    const below = rect.bottom + GAP
    const top =
      below + h > window.innerHeight - EDGE && rect.top - GAP - h >= EDGE
        ? rect.top - GAP - h
        : below
    const wanted = align === 'end' ? rect.right - w : rect.left
    const left = Math.min(Math.max(EDGE, wanted), window.innerWidth - EDGE - w)
    el.style.top = `${top}px`
    el.style.left = `${left}px`
    el.style.visibility = 'visible'
  }, [shown])

  const anchor = (
    key: string,
    content: TipContent | null,
    align: 'start' | 'end' = 'start',
  ): TipAnchor => {
    const open = (e: { currentTarget: Element }) => {
      setShown(
        content === null
          ? null
          : { key, content, rect: e.currentTarget.getBoundingClientRect(), align },
      )
    }
    const close = () => setShown((s) => (s?.key === key ? null : s))
    return {
      onMouseEnter: open,
      onMouseLeave: close,
      onFocus: open,
      onBlur: close,
      'aria-describedby': shown?.key === key ? id : undefined,
    }
  }

  const tooltip =
    shown === null ? null : (
      // Hidden until placed, so it never flashes at the corner of the screen.
      <div ref={box} id={id} role="tooltip" className="tf-tip" style={{ visibility: 'hidden' }}>
        {shown.content.title === undefined ? null : (
          <div className="tf-tip-title">{shown.content.title}</div>
        )}
        {shown.content.body}
      </div>
    )

  return { anchor, tooltip }
}
