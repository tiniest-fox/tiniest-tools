/**
 * What the enum and the colour list have in common.
 *
 * The threshold lives here rather than in either file because it is one rule,
 * not two that happen to agree: a colour token is a named choice, so it collapses
 * where a named choice collapses. Two thresholds in one panel would read as two
 * different tools.
 *
 * Settled in `.atelier/2026-07/tweak-inputs/v1/{enum,colour}.tsx`.
 */

import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'

/** Above this many options the list stops paying for its height. */
export const LIST_MAX = 4

/**
 * Arrow keys over a list of options.
 *
 * Selection follows focus, which is how a radio group is supposed to behave and
 * what makes a single tab stop enough — the alternative is tabbing past four
 * buttons to reach the next knob. Focus is moved off the DOM rather than after a
 * re-render, because the buttons are already there and only their state changes.
 *
 * The mockups were click-only. Nothing was decided against this; it was never
 * asked, because a sheet you are looking at is not a panel you are working in.
 */
export function optionKeys(names: string[], value: string, onChange: (next: string) => void) {
  return (event: KeyboardEvent<HTMLElement>) => {
    if (names.length === 0) return
    const at = names.indexOf(value)
    const to =
      event.key === 'ArrowDown' || event.key === 'ArrowRight'
        ? at + 1
        : event.key === 'ArrowUp' || event.key === 'ArrowLeft'
          ? at - 1
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? names.length - 1
              : null
    if (to === null) return

    event.preventDefault()
    const index = (to + names.length) % names.length
    const name = names[index]
    if (name === undefined) return
    onChange(name)
    event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')[index]?.focus()
  }
}

/** Which option holds the tab stop when the value is not one of them. */
export function focusIndex(names: string[], value: string): number {
  return Math.max(0, names.indexOf(value))
}

/**
 * Arrow keys inside an open menu. Reads the options off the DOM rather than a
 * list, because the menu is handed `children` and never sees them.
 */
const menuKeys = (event: KeyboardEvent<HTMLDivElement>) => {
  const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role="option"]'))
  if (items.length === 0) return
  const at = items.indexOf(document.activeElement as HTMLElement)
  const to =
    event.key === 'ArrowDown'
      ? at + 1
      : event.key === 'ArrowUp'
        ? at - 1
        : event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? items.length - 1
            : null
  if (to === null) return

  event.preventDefault()
  items[(to + items.length) % items.length]?.focus()
}

/**
 * The open menu.
 *
 * It sits **in the flow** rather than over the field, which is the one place
 * this departs from the mockup. The sheet the design was drawn on never
 * scrolled; the real card does, and an absolutely positioned menu is clipped by
 * the scrolling body the moment the knob it belongs to is near the bottom. In
 * the flow it can never be cut off, it scrolls with everything else, and it
 * survives the card being dragged. The design's own argument is unaffected —
 * "open, it is the list again" — only the layer it opens on.
 */
export function Menu({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return undefined

    // Whatever was focused when the menu opened is the trigger that opened it.
    const opener = document.activeElement as HTMLElement | null
    const chosen =
      el.querySelector<HTMLElement>('[aria-selected="true"]') ??
      el.querySelector<HTMLElement>('[role="option"]')
    chosen?.focus({ preventScroll: true })
    el.scrollIntoView({ block: 'nearest' })

    return () => {
      // A pick or an Escape leaves focus inside the menu that is going away, and
      // dropping it on <body> would lose the reader's place. A click elsewhere
      // has already put focus where it belongs, so this must not take it back.
      //
      // By the time an effect cleanup runs the menu is usually already detached
      // and focus has fallen to <body>, so testing only for focus *inside* it
      // would never fire — which is the bug this line is written against.
      const focused = document.activeElement
      if (!focused || focused === document.body || el.contains(focused)) opener?.focus()
    }
  }, [])

  return (
    <div className="at-menu-list" role="listbox" ref={ref} onKeyDown={menuKeys}>
      {children}
    </div>
  )
}
