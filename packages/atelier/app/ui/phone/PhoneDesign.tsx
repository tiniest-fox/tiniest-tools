import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from '@tiniestfox/kit/ui/icons'
import { useElementSize } from '../../lib/useElementSize'
import { Drawer, PEEK, type Stop } from './Drawer'

/** One design of the round, as the chips and the drawer's head name it. */
export type Named = { id: string; name: string; claim: string }

/** More dots than this are a row nobody counts, and soon one wider than the phone. */
const MOST_DOTS = 12

/** Pinning, as the screen is told of it. */
type Pinning = {
  landed: boolean
  /** The words so far, for a caller that keeps them when the person steps away. */
  words?: string
  onType?: (words: string) => void
  onCommit: (words: string) => void
  onDiscard: () => void
}

export type DrawerTab = 'about' | 'tweaks' | 'notes'

/**
 * A row of chips under the header: one per design of the round, and under it one per
 * specimen when the design has them.
 *
 * The pressed one is scrolled into the row by hand rather than with `scrollIntoView`,
 * which would carry the scroll on up through every ancestor that can take it.
 */
function Chips({
  label,
  chips,
  on,
  onPick,
}: {
  label: string
  chips: ReadonlyArray<{ id: string; name: string }>
  on: string
  onPick: (id: string) => void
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
    <nav className="at-phone__chips" aria-label={label} ref={row}>
      {chips.map((one) => (
        <button
          type="button"
          key={one.id}
          aria-pressed={one.id === on}
          onClick={() => onPick(one.id)}
        >
          {one.name}
        </button>
      ))}
    </nav>
  )
}

/**
 * The drawer's head: the design's name and claim, where it sits in the round, and a
 * step either way. A sideways swipe on it steps too, and the name follows the finger
 * until it lets go. The design itself never swipes — it is the thing being reviewed,
 * and a swipe inside it may be the design's own gesture.
 */
function Head({
  designs,
  noun,
  on,
  onPick,
  onTap,
}: {
  designs: Named[]
  noun: string
  on: string
  onPick: (id: string) => void
  onTap: () => void
}) {
  const at = designs.findIndex((one) => one.id === on)
  const here = designs[at]
  const swipe = useRef<{ x: number; y: number } | null>(null)
  const [dx, setDx] = useState(0)
  const step = (by: number) => {
    const next = designs[at + by]
    if (next) onPick(next.id)
  }
  return (
    <div
      className="at-phone__swipe"
      onPointerDown={(event) => {
        swipe.current = { x: event.clientX, y: event.clientY }
      }}
      onPointerMove={(event) => {
        const from = swipe.current
        if (!from) return
        const by = event.clientX - from.x
        if (Math.abs(by) > Math.abs(event.clientY - from.y)) setDx(by)
      }}
      onPointerUp={() => {
        swipe.current = null
        if (dx < -48) step(1)
        if (dx > 48) step(-1)
        setDx(0)
      }}
      onPointerCancel={() => {
        swipe.current = null
        setDx(0)
      }}
    >
      <button
        type="button"
        className="at-phone__icon"
        disabled={at <= 0}
        onClick={() => step(-1)}
        aria-label={`Previous ${noun}`}
      >
        <Icon name="prev" size={18} />
      </button>
      <button
        type="button"
        className="at-phone__name"
        style={{ transform: dx ? `translateX(${dx}px)` : undefined }}
        data-dragging={dx ? '' : undefined}
        onClick={() => {
          // A swipe ends on this button too; only a tap moves the drawer.
          if (Math.abs(dx) < 6) onTap()
        }}
      >
        <b>{here?.name}</b>
        {here?.claim && <span>{here.claim}</span>}
        <span className="at-phone__dots" aria-hidden>
          {designs.length > MOST_DOTS
            ? `${at + 1} / ${designs.length}`
            : designs.map((one) => <i key={one.id} data-on={one.id === on || undefined} />)}
        </span>
      </button>
      <button
        type="button"
        className="at-phone__icon"
        disabled={at === -1 || at >= designs.length - 1}
        onClick={() => step(1)}
        aria-label={`Next ${noun}`}
      >
        <Icon name="next" size={18} />
      </button>
    </div>
  )
}

/**
 * The design screen at phone width: chips, the design, and the drawer over it.
 *
 * A specimen sheet shows one specimen at a time, so it has a second chip row naming
 * them. Not a step on the drawer's head, which already steps designs: one gesture
 * meaning two things depending on the design is a gesture nobody can trust.
 *
 * `stage` draws the design into the room it is given, and is told whether a tap on it
 * should drop a pin. The drawer's tabs are handed in whole — they are the desk panel's
 * own contents, and only where they sit is the phone's.
 *
 * A reference of a study's inspiration opens here too, and `noun` is what one of these is.
 */
export function PhoneDesign({
  designs,
  noun = 'design',
  on,
  onPick,
  stage,
  tabs,
  pin,
  specimens = null,
}: {
  designs: Named[]
  noun?: string
  on: string
  onPick: (id: string) => void
  /** The specimen chips, for a design that exports specimens; null for any other. */
  specimens?: {
    chips: ReadonlyArray<{ id: string; name: string }>
    on: string
    onPick: (key: string) => void
  } | null
  stage: (room: { width: number; height: number }, pinning: boolean) => ReactNode
  /** The tabs this design has, in order. An absent one is not drawn. */
  tabs: Array<{ id: DrawerTab; label: string; count?: number; body: ReactNode }>
  /** Pinning: the line being written, if a tap has landed, and what to do with it. */
  pin: Pinning | null
}) {
  const [stop, setStop] = useState<Stop>('peek')
  const [tab, setTab] = useState<DrawerTab>('about')
  const [pinning, setPinning] = useState(false)
  const [screenRef, room] = useElementSize<HTMLDivElement>()
  const shown = tabs.find((one) => one.id === tab) ?? tabs[0]

  // Words kept from an earlier visit open the field they were being typed in. Otherwise pinning
  // ends with the step, since what it was asked for is no longer on screen.
  const kept = pin?.words
  const none = pin === null
  useEffect(() => {
    if (none || kept !== undefined) setPinning(kept !== undefined && kept !== '')
    // oxlint-disable-next-line react/exhaustive-deps -- on arriving at one, not on each letter
  }, [on, none])

  const done = (wrote: boolean) => {
    setPinning(false)
    // On adding, the drawer opens on what was just added.
    if (wrote) {
      setTab('notes')
      setStop('half')
    }
  }

  return (
    <>
      <Chips
        label={`${noun.charAt(0).toUpperCase()}${noun.slice(1)}s`}
        chips={designs}
        on={on}
        onPick={onPick}
      />
      {specimens !== null && <Chips label="Specimens" {...specimens} />}
      <div className="at-phone__screen" ref={screenRef}>
        <div className="at-phone__stage" style={{ bottom: pinning ? 0 : PEEK }}>
          {room.width > 0 &&
            stage(
              { width: room.width, height: pinning ? room.height : room.height - PEEK },
              pinning && pin !== null && !pin.landed,
            )}
        </div>
        {pinning && pin !== null && <PinBar pin={pin} onDone={done} />}
        {!pinning && room.height > 0 && (
          <Drawer
            stop={stop}
            onStop={setStop}
            room={room.height}
            head={
              <Head
                designs={designs}
                noun={noun}
                on={on}
                onPick={onPick}
                onTap={() => setStop(stop === 'peek' ? 'half' : 'peek')}
              />
            }
          >
            {tabs.length > 1 && (
              <div className="at-phone__tabs" role="tablist">
                {tabs.map((one) => (
                  <button
                    type="button"
                    role="tab"
                    key={one.id}
                    aria-selected={one.id === shown?.id}
                    onClick={() => setTab(one.id)}
                  >
                    {one.label}
                    {one.count !== undefined && one.count > 0 && <b>{one.count}</b>}
                  </button>
                ))}
              </div>
            )}
            {shown?.id === 'notes' && pin !== null && (
              <button
                type="button"
                className="at-phone__pinIt"
                onClick={() => {
                  setPinning(true)
                  setStop('peek')
                }}
              >
                <Icon name="pin" size={16} /> Pin a note on the {noun}
              </button>
            )}
            <div className="at-phone__tab" data-tab={shown?.id}>
              {shown?.body}
            </div>
          </Drawer>
        )}
      </div>
    </>
  )
}

/**
 * Pinning on a phone: the drawer is out of the way, the design takes one tap, and a
 * field at the bottom asks for the line. Cancel leaves the mode with nothing added.
 */
function PinBar({ pin, onDone }: { pin: Pinning; onDone: (wrote: boolean) => void }) {
  const [typed, setTyped] = useState('')
  const words = pin.words ?? typed
  const cancel = () => {
    pin.onDiscard()
    onDone(false)
  }
  return (
    <>
      {!pin.landed && (
        <div className="at-phone__pinHint">
          Tap where the note belongs
          <button type="button" onClick={cancel}>
            Cancel
          </button>
        </div>
      )}
      {pin.landed && (
        <form
          className="at-phone__pinForm"
          onSubmit={(event) => {
            event.preventDefault()
            if (words.trim() === '') return
            pin.onCommit(words.trim())
            onDone(true)
          }}
        >
          {/* oxlint-disable-next-line jsx-a11y/no-autofocus -- the tap that landed the pin is the request to type; anything else is a second tap before the thought arrives. */}
          <input
            autoFocus
            value={words}
            placeholder="One line about this spot"
            onChange={(event) => {
              setTyped(event.target.value)
              pin.onType?.(event.target.value)
            }}
          />
          <button type="button" className="at-phone__quiet" onClick={cancel}>
            Cancel
          </button>
          <button type="submit" className="at-phone__primary" disabled={words.trim() === ''}>
            Add
          </button>
        </form>
      )}
    </>
  )
}
