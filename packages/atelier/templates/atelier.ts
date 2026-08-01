/**
 * atelier — the control manifest.
 *
 * Generated file. `atelier dev` rewrites it, so put nothing of your own here.
 * Variants import it by bare specifier:  import { defineControls } from 'atelier'
 *
 * A manifest is one level deep. Its root is the thing you are designing; a
 * nested object is a *scope* — a part of it that needs its own values for the
 * same knobs. Values reach the component as props and nothing else.
 */

/**
 * Injection — `inject`, the conditions (`text`, `when`, `all`/`any`/`not`), the
 * decorations (`around`, `inside`) and the tree helpers.
 *
 * Defined in the atelier package rather than here, and re-exported so a variant
 * has one import. `export *` rather than a named list on purpose: this file is
 * outside tsconfig and outside the linter, so a curated list is a hand-kept
 * duplicate that would drift silently and break every host repo on a rename.
 *
 * It is also why this file no longer resolves outside `atelier dev` — the
 * specifier below is one the dev server provides. Keep `.atelier` out of the
 * host's tsconfig; `atelier init` says so, and this is the reason.
 */
export * from 'atelier/inject'

export type ControlBase = {
  /** Panel label. Defaults to a title-cased version of the key. */
  label?: string
  /** Small print under the control. */
  hint?: string
}

export type RangeControl = ControlBase & {
  type: 'range'
  min: number
  max: number
  step?: number
  /**
   * Display-only: the suffix the panel shows beside the number. The component
   * receives a bare number and composes its own units — `` `${size}px` ``.
   */
  unit?: string
  default: number
}

export type Primitive = string | number | boolean

/**
 * A *fat* option — one name carrying several values that travel together:
 *
 *   face: {
 *     type: 'enum',
 *     options: {
 *       rockwell: { family: 'Rockwell, Georgia, serif', size: 34, tracking: -0.02 },
 *       xenon:    { family: "'Monaspace Xenon', monospace", size: 30, tracking: 0.01 },
 *     },
 *     default: 'rockwell',
 *   }
 *
 * The design receives the whole bundle — `face.family`, `face.size` — while
 * saved state still records `"rockwell"`. Use it where the values genuinely
 * travel together: a typeface and its optical numbers, a density and the four
 * spacings it implies. It locks what it carries, so a design that needs to nudge
 * one of them afterwards declares that override as its own knob.
 *
 * Every option of one enum must carry the same keys; `atelier shot` says so
 * otherwise, because a bundle missing one hands the design `undefined` and the
 * design draws anyway.
 */
export type Bundle = Record<string, Primitive>

/**
 * `name: value` — the name is what saved JSON records and what the panel shows,
 * the value is what the component receives.
 *
 * In a closed design space the value is a class name from the real system
 * (`{ sm: 'text-sm', lg: 'text-lg' }`), which is why it must be written out in
 * full: Tailwind's scanner cannot see a class assembled at runtime.
 */
export type EnumOption = string | Bundle
export type Options = Record<string, EnumOption>

/**
 * A colour option carries its own swatch when the value is not itself a colour.
 * The panel has no access to the host repo's theme, so `bg-brand-600` can only
 * be drawn if the design says what it looks like.
 *
 * A record here is that pair and never a bundle: colour is the one type with a
 * preview, and the design receives `value` alone. Fat options are `enum` only.
 */
export type ColorOption = string | { value: string; swatch: string }
export type ColorOptions = Record<string, ColorOption>

export type ColorControl = ControlBase & {
  type: 'color'
  /** Present → a fixed palette. Absent → a free picker. */
  options?: ColorOptions
  /** A colour, or — when `options` are present — one of their names. */
  default: string
}

export type EnumControl = ControlBase & {
  type: 'enum'
  options: Options
  /** One of the option names. Defaults to the first declared. */
  default?: string
}

export type ToggleControl = ControlBase & { type: 'toggle'; default: boolean }

/** The panel's text field is always two lines, growing to fit what you type. */
export type TextControl = ControlBase & {
  type: 'text'
  default: string
  placeholder?: string
}

export type Control = RangeControl | ColorControl | EnumControl | ToggleControl | TextControl

/**
 * A named part of the design. Every scope must appear in the markup as
 * `data-atelier="<name>"`, so the panel section and the thing on screen are the
 * same thing.
 */
export type Scope = Record<string, Control>

export type Controls = Record<string, Control | Scope>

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

/**
 * An enum's props type is read off its own options, so a fat one arrives as the
 * bundle it declared — `face.size` is a number because the manifest said so.
 */
type ValueOf<C> = C extends { type: 'range' }
  ? number
  : C extends { type: 'toggle' }
    ? boolean
    : C extends { type: 'enum'; options: infer O }
      ? O[keyof O]
      : string

/**
 * The props a variant receives, derived from its own manifest. A scope arrives
 * as a nested object:
 *
 *   export default function Variant({ pad, solid }: Props<typeof controls>) {
 *     return <button className={`${pad} ${solid.bg}`} data-atelier="solid" />
 *   }
 */
export type Props<T extends Controls> = {
  [K in keyof T]: T[K] extends Control
    ? ValueOf<T[K]>
    : { [J in keyof T[K]]: ValueOf<T[K][J]> }
}
