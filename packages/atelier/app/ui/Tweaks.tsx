import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { useDrag, type Offset } from '../lib/drag'
import { useMenu } from '../lib/useMenu'
import {
  defaults,
  defaultValue,
  sectionsOf,
  type Controls,
  type Primitive,
  type Values,
} from '../lib/controls'
import { isRecord } from '../lib/json'
import { encodeValues } from '../lib/state'
import { Field } from './Field'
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

/** Keep at least this much of the card on screen, whatever it is dragged at. */
const KEEP_VISIBLE = 80

/**
 * What the save route answered, read only as far as the status line shows it.
 * `res.json()` is `any`, and the two paths through this — a written file or a
 * failure to write one — are the difference between "saved" and a red line, so
 * neither should rest on an unchecked field.
 */
function readSave(body: unknown): { json: string; png: string | null } {
  if (!isRecord(body) || body['ok'] !== true) {
    const error = isRecord(body) && typeof body['error'] === 'string' ? body['error'] : null
    throw new Error(error ?? 'save failed')
  }
  return {
    json: typeof body['json'] === 'string' ? body['json'] : 'saved',
    png: typeof body['png'] === 'string' ? body['png'] : null,
  }
}

// Over the 100-line limit, like `App` and for the same reason: the panel is one
// card — drag, clamp, save, copy, and a section per scope — and the parts of it
// that could be lifted out are already in `Field` and `fields/`. See main.tsx.
// oxlint-disable-next-line eslint/max-lines-per-function
export function Tweaks({
  variantId,
  title,
  controls,
  values,
  onChange,
  offset,
  onMove,
  onClose,
}: Props) {
  const [status, setStatus] = useState<{ text: string; tone?: 'error' } | null>(null)
  const [saving, setSaving] = useState(false)
  const cardRef = useRef<HTMLElement>(null)

  /*
   * One open menu at a time, for the whole card rather than per field — two
   * dropdowns open at once in a 276px panel is two menus arguing for the same
   * room. `useMenu` is the header's, unchanged: it closes on Escape and on a
   * click outside whatever its ref is on, which here is the card.
   */
  const menu = useMenu()
  const holdCard = useCallback(
    (el: HTMLElement | null) => {
      cardRef.current = el
      menu.ref.current = el
    },
    [menu.ref],
  )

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
  const { reclamp } = drag

  // The stored offset was clamped against whatever window it was saved from.
  useLayoutEffect(() => {
    reclamp()
  }, [reclamp])

  const sections = sectionsOf(controls)

  /** One knob, in the subject or in a scope. Scopes are one level, so this is too. */
  const set = (scope: string | null, key: string, next: Primitive) => {
    // A pick is the end of the choice, so the menu it came from goes away. Lists
    // never opened one, and closing what is already closed costs nothing.
    menu.close()
    if (!scope) return onChange({ ...values, [key]: next })
    const current = (values[scope] ?? {}) as Record<string, Primitive>
    onChange({ ...values, [scope]: { ...current, [key]: next } })
  }

  async function save() {
    setSaving(true)
    setStatus({ text: 'saving…' })
    try {
      const res = await fetch('/__atelier/save', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ variantId, values }),
      })
      const saved = readSave(await res.json())
      setStatus({ text: saved.png === null ? saved.json : `${saved.json}\n${saved.png}` })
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
      ref={holdCard}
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
          // An open menu is laid out inside the body it belongs to, so it travels
          // with the card — but a menu you are dragging is one you are done with.
          menu.close()
          drag.handleProps.onPointerDown(event)
        }}
      >
        <span className="at-tweaks__grip">
          <Glyph name="grip" size={12} />
        </span>
        <b>{title}</b>
        <span className="at-spacer" />
        <button
          type="button"
          className="at-tweaks__close"
          aria-label="Close tweaks"
          onClick={onClose}
        >
          <Glyph name="close" size={12} />
        </button>
      </div>

      <div className="at-tweaks__body">
        {sections.length === 0 && (
          <div className="at-group">
            <div className="at-field__hint">
              This variant exports no <code>controls</code>, so there is nothing to tweak.
            </div>
          </div>
        )}
        {/* The unscoped section is the design itself and needs no heading — the
            card is already titled with its name. A heading below it names a part
            of the design you could point at on screen. */}
        {sections.map((section) => (
          <div className="at-group" key={section.scope ?? ''}>
            {section.scope && <div className="at-group__title">{section.scope}</div>}
            {section.entries.map(([key, control]) => {
              // A knob the stored state has never held falls back to its own
              // default, which is what `reconcile` would have put there anyway.
              const stored = section.scope
                ? ((values[section.scope] ?? {}) as Record<string, Primitive>)[key]
                : (values[key] as Primitive | undefined)
              const scoped = stored ?? defaultValue(control)
              // Scoped, because two scopes may each declare a `radius`.
              const id = section.scope ? `${section.scope}.${key}` : key
              return (
                <Field
                  key={key}
                  name={key}
                  control={control}
                  value={scoped}
                  onChange={(v) => set(section.scope, key, v)}
                  open={menu.open === id}
                  onToggle={() => menu.toggle(id)}
                />
              )
            })}
          </div>
        ))}
      </div>

      <div className="at-tweaks__foot">
        <div className="at-tweaks__row">
          <button className="at-btn at-btn--primary" onClick={() => void save()} disabled={saving}>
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
            onClick={() =>
              void copy(JSON.stringify({ variant: variantId, values }, null, 2), 'JSON')
            }
          >
            Copy JSON
          </button>
          <button
            className="at-btn"
            onClick={() =>
              void copy(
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
