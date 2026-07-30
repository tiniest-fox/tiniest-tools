/**
 * The control manifest is the contract between a variant file and the panel.
 * A variant exports `controls`; everything the panel renders is derived from it.
 */

export type ControlBase = {
  /** Human label. Defaults to a title-cased version of the key. */
  label?: string
  /** Panel section this control is filed under. Defaults to "Options". */
  group?: string
  /** Extra help text under the control. */
  hint?: string
}

export type RangeControl = ControlBase & {
  type: 'range'
  min: number
  max: number
  step?: number
  /** Appended when the value is exposed as a CSS variable, e.g. "px" or "rem". */
  unit?: string
  default: number
}

export type NumberControl = ControlBase & {
  type: 'number'
  min?: number
  max?: number
  step?: number
  unit?: string
  default: number
}

export type ColorControl = ControlBase & { type: 'color'; default: string }

export type SelectOption = string | { value: string; label?: string }
export type SelectControl = ControlBase & {
  type: 'select'
  options: SelectOption[]
  default?: string
}

export type ToggleControl = ControlBase & { type: 'toggle'; default: boolean }

export type TextControl = ControlBase & {
  type: 'text'
  default: string
  placeholder?: string
  /** Render as a textarea instead of a single-line input. */
  multiline?: boolean
}

export type Control =
  | RangeControl
  | NumberControl
  | ColorControl
  | SelectControl
  | ToggleControl
  | TextControl

export type Controls = Record<string, Control>
export type Values = Record<string, string | number | boolean>

/**
 * A variant's optional `meta` export. Nothing here is required — it exists so a
 * design can say what it is *for*, rather than the harness assuming every design
 * is meant to survive a 390px phone.
 */
export type Meta = {
  /** Narrowest viewport this design is meant for. Presets below it are disabled. */
  minWidth?: number
  /** Shorthand for `minWidth: 1024`. */
  desktopOnly?: boolean
}

/** Resolve a variant's declared floor, in px. Zero means "no claim, show everything". */
export function minWidthOf(meta: Meta | undefined | null): number {
  if (!meta) return 0
  if (typeof meta.minWidth === 'number') return meta.minWidth
  return meta.desktopOnly ? 1024 : 0
}

export function optionValue(o: SelectOption): string {
  return typeof o === 'string' ? o : o.value
}

export function optionLabel(o: SelectOption): string {
  return typeof o === 'string' ? o : (o.label ?? o.value)
}

export function defaultValue(control: Control): string | number | boolean {
  if (control.type === 'select') {
    return control.default ?? optionValue(control.options[0])
  }
  return control.default
}

export function defaults(controls: Controls): Values {
  const out: Values = {}
  for (const [key, control] of Object.entries(controls)) {
    out[key] = defaultValue(control)
  }
  return out
}

/** Merge stored values over defaults, dropping keys whose control no longer exists. */
export function reconcile(controls: Controls, stored: Values | null | undefined): Values {
  const base = defaults(controls)
  if (!stored) return base
  for (const key of Object.keys(base)) {
    if (key in stored) base[key] = stored[key]
  }
  return base
}

export function labelFor(key: string, control: Control): string {
  if (control.label) return control.label
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[-_]+/g, ' ')
    .replace(/^./, (c) => c.toUpperCase())
}

/** Values are handed to variants twice: as props, and as CSS custom properties. */
export function cssVariables(controls: Controls, values: Values): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [key, control] of Object.entries(controls)) {
    const value = values[key]
    if (value === undefined) continue
    const unit = 'unit' in control && control.unit ? control.unit : ''
    out[`--${key}`] = typeof value === 'number' ? `${value}${unit}` : String(value)
  }
  return out
}

export function groupsOf(controls: Controls): Array<[string, Array<[string, Control]>]> {
  const groups = new Map<string, Array<[string, Control]>>()
  for (const entry of Object.entries(controls)) {
    const group = entry[1].group ?? 'Options'
    if (!groups.has(group)) groups.set(group, [])
    groups.get(group)!.push(entry)
  }
  return [...groups.entries()]
}
