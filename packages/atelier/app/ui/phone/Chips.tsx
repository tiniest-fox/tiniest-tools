// # A row of chips
//
// The phone's one control for choosing among siblings, whatever they are.

import './phone.css'
import { useEffect, useRef, type ReactNode } from 'react'

/** One of the siblings. */
export type Chip = {
  id: string
  name: string
  /** How many things are behind it. Left out where that is not worth saying. */
  count?: string | null
  mark?: ReactNode
}

/**
 * A row of chips under the header: a study's rounds, the designs of a round, or the
 * specimens of a design.
 *
 * The pressed one is scrolled into the row by hand rather than with `scrollIntoView`,
 * which would carry the scroll on up through every ancestor that can take it.
 */
export function Chips({
  label,
  chips,
  on,
  onPick,
  tall = false,
}: {
  label: string
  chips: readonly Chip[]
  on: string | null
  onPick: (id: string) => void
  /** At a finger's full size, for a row that is the way between screens. */
  tall?: boolean
}) {
  const row = useRef<HTMLElement>(null)
  useEffect(() => {
    const el = row.current
    const chip = el?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (!el || !chip) return
    const left = chip.offsetLeft - el.offsetLeft
    if (left < el.scrollLeft) el.scrollLeft = left - 12
    else if (left + chip.offsetWidth > el.scrollLeft + el.clientWidth)
      el.scrollLeft = left + chip.offsetWidth - el.clientWidth + 12
  }, [on])
  return (
    <nav className="at-phone__chips" data-tall={tall || undefined} aria-label={label} ref={row}>
      {chips.map((one) => (
        <button
          type="button"
          key={one.id}
          aria-pressed={one.id === on}
          onClick={() => onPick(one.id)}
        >
          {one.name}
          {one.count && <small>{one.count}</small>}
          {one.mark}
        </button>
      ))}
    </nav>
  )
}
