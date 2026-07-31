/**
 * One knob: a label, a readout, the control, and whatever hint it carries.
 *
 * The five controls are settled designs, ported from
 * `.atelier/2026-07/tweak-inputs/v1/`. Each one lives in `fields/` with the
 * argument for it at the top of the file. This is only the row they sit in, and
 * the rule about what goes in the corner:
 *
 *   - a **range** puts its number in the middle of its own field, so the corner
 *     stays empty rather than saying it twice
 *   - an **enum** and a **colour** put the chosen name or hex there, because the
 *     control shows the choice and the corner shows the value it stands for
 *   - a **toggle** has no value to read out, so the switch takes the corner
 *   - **text** is the value, at length, immediately underneath
 */

import { colorSwatch, labelFor, type Control, type Primitive } from '../lib/controls'
import { Colour } from './fields/Colour'
import { Enum } from './fields/Enum'
import { Gauge } from './fields/Range'
import { Paper } from './fields/Text'
import { Switch } from './fields/Toggle'

type Props = {
  name: string
  control: Control
  value: Primitive
  onChange: (next: Primitive) => void
  /** Whether this field's menu is the one open — at most one is, panel-wide. */
  open: boolean
  onToggle: () => void
}

/** What sits in the corner of the label line, if anything. */
function readout(control: Control, value: Primitive): string | null {
  if (control.type === 'enum') return String(value) || '—'
  if (control.type === 'color') {
    // Read off the control rather than through `optionsOf`, which answers for
    // both types and so cannot promise a colour's pair.
    const option = control.options?.[String(value)]
    return option ? colorSwatch(option) : String(value)
  }
  return null
}

export function Field({ name, control, value, onChange, open, onToggle }: Props) {
  const label = labelFor(name, control)
  const corner = readout(control, value)

  return (
    <div className="at-field" data-kind={control.type}>
      <div className="at-field__head">
        <span className="at-field__label">{label}</span>
        {corner && <span className="at-field__value">{corner}</span>}
        {control.type === 'toggle' && (
          <Switch on={Boolean(value)} onChange={(next) => onChange(next)} />
        )}
      </div>

      {control.type === 'range' && (
        <Gauge
          min={control.min}
          max={control.max}
          step={control.step ?? 1}
          unit={control.unit ?? ''}
          value={Number(value)}
          onChange={onChange}
        />
      )}

      {control.type === 'enum' && (
        <Enum
          names={Object.keys(control.options)}
          value={String(value)}
          onChange={onChange}
          open={open}
          onToggle={onToggle}
        />
      )}

      {control.type === 'color' && (
        <Colour
          options={control.options}
          value={String(value)}
          onChange={onChange}
          open={open}
          onToggle={onToggle}
        />
      )}

      {control.type === 'text' && (
        <Paper value={String(value)} placeholder={control.placeholder} onChange={onChange} />
      )}

      {control.hint && <div className="at-field__hint">{control.hint}</div>}
    </div>
  )
}
