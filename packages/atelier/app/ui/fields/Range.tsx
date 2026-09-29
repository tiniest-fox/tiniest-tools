/**
 * Range — *a number you can read, over a bar that says where it is.*
 *
 * A range knob has to answer two questions at once: what the value is, and where
 * it sits between the ends. The plain slider answers the second and makes you
 * squint at the first; a stepper is the reverse and never admits the range has
 * ends. This joins them — the number centred and nudgeable in the field, a
 * hairline gauge flush underneath, and a pointer hanging below that. It is the
 * tallest control in the panel by about ten pixels a row, and the only one that
 * never makes you guess.
 *
 * Settled in `.atelier/2026-07/tweak-inputs/v1/range.tsx`.
 */

import type { KeyboardEvent, PointerEvent } from 'react'

/** The gauge under the field. */
const BAR = 3
/** Pointer width; its height follows, so it reads as a triangle, not a sliver. */
const HANDLE = 14
const DROP = Math.round(HANDLE * 0.7)

type Props = {
  min: number
  max: number
  step: number
  unit: string
  value: number
  onChange: (next: number) => void
}

/** Snap to the knob's step and back off floating-point noise. */
function snap({ min, max, step }: Props, raw: number): number {
  const stepped = Math.round((raw - min) / step) * step + min
  const clamped = Math.min(max, Math.max(min, stepped))
  const places = (String(step).split('.')[1] ?? '').length
  return Number(clamped.toFixed(places))
}

export function Gauge(props: Props) {
  const { min, max, unit, step, value, onChange } = props
  const span = max - min
  const pct = span === 0 ? 0 : ((value - min) / span) * 100

  const valueAt = (clientX: number, el: HTMLElement) => {
    const rect = el.getBoundingClientRect()
    return snap(props, min + ((clientX - rect.left) / rect.width) * span)
  }

  /*
   * Press sets the value where you pressed and drag keeps setting it, so the bar
   * and the pointer are one gesture at two levels of care. Pointer capture is
   * what lets a drag continue once you leave the 13px the control occupies.
   */
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId)
    event.currentTarget.focus()
    onChange(valueAt(event.clientX, event.currentTarget))
  }
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (event.buttons & 1) onChange(valueAt(event.clientX, event.currentTarget))
  }

  /*
   * The mockup was pointer-only, which would have made every range knob in the
   * panel unreachable without a mouse. Page steps by ten, because a 320–1600
   * range is 64 presses wide at one step a press.
   */
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const by =
      event.key === 'ArrowRight' || event.key === 'ArrowUp'
        ? step
        : event.key === 'ArrowLeft' || event.key === 'ArrowDown'
          ? -step
          : event.key === 'PageUp'
            ? step * 10
            : event.key === 'PageDown'
              ? -step * 10
              : 0
    const to = by ? value + by : event.key === 'Home' ? min : event.key === 'End' ? max : null
    if (to === null) return
    event.preventDefault()
    onChange(snap(props, to))
  }

  return (
    <div className="at-gauge">
      {/* Flush: no gap, no bottom border — the field and the gauge have to read
          as one object rather than two stacked. */}
      <div className="at-gauge__field">
        {/* Off the tab order and out of the accessibility tree, for one reason:
            they are a pointer affordance for something the slider below already
            offers. Three tab stops a knob would buy nothing but three tab stops. */}
        <button
          type="button"
          className="at-gauge__step"
          tabIndex={-1}
          aria-hidden
          onClick={() => onChange(snap(props, value - step))}
        >
          −
        </button>
        <span className="at-gauge__value">
          {value}
          {unit}
        </span>
        <button
          type="button"
          className="at-gauge__step"
          tabIndex={-1}
          aria-hidden
          onClick={() => onChange(snap(props, value + step))}
        >
          +
        </button>
      </div>

      <div
        className="at-gauge__track"
        role="slider"
        tabIndex={0}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={`${value}${unit}`}
        title="Press the bar to jump, drag the pointer for the rest"
        style={{ height: `${BAR + DROP}px` }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onKeyDown={onKeyDown}
      >
        <span className="at-gauge__bar" style={{ height: `${BAR}px` }}>
          <span className="at-gauge__fill" style={{ right: `${100 - pct}%` }} />
        </span>

        {/*
          Centred on the value and overhanging the ends of the bar, rather than
          inset to stay within it the way a round thumb would be. A tip squeezed
          inward at the extremes points at a value the control is not on.
        */}
        <span
          className="at-gauge__handle"
          style={{
            top: `${BAR}px`,
            left: `calc(${pct}% - ${HANDLE / 2}px)`,
            width: `${HANDLE}px`,
            height: `${DROP}px`,
          }}
        >
          {/* SVG, because a CSS triangle cannot carry an outline — and hollow is
              what keeps it reading as a handle rather than a mark on the bar. */}
          <svg
            width="100%"
            height="100%"
            viewBox={`0 0 ${HANDLE} ${DROP}`}
            aria-hidden
            focusable="false"
          >
            <polygon
              points={`${HANDLE / 2},1 ${HANDLE - 1},${DROP - 1} 1,${DROP - 1}`}
              strokeWidth={1.5}
              strokeLinejoin="round"
            />
          </svg>
        </span>
      </div>
    </div>
  )
}
