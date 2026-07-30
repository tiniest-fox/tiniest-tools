import { useState } from 'react'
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

type Props = {
  variantId: string
  /** What the design calls itself, from its `meta` export. */
  title: string
  controls: Controls
  values: Values
  onChange: (values: Values) => void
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
          <input
            type="checkbox"
            checked={Boolean(value)}
            onChange={(e) => onChange(e.target.checked)}
          />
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
          <input
            type="color"
            value={String(value)}
            onChange={(e) => onChange(e.target.value)}
          />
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

export function Panel({ variantId, title, controls, values, onChange }: Props) {
  const [status, setStatus] = useState<{ text: string; tone?: 'error' } | null>(null)
  const [saving, setSaving] = useState(false)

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
    <aside className="at-panel">
      <div className="at-panel__head">
        <b>{title}</b>
        <span>{variantId}</span>
      </div>

      <div className="at-panel__body">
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

      <div className="at-panel__foot">
        <div className="at-panel__row">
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
        <div className="at-panel__row">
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
        <div className="at-status" data-tone={status?.tone}>
          {status?.text ?? ''}
        </div>
      </div>
    </aside>
  )
}
