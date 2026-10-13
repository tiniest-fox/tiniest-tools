import { useCallback, useEffect, useRef, useState } from 'react'
import { Icon } from '@tiniestfox/kit/ui/icons'
import { parseMessage } from '../lib/messages'
import './expanded.css'

/**
 * How long the bar stays after the pointer stops. Settled, with everything else
 * about it, in `.atelier/2026-10/expand-view/` — v1, Bare Until Asked.
 */
const LINGER = 1800

/**
 * All that is left of the studio while a design is expanded: its name and a close.
 *
 * **Not there at rest.** The expanded view is for looking, so nothing sits over the
 * design until the pointer moves, and it goes again when the pointer stops. Entering
 * and stepping count as movement, so the way out is shown once on arrival and the
 * name is shown when it changes. An expanded address opened cold has had no pointer
 * yet and shows the design alone — which is what `nudge` starting at zero says.
 *
 * The pointer is heard two ways because it is in one of two documents: over a sheet's
 * ground it is in this one, and over a design it is in that design's frame, which
 * relays it as `atelier:stir`. Read here without a source check — any frame on an
 * expanded sheet stirring means the same thing.
 */
export function ExpandedBar({
  name,
  nudge,
  onClose,
}: {
  name: string
  /** Counts the times the chrome itself moved — entering, stepping. Zero is a cold open. */
  nudge: number
  onClose: () => void
}) {
  const [awake, setAwake] = useState(false)
  const timer = useRef<number | undefined>(undefined)

  const wake = useCallback(() => {
    setAwake(true)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setAwake(false), LINGER)
  }, [])

  useEffect(() => () => window.clearTimeout(timer.current), [])

  useEffect(() => {
    if (nudge > 0) wake()
  }, [nudge, wake])

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (parseMessage(event.data)?.type === 'atelier:stir') wake()
    }
    window.addEventListener('pointermove', wake)
    window.addEventListener('message', onMessage)
    return () => {
      window.removeEventListener('pointermove', wake)
      window.removeEventListener('message', onMessage)
    }
  }, [wake])

  return (
    <div className="at-full__bar" data-asleep={awake ? undefined : ''}>
      <b className="at-full__name">{name}</b>
      <button
        type="button"
        className="at-full__close"
        title="Close · Esc"
        aria-label="Close the expanded view"
        onClick={onClose}
      >
        <Icon name="close" size={12} />
      </button>
    </div>
  )
}
