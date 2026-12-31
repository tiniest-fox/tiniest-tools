// # A sheet
//
// What the phone opens over a screen when a choice does not deserve one of its own.

import './phone.css'
import { useEffect, useRef, type ReactNode } from 'react'

/**
 * A sheet from the bottom edge, over whatever screen asked for it.
 *
 * A tap outside it only closes it: the scrim takes that tap, so it never also lands on
 * what is underneath. Escape does the same, and is caught before the chrome's own
 * listener, which would step the screen behind it up a level.
 */
export function Sheet({
  label,
  onClose,
  children,
}: {
  label: string
  onClose: () => void
  children: ReactNode
}) {
  const sheet = useRef<HTMLDivElement>(null)
  // Focus goes in, or a keyboard and a screen reader are left behind the scrim.
  useEffect(() => sheet.current?.focus(), [])
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      onClose()
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [onClose])
  return (
    <>
      <div className="at-phone__scrim" onClick={onClose} />
      <div
        className="at-phone__menu at-phone__sheet"
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        ref={sheet}
      >
        {children}
      </div>
    </>
  )
}
