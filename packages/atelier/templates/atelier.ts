/**
 * atelier — the control manifest.
 *
 * Generated file. `atelier dev` rewrites it, so put nothing of your own here.
 * Designs import it by bare specifier:  import { defineControls } from 'atelier'
 *
 * A manifest is one level deep. Its root is the thing you are designing; a
 * nested object is a *scope* — a part of it that needs its own values for the
 * same knobs. Values reach the component as props and nothing else.
 */

/**
 * Injection — `inject`, the conditions (`text`, `when`, `all`/`any`/`not`), the
 * decorations (`around`, `inside`) and the tree helpers.
 *
 * Defined in the atelier package rather than here, and re-exported so a design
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
  /** Panel label. Defaults to a title-cased round of the key. */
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
  /**
   * With `options`, whether the palette also admits an arbitrary colour — an
   * "Other" row on the end of the list that opens the OS picker.
   *
   * Declare it only when the options resolve to colours. A palette of
   * `bg-brand-600` hands the design a class name, and an arbitrary hex reaching
   * the same prop is a broken class rather than a custom colour. The manifest
   * check objects to `free` on such a palette — `atelier shot` prints it — rather
   * than letting the design render unstyled with nothing said anywhere.
   */
  free?: boolean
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
 * A design's `meta` export — what the design *is*, as opposed to what it can be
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
  /** Page or widget, and if a widget, how wide and on what. Defaults to a page. */
  frame?: Frame
  /** Narrowest viewport this design is meant for. Pages only. */
  minWidth?: number
  /** Shorthand for `minWidth: 1024`. */
  desktopOnly?: boolean
}

/**
 * A widget's frame: what it is, and what it is judged on.
 *
 * A page's width comes from the chrome — it gets the viewport presets, zoom and
 * fit, and no caption, because it fills its frame. A widget's width comes from
 * the design, and it gets paper, a ground, a caption and siblings on one sheet.
 * That is the whole difference; which one a design wants is a judgement about
 * what is being looked at rather than a fact about the component. Responsiveness
 * is one reason to want a page, not the definition of one.
 *
 *   export const meta = defineMeta({
 *     name: 'Gauge',
 *     claim: 'The value rides the track',
 *     why: '…',
 *     frame: { width: 296, ground: '#ffffff' },
 *   })
 *
 * The ground belongs to the *design*. A harness that picks the surface changes
 * what it is showing you: a control whose argument is pale text on white is a
 * different control on grey, and it would have been the harness that decided so.
 */
export type WidgetFrame = {
  /**
   * The width to show it at, in px. **A choice about the exhibit rather than a
   * measurement of the component** — plenty of real UI is fluid, and picking 900
   * for a row that stretches is the same kind of decision as picking its ground.
   * Nothing measures it for you: shrink-wrapping needs a two-pass measure and
   * stops meaning anything the moment a design says `width: 100%`. Defaults
   * to 360. Static, so it cannot be a knob — a part shown at three widths is
   * three specimens.
   */
  width?: number
  /** The mini canvas behind it. Omit for the themed product ground. */
  ground?: string
  /** Space between the widget and its canvas edge. Defaults to 24. */
  pad?: number
}

/** `'page'` is the default and the old behaviour: the design fills the viewport. */
export type Frame = 'page' | 'widget' | WidgetFrame

export function defineMeta<const T extends Meta>(meta: T): T {
  return meta
}

/**
 * Several widgets from one design — the layer below a design.
 *
 * A design's default export is one widget: one frame, one width, one ground, one
 * page of paper. A design that wants four — a field at rest, focused, in error
 * and disabled, each judged on its own ground — can draw all four inside that
 * one frame, but then it is a small *page* containing four things rather than
 * four widgets. One frame means one width and one ground, and the chrome cannot
 * lay the parts out, caption them or measure them apart.
 *
 * `specimens` makes each one its own framed thing. Export it *instead of* a
 * default export:
 *
 *   export const specimens = defineSpecimens(controls, {
 *     rest:  { claim: 'Nothing happening',   render: (v) => <Field v={v} /> },
 *     focus: { claim: 'Reaching for it',     render: (v) => <Field v={v} focus /> },
 *     error: { claim: 'With the message',    render: (v) => <Field v={v} bad /> },
 *   })
 *
 * Each gets its own iframe, its own paper and its own caption, laid out by the
 * chrome — the same machinery that lays out the round's bench, because at that
 * point they are the same thing from two sides: N designs compared, and one
 * design seen N ways.
 *
 * A specimen inherits the design's `meta.frame` unless it declares its own, so a
 * design that is 260px wide says so once.
 *
 * `controls` is passed as the first argument only to tie the props type: the
 * manifest cannot be inferred from the specimens, and passing it is cheaper than
 * writing `defineSpecimens<typeof controls>` at every call.
 */
export function defineSpecimens<const C extends Controls, const T extends SpecimensOf<C>>(
  controls: C,
  specimens: T,
): T {
  void controls
  return specimens
}

export type Specimen<C extends Controls> = {
  /** What this one is called. Defaults to a title-cased key. */
  name?: string
  /** One line: what this specimen is showing. */
  claim?: string
  /** Two or three sentences arguing for it, including what it gives up. */
  why?: string
  /**
   * Its own frame. Falls back to the design's `meta.frame`, and then to the
   * widget defaults — **a specimen is a widget.** Not because a page is too
   * big: a page takes its width from the chrome, so there is no number for the
   * sheet to lay it out at. Candidates that are whole pages want to be separate
   * designs, where each gets its own claim and its own reasoning.
   *
   * Width is a viewing condition, so a wide set is fine — the sheet wraps, and
   * specimens too wide to sit beside each other fall into a column with their
   * papers and captions intact.
   */
  frame?: 'widget' | WidgetFrame
  /**
   * The scopes belonging to this specimen alone — what the handoff carries when
   * you copy *this one* off the bench.
   *
   * Specimens change the render, never the manifest: one file is one `controls`
   * export and one saved file, so a knob only one specimen needs still sits in
   * the shared manifest and still reaches the artifact. Which of them apply
   * cannot be inferred from any render — that `framed` owns `edge` and `shadow`
   * is only knowable here.
   *
   * Most sets need none: four states of one field are drawn from the same knobs,
   * so there is nothing to attribute. Declare it when the specimens are
   * *competing* rather than co-existing.
   */
  scopes?: readonly string[]
  /** Rendered with exactly the props a default export would receive. */
  render: (props: Props<C>) => unknown
}

export type SpecimensOf<C extends Controls> = Record<string, Specimen<C>>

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
 * The props a design receives, derived from its own manifest. A scope arrives
 * as a nested object:
 *
 *   export default function Design({ pad, solid }: Props<typeof controls>) {
 *     return <button className={`${pad} ${solid.bg}`} data-atelier="solid" />
 *   }
 */
export type Props<T extends Controls> = {
  [K in keyof T]: T[K] extends Control
    ? ValueOf<T[K]>
    : { [J in keyof T[K]]: ValueOf<T[K][J]> }
}
