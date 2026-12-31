import { useCallback, useEffect, useRef, useState } from 'react'
import { Icon } from '@tiniestfox/kit/ui/icons'
import { parseMessage } from '../lib/messages'
import './expanded.css'

/**
 * How long the bar stays after the pointer stops. Settled, with everything else
 * about it, in the design round that chose Bare Until Asked.
 */
const LINGER = 1800
/** On a phone it is a target to reach for rather than one already under the pointer. */
const LINGER_TOUCH = 2600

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
 *
 * On a phone there is no pointer to move, so it is shown on every arrival, a cold one
 * included, and a tap brings it back: nothing else would say there is a way out.
 */
export function ExpandedBar({
  name,
  nudge,
  touch = false,
  onClose,
}: {
  name: string
  /** Counts the times the chrome itself moved — entering, stepping. Zero is a cold open. */
  nudge: number
  /** Drawn in the phone shell. */
  touch?: boolean
  onClose: () => void
}) {
  const [awake, setAwake] = useState(false)
  const timer = useRef<number | undefined>(undefined)

  const wake = useCallback(() => {
    setAwake(true)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setAwake(false), touch ? LINGER_TOUCH : LINGER)
  }, [touch])

  useEffect(() => () => window.clearTimeout(timer.current), [])

  useEffect(() => {
    if (nudge > 0 || touch) wake()
  }, [nudge, touch, wake])

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (parseMessage(event.data)?.type === 'atelier:stir') wake()
    }
    // The sheet's own ground, outside any frame. See the frame's relay for why a mouse
    // needs no such listener.
    const onDown = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') wake()
    }
    window.addEventListener('pointermove', wake)
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('message', onMessage)
    return () => {
      window.removeEventListener('pointermove', wake)
      window.removeEventListener('pointerdown', onDown)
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
        <Icon name="close" size={touch ? 18 : 12} />
      </button>
    </div>
  )
}
