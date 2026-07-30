import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { useDrag, type Offset } from '../lib/drag'
import {
  defaults,
  groupsOf,
  labelFor,
  optionLabel,
  optionValue,
  type Control,
  type Controls,
  type Values,
} from '../lib/controls'
import { encodeValues } from '../lib/state'
import { Glyph } from './Glyph'

type Props = {
  variantId: string
  /** What the design calls itself, from its `meta` export. */
  title: string
  controls: Controls
  values: Values
  onChange: (values: Values) => void
  offset: Offset
  onMove: (offset: Offset) => void
  onClose: () => void
}

function Field({
  name,
  control,
  value,
  onChange,
}: {
  name: string
  control: Control
  value: string | number | boolean
  onChange: (v: string | number | boolean) => void
}) {
  const label = labelFor(name, control)

  if (control.type === 'toggle') {
    return (
      <div className="at-field">
        <label className="at-switch">
          <span className="at-field__label">{label}</span>
          <input type="checkbox" checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} />
        </label>
        {control.hint && <div className="at-field__hint">{control.hint}</div>}
      </div>
    )
  }

  const unit = 'unit' in control && control.unit ? control.unit : ''

  return (
    <div className="at-field">
      <div className="at-field__head">
        <span className="at-field__label">{label}</span>
        {(control.type === 'range' || control.type === 'number') && (
          <span className="at-field__value">
            {value}
            {unit}
          </span>
        )}
      </div>

      {control.type === 'range' && (
        <input
          type="range"
          min={control.min}
          max={control.max}
          step={control.step ?? 1}
          value={Number(value)}
          onChange={(e) => onChange(Number(e.target.value))}
        />
      )}

      {control.type === 'number' && (
        <input
          type="number"
          min={control.min}
          max={control.max}
          step={control.step ?? 1}
          value={Number(value)}
          onChange={(e) => onChange(Number(e.target.value))}
        />
      )}

      {control.type === 'color' && (
        <div className="at-swatch">
          <input type="color" value={String(value)} onChange={(e) => onChange(e.target.value)} />
          <input
            type="text"
            value={String(value)}
            spellCheck={false}
            onChange={(e) => onChange(e.target.value)}
          />
        </div>
      )}

      {control.type === 'select' && (
        <select value={String(value)} onChange={(e) => onChange(e.target.value)}>
          {control.options.map((option) => (
            <option key={optionValue(option)} value={optionValue(option)}>
              {optionLabel(option)}
            </option>
          ))}
        </select>
      )}

      {control.type === 'text' &&
        (control.multiline ? (
          <textarea
            value={String(value)}
            placeholder={control.placeholder}
            onChange={(e) => onChange(e.target.value)}
          />
        ) : (
          <input
            type="text"
            value={String(value)}
            placeholder={control.placeholder}
            onChange={(e) => onChange(e.target.value)}
          />
        ))}

      {control.hint && <div className="at-field__hint">{control.hint}</div>}
    </div>
  )
}

/** Keep at least this much of the card on screen, whatever it is dragged at. */
const KEEP_VISIBLE = 80

export function Tweaks({ variantId, title, controls, values, onChange, offset, onMove, onClose }: Props) {
  const [status, setStatus] = useState<{ text: string; tone?: 'error' } | null>(null)
  const [saving, setSaving] = useState(false)
  const cardRef = useRef<HTMLElement>(null)

  /*
   * offsetLeft/offsetTop report the *laid out* position, excluding transforms —
   * so they give the card's resting place regardless of how it is anchored, and
   * the drag offset stays a pure delta on top. Reading getBoundingClientRect
   * instead would fold the current transform back into the measurement.
   */
  const clamp = useCallback((next: Offset): Offset => {
    const el = cardRef.current
    const parent = el?.offsetParent as HTMLElement | null
    if (!el || !parent) return next

    const left = el.offsetLeft + next.x
    const top = el.offsetTop + next.y
    const maxLeft = Math.max(0, parent.clientWidth - el.offsetWidth)
    const maxTop = Math.max(0, parent.clientHeight - KEEP_VISIBLE)

    return {
      x: Math.min(maxLeft, Math.max(0, left)) - el.offsetLeft,
      y: Math.min(maxTop, Math.max(0, top)) - el.offsetTop,
    }
  }, [])

  const drag = useDrag({ initial: offset, clamp, onSettle: onMove })

  // The stored offset was clamped against whatever window it was saved from.
  useLayoutEffect(() => {
    drag.reclamp()
  }, [drag.reclamp])

  const groups = groupsOf(controls)

  async function save() {
    setSaving(true)
    setStatus({ text: 'saving…' })
    try {
      const res = await fetch('/__atelier/save', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ variantId, values }),
      })
      const body = await res.json()
      if (!body.ok) throw new Error(body.error ?? 'save failed')
      setStatus({ text: body.png ? `${body.json}\n${body.png}` : body.json })
    } catch (err) {
      setStatus({ text: (err as Error).message, tone: 'error' })
    } finally {
      setSaving(false)
    }
  }

  async function copy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text)
      setStatus({ text: `copied ${label}` })
    } catch {
      setStatus({ text: 'clipboard blocked', tone: 'error' })
    }
  }

  return (
    <aside
      ref={cardRef}
      className="at-tweaks"
      data-dragging={drag.dragging || undefined}
      style={{ transform: `translate(${drag.offset.x}px, ${drag.offset.y}px)` }}
    >
      <div
        className="at-tweaks__handle"
        {...drag.handleProps}
        onPointerDown={(event) => {
          // The close button lives inside the drag handle, and the handle calls
          // preventDefault to start a drag — which swallows the button's click.
          if ((event.target as HTMLElement).closest('.at-tweaks__close')) return
          drag.handleProps.onPointerDown(event)
        }}
      >
        <span className="at-tweaks__grip">
          <Glyph name="grip" size={12} />
        </span>
        <b>{title}</b>
        <span className="at-spacer" />
        <button type="button" className="at-tweaks__close" aria-label="Close tweaks" onClick={onClose}>
          <Glyph name="close" size={12} />
        </button>
      </div>

      <div className="at-tweaks__body">
        {groups.length === 0 && (
          <div className="at-group">
            <div className="at-field__hint">
              This variant exports no <code>controls</code>, so there is nothing to tweak.
            </div>
          </div>
        )}
        {groups.map(([group, entries]) => (
          <div className="at-group" key={group}>
            <div className="at-group__title">{group}</div>
            {entries.map(([key, control]) => (
              <Field
                key={key}
                name={key}
                control={control}
                value={values[key]}
                onChange={(v) => onChange({ ...values, [key]: v })}
              />
            ))}
          </div>
        ))}
      </div>

      <div className="at-tweaks__foot">
        <div className="at-tweaks__row">
          <button className="at-btn at-btn--primary" onClick={save} disabled={saving}>
            Save
          </button>
          <button
            className="at-btn"
            onClick={() => {
              onChange(defaults(controls))
              setStatus({ text: 'reset to defaults' })
            }}
          >
            Reset
          </button>
        </div>
        {/* The mockup drew only Save and Reset. Copy link encodes the entire
            tuned state into a URL and has no other home in this design. */}
        <div className="at-tweaks__row">
          <button
            className="at-btn"
            onClick={() => copy(JSON.stringify({ variant: variantId, values }, null, 2), 'JSON')}
          >
            Copy JSON
          </button>
          <button
            className="at-btn"
            onClick={() =>
              copy(
                `${location.origin}${location.pathname}?v=${encodeURIComponent(variantId)}&s=${encodeValues(values)}`,
                'link',
              )
            }
          >
            Copy link
          </button>
        </div>
        {/* Only present when there is something to say — reserving a line for it
            leaves dead space under the buttons the rest of the time. */}
        {status && (
          <div className="at-status" data-tone={status.tone}>
            {status.text}
          </div>
        )}
      </div>
    </aside>
  )
}
