import { useRef, useState, type ReactNode } from 'react'

export type Stop = 'peek' | 'half' | 'full'

/** The drawer's height at peek: its handle and the head under it, and nothing else. */
export const PEEK = 120
/** What full leaves of the design above it, so there is still something to tap back to. */
const ABOVE_FULL = 56

const STOPS: Stop[] = ['peek', 'half', 'full']

/**
 * The bottom drawer the tweaks panel becomes on a phone, with three stops.
 *
 * The handle drags it and it settles on the nearest stop when let go; a tap on the
 * handle steps it up, and from full back to peek. Pulled down past peek it stays at
 * peek — the head is how you know which design you are on, so there is no closed stop.
 */
export function Drawer({
  stop,
  onStop,
  room,
  head,
  children,
}: {
  stop: Stop
  onStop: (stop: Stop) => void
  /** The height the drawer may rise into — the screen under the header and chips. */
  room: number
  head: ReactNode
  children: ReactNode
}) {
  const [drag, setDrag] = useState<number | null>(null)
  const start = useRef<{ y: number; height: number; moved: boolean } | null>(null)
  const heightOf = (at: Stop) =>
    at === 'peek' ? PEEK : at === 'half' ? Math.max(PEEK, room * 0.5) : room - ABOVE_FULL
  const height = drag ?? heightOf(stop)

  return (
    <div
      className="at-phone__drawer"
      data-stop={stop}
      style={{ height, transition: drag === null ? undefined : 'none' }}
    >
      <div
        className="at-phone__handle"
        role="button"
        tabIndex={0}
        aria-label={stop === 'full' ? 'Lower the drawer' : 'Raise the drawer'}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return
          event.preventDefault()
          onStop(stop === 'peek' ? 'half' : stop === 'half' ? 'full' : 'peek')
        }}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId)
          start.current = { y: event.clientY, height, moved: false }
        }}
        onPointerMove={(event) => {
          const from = start.current
          if (!from) return
          const by = from.y - event.clientY
          if (Math.abs(by) > 4) from.moved = true
          if (from.moved) setDrag(Math.max(PEEK, Math.min(room - ABOVE_FULL, from.height + by)))
        }}
        onPointerUp={() => {
          const from = start.current
          start.current = null
          if (!from) return
          if (!from.moved) {
            onStop(stop === 'peek' ? 'half' : stop === 'half' ? 'full' : 'peek')
            return
          }
          const at = drag ?? height
          const near = STOPS.reduce((a, b) =>
            Math.abs(heightOf(b) - at) < Math.abs(heightOf(a) - at) ? b : a,
          )
          setDrag(null)
          onStop(near)
        }}
        onPointerCancel={() => {
          start.current = null
          setDrag(null)
        }}
      >
        <span />
      </div>
      <div className="at-phone__drawerHead">{head}</div>
      {/* At peek the drawer is its head and nothing else — but a drag up from peek
          has to show what it is pulling up, or it rises empty. */}
      {(stop !== 'peek' || drag !== null) && <div className="at-phone__drawerBody">{children}</div>}
    </div>
  )
}
