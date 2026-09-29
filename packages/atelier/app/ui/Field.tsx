/**
 * One knob: a label, the control, and whatever hint it carries.
 *
 * There is no readout beside the label any more. It was a second copy of the
 * value — the range prints its number in its own field, the enum highlights the
 * option it is on, the colour list shows a hex per row — and a copy that had to
 * be truncated to fit was worse than no copy at all: two option names differing
 * in their tails read as the same word twice. The one control it was genuinely
 * carrying is the free colour, which is a bar with nothing written on it, so the
 * value moved into the bar itself. See `fields/Colour.tsx`.
 *
 * The hint is not in the row either. A manifest is usually half-hinted, so an
 * inline note made half the rows twice the height of the other half and a long
 * one stood taller than the control it explained; a mark by the name offers the
 * words instead, and the row is one line whether it has something to say or not.
 * What it costs is that an unopened hint is an unread hint, so anything
 * load-bearing belongs in the label or the option names. Settled on Asterisk in
 * `.atelier/2026-07/field-hints/v1/`, chosen in conversation rather than saved:
 * a question mark, on hover, over the row from the mark, lifted a pixel, at full
 * ink. The one value from that round not kept is its width — 220px there, and
 * the card less an equal inset here, which the round had no way to express.
 *
 * The five controls are settled designs, ported from
 * `.atelier/2026-07/tweak-inputs/v1/`. Each one lives in `fields/` with the
 * argument for it at the top of the file. This is only the row they sit in.
 */

import { useLayoutEffect, useRef, useState } from 'react'
import { defaultValue, labelFor, type Control, type Primitive } from '../lib/controls'
import { Colour } from './fields/Colour'
import { Enum } from './fields/Enum'
import { Gauge } from './fields/Range'
import { Paper } from './fields/Text'
import { Switch } from './fields/Toggle'
import './fields/fields.css'

type Props = {
  name: string
  control: Control
  /** `null` is *not sent* — the prop is optional and this knob is declining it. */
  value: Primitive | null
  onChange: (next: Primitive | null) => void
  /** Whether this field's menu is the one open — at most one is, panel-wide. */
  open: boolean
  onToggle: () => void
  /**
   * A glyph after the name, for what the panel knows about the knob rather than what
   * the knob claims — see `marks` on `Tweaks`. Today: `{}` on a fixture-fed row.
   */
  mark?: string
}

/**
 * Not sent — an empty set, because it says *no value* where a cross would say *delete*,
 * and those are different promises.
 */
function Void({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      className="at-void"
      aria-label={on ? 'Send this prop' : 'Do not send this prop'}
      aria-pressed={on}
      data-on={on || undefined}
      onClick={onToggle}
    >
      ∅
    </button>
  )
}

// `mark` is bound as `glyph`: the hint's positioning below already calls its own element
// `mark`, and that one names the thing being measured.
export function Field({ name, control, value, onChange, open, onToggle, mark: glyph }: Props) {
  /*
   * Voided, not disabled — and the difference is the whole treatment.
   *
   * The control keeps working while it is not being sent: touching it re-sends the prop,
   * so the square is a one-way gesture and the control itself is the way back. The row
   * dims at rest and comes back on hover and focus, which is what says *you can still
   * use this* while it still looks quiet. Settled in `.atelier/2026-08/unset-knob/v4`.
   *
   * It shows the value it *would* send rather than emptying, because that is the thing
   * you are deciding about, and because retyping it to change your mind is the cost the
   * round rejected.
   */
  const optional = control.optional === true
  const unset = optional && value === null
  const shown: Primitive = value ?? defaultValue(control)
  const send = (next: Primitive) => onChange(next)
  const label = labelFor(name, control)
  /*
   * Local, not panel-wide like the menus: this opens on hover, and only one
   * thing can be hovered. Focus opens it too — a mark that answered the pointer
   * and not the keyboard would be a hint half the room could not reach.
   */
  const [asking, setAsking] = useState(false)
  const askRef = useRef<HTMLButtonElement>(null)
  const noteRef = useRef<HTMLSpanElement>(null)
  const [at, setAt] = useState<{ top: number; left: number } | null>(null)

  /*
   * Fixed, and placed by hand.
   *
   * The pane the rows live in scrolls, and an absolutely positioned note is
   * clipped at its edge — which is where this ended up cut in half. Fixed
   * escapes the clip (nothing above it takes a transform, so nothing turns into
   * a containing block), at the price of having to be told where to go, and of
   * not following the pane if it scrolls underneath. So it closes on any scroll
   * rather than drifting away from the mark that opened it.
   */
  /** `open` is taken — it is the menu's, on the props above. */
  const ask = (next: boolean) => {
    if (!next) setAt(null)
    setAsking(next)
  }

  useLayoutEffect(() => {
    if (!asking) return undefined
    const mark = askRef.current
    const note = noteRef.current
    if (!mark || !note) return undefined

    const m = mark.getBoundingClientRect()
    const n = note.getBoundingClientRect()
    const gap = 6
    const edge = 8
    const below = m.bottom + gap
    // Above the mark instead, when there is not room under it.
    const top =
      below + n.height > innerHeight - edge ? Math.max(edge, m.top - gap - n.height) : below
    /*
     * The card's left edge, not the mark's: marks sit at whatever x their labels
     * leave them, so a tooltip anchored to one starts somewhere new on every
     * row. One column for all of them means the words begin in the same place
     * every time, and the mark above only says which row asked.
     */
    const card = mark.closest('.at-tweaks')?.getBoundingClientRect()
    const from = card ? card.left + edge : m.left - gap
    const left = Math.min(Math.max(edge, from), innerWidth - n.width - edge)
    setAt({ top, left })

    const close = () => setAsking(false)
    addEventListener('scroll', close, true)
    return () => removeEventListener('scroll', close, true)
  }, [asking])

  return (
    <div
      className="at-field"
      data-kind={control.type}
      data-unset={unset || undefined}
      data-optional={optional || undefined}
      // On the row itself, never a wrapper: `tweaks.css` lays a row out with
      // `.at-tweaks__knobs > .at-field`, and an element in between drops the label
      // gutter, the edge-to-edge hairline and the toggle's exception.
      data-state={control.state === true || undefined}
    >
      <div className="at-field__head">
        {/* Inside the label, not beside it: as a sibling on the line the mark was
            a flex item of its own, so in the 84px label gutter it was pushed
            onto a second line while the word it belongs to sat on the first.
            Inline, it follows the last word wherever the words wrap to. */}
        <span className="at-field__label">
          {label}
          {/* Before the hint mark, because it qualifies the name and the hint answers
              about it — and inline, so it follows the last word wherever that wraps. */}
          {glyph !== undefined && <span className="at-field__mark">{glyph}</span>}
          {control.hint && (
            <span className="at-field__ask">
              <button
                type="button"
                ref={askRef}
                aria-label={`About ${label}`}
                aria-expanded={asking}
                onMouseEnter={() => ask(true)}
                onMouseLeave={() => ask(false)}
                onFocus={() => ask(true)}
                onBlur={() => ask(false)}
              >
                ?
              </button>
              {asking && (
                <span
                  className="at-field__note"
                  role="tooltip"
                  ref={noteRef}
                  // Hidden for the one frame between mounting and being measured.
                  style={at ? { top: at.top, left: at.left } : { visibility: 'hidden' }}
                >
                  {control.hint}
                </span>
              )}
            </span>
          )}
        </span>
        {/* A boolean has no control of its own to put below, so the switch is the
            only thing that shares the label's line. */}
        {/* A toggle's control lives in the head, so its square does too — after the
            switch, on the same right edge every other row puts it on. */}
        {control.type === 'toggle' && (
          <Switch on={Boolean(shown)} onChange={(next) => send(next)} />
        )}
        {control.type === 'toggle' && optional && (
          <Void on={unset} onToggle={() => onChange(unset ? defaultValue(control) : null)} />
        )}
      </div>

      {control.type === 'range' && (
        <Gauge
          min={control.min}
          max={control.max}
          step={control.step ?? 1}
          unit={control.unit ?? ''}
          value={Number(shown)}
          onChange={send}
        />
      )}

      {control.type === 'enum' && (
        <Enum
          names={Object.keys(control.options)}
          value={String(shown)}
          onChange={send}
          open={open}
          onToggle={onToggle}
          {...(optional ? { unset: { on: unset, onSelect: () => onChange(null) } } : {})}
        />
      )}

      {control.type === 'color' && (
        <Colour
          options={control.options}
          free={control.free}
          value={String(shown)}
          onChange={send}
          open={open}
          onToggle={onToggle}
          {...(optional ? { unset: { on: unset, onSelect: () => onChange(null) } } : {})}
        />
      )}

      {control.type === 'text' && (
        <Paper value={String(shown)} placeholder={control.placeholder} onChange={send} />
      )}

      {/*
        The square, for the controls that are not lists.
        An enum and a palette admit absence as one more row inside themselves — a choice
        among choices, which is what it is there. A slider, a switch and a textarea have
        no row to grow, so they get an action beside them instead: one fixed square, one
        size, on a common right edge, never scaling with the control it sits by.

        A colour is on both sides of that line, which is why the test is its `options`
        rather than its type: a palette is a list and grows the row, a free colour is a
        bar and takes the square. Reading it as one control cost the free colour its
        escape entirely — excluded from the square on the strength of a row it never had.
      */}
      {optional &&
        control.type !== 'enum' &&
        control.type !== 'toggle' &&
        !(control.type === 'color' && control.options !== undefined) && (
          <Void on={unset} onToggle={() => onChange(unset ? defaultValue(control) : null)} />
        )}
    </div>
  )
}
