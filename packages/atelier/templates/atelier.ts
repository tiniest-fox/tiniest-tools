/**
 * atelier — control types and presets.
 *
 * Generated file. `atelier dev` rewrites it, so put nothing of your own here.
 * Variants import it relatively:  import { defineControls } from '../../atelier'
 */

export type ControlBase = {
  /** Panel label. Defaults to a title-cased version of the key. */
  label?: string
  /** Section heading in the panel. Defaults to "Options". */
  group?: string
  /** Small print under the control. */
  hint?: string
}

export type RangeControl = ControlBase & {
  type: 'range'
  min: number
  max: number
  step?: number
  /** Suffix used when the value is exposed as a CSS variable, e.g. 'px'. */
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

export type SelectControl = ControlBase & {
  type: 'select'
  options: readonly (string | { value: string; label?: string })[]
  default?: string
}

export type ToggleControl = ControlBase & { type: 'toggle'; default: boolean }

export type TextControl = ControlBase & {
  type: 'text'
  default: string
  placeholder?: string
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

/** Identity function that preserves literal types so `Props` can infer from them. */
export function defineControls<const T extends Controls>(controls: T): T {
  return controls
}

/**
 * A variant's `meta` export — what the design *is*, as opposed to what it can be
 * tweaked to. The gallery is built around it: the name titles the tile, the
 * claim sits under it, and the reasoning fills the rest of the cell.
 *
 *   export const meta = defineMeta({
 *     name: 'Quiet Ledger',
 *     claim: 'One column, receipt-like',
 *     why: 'Totals are the only thing anyone checks twice, so nothing competes with them. Costs you the at-a-glance comparison a table would give.',
 *     desktopOnly: true,
 *   })
 */
export type Meta = {
  /** What the design is called — "Bureau", not "Option A". Defaults to the filename. */
  name?: string
  /** One line: the position this design takes. A headline, not a sentence. */
  claim?: string
  /** Two or three sentences arguing for it, including what it gives up. */
  why?: string
  /** Narrowest viewport this design is meant for. Presets below it are disabled. */
  minWidth?: number
  /** Shorthand for `minWidth: 1024`. */
  desktopOnly?: boolean
}

export function defineMeta<const T extends Meta>(meta: T): T {
  return meta
}

type ValueOf<C> = C extends { type: 'range' | 'number' }
  ? number
  : C extends { type: 'toggle' }
    ? boolean
    : C extends { type: 'select'; options: readonly (infer O)[] }
      ? O extends string
        ? O
        : O extends { value: infer V }
          ? V
          : string
      : string

/** The props a variant receives, derived from its own control manifest. */
export type Props<T extends Controls> = { [K in keyof T]: ValueOf<T[K]> }

// ---------------------------------------------------------------------------
// Presets — spread these so the boring knobs cost one line instead of ten.
// Every value is also published as a CSS variable of the same name, so
// `style={{ fontSize: 'var(--fontSize)' }}` works without threading props.
// ---------------------------------------------------------------------------

type Overrides<T> = { [K in keyof T]?: T[K] extends { default: infer D } ? D : never }

function withDefaults<T extends Controls>(controls: T, overrides?: Overrides<T>): T {
  if (!overrides) return controls
  const out = { ...controls } as Controls
  for (const [key, value] of Object.entries(overrides)) {
    if (value !== undefined && out[key]) out[key] = { ...out[key], default: value } as Control
  }
  return out as T
}

export function typography(overrides?: Overrides<ReturnType<typeof typography>>) {
  return withDefaults(
    {
      fontFamily: {
        type: 'select',
        group: 'Typography',
        options: [
          { value: 'system-ui, sans-serif', label: 'System sans' },
          { value: 'Georgia, serif', label: 'Serif' },
          { value: 'ui-monospace, monospace', label: 'Mono' },
        ],
        default: 'system-ui, sans-serif',
      },
      fontSize: { type: 'range', group: 'Typography', min: 12, max: 32, step: 1, unit: 'px', default: 16 },
      lineHeight: { type: 'range', group: 'Typography', min: 1, max: 2.2, step: 0.05, default: 1.5 },
      letterSpacing: { type: 'range', group: 'Typography', min: -0.05, max: 0.15, step: 0.005, unit: 'em', default: 0 },
      fontWeight: { type: 'range', group: 'Typography', min: 300, max: 800, step: 100, default: 400 },
    } as const satisfies Controls,
    overrides,
  )
}

export function palette(overrides?: Overrides<ReturnType<typeof palette>>) {
  return withDefaults(
    {
      ink: { type: 'color', group: 'Color', label: 'Text', default: '#18181b' },
      muted: { type: 'color', group: 'Color', label: 'Muted text', default: '#71717a' },
      bg: { type: 'color', group: 'Color', label: 'Background', default: '#ffffff' },
      surface: { type: 'color', group: 'Color', label: 'Surface', default: '#f4f4f5' },
      accent: { type: 'color', group: 'Color', default: '#4f46e5' },
    } as const satisfies Controls,
    overrides,
  )
}

export function spacing(overrides?: Overrides<ReturnType<typeof spacing>>) {
  return withDefaults(
    {
      gap: { type: 'range', group: 'Spacing', min: 0, max: 64, step: 2, unit: 'px', default: 16 },
      padding: { type: 'range', group: 'Spacing', min: 0, max: 96, step: 4, unit: 'px', default: 32 },
      radius: { type: 'range', group: 'Spacing', min: 0, max: 32, step: 1, unit: 'px', default: 10 },
      maxWidth: { type: 'range', group: 'Spacing', label: 'Content width', min: 360, max: 1440, step: 20, unit: 'px', default: 880 },
    } as const satisfies Controls,
    overrides,
  )
}
