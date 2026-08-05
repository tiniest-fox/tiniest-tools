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

/**
 * `useTweak` — the knob a design writes to itself.
 *
 * Props are one-way: the panel decides, the design draws. That is the right
 * default and it is what makes a design comparable to the one beside it. But a
 * design with a real control *in* it — a tab strip, a segmented switch — has a
 * second way of saying the same thing, and without this the two are separate:
 * clicking the tab does nothing, or it moves local state the panel cannot see
 * and the saved handoff does not record.
 *
 *   import { defineControls, useTweak, type Props } from 'atelier'
 *
 *   export const controls = defineControls({
 *     view: { type: 'enum', options: { list: 'list', grid: 'grid' }, default: 'list' },
 *   })
 *
 *   export default function Design({ view }: Props<typeof controls>) {
 *     const setView = useTweak('view')
 *     return (
 *       <Tabs value={view} onSelect={setView}>…</Tabs>
 *     )
 *   }
 *
 * The knob stays the single source of truth — the design holds no state, the
 * panel follows the click, `--set view=grid` still reaches the same state
 * without one, and the saved JSON says what was on screen. Which is also the
 * rule for what you pass it: **the option's name, not the value it resolves
 * to.** State records `grid`; the design received whatever `grid` maps to.
 * Writing the resolved value throws rather than rendering something subtly
 * wrong.
 *
 * A scope takes a dotted path — `useTweak('solid.bg')` — one level deep, like
 * the manifest.
 *
 * Re-exported here, and resolved by `atelier dev`, for the same reason
 * injection is: one import in a design, and one module instance behind it.
 */
export * from 'atelier/tweak'

export type ControlBase = {
  /** Panel label. Defaults to a title-cased round of the key. */
  label?: string
  /** Small print under the control. */
  hint?: string
  /**
   * What has to be true elsewhere for this knob to mean anything.
   *
   *   showIcon: { type: 'toggle', default: true },
   *   iconType: { type: 'enum', options: {…}, when: { showIcon: true } },
   *
   * Unsatisfied, the knob is **not drawn**. The panel lists it at the foot of its
   * section against what it is waiting on, so a knob that has gone is still
   * findable and still says what would bring it back.
   *
   * **The key is a path, read exactly as `useTweak` reads one** — a bare key is a
   * root knob, `scope.key` is a scoped one. A knob inside a scope that depends on
   * a sibling names it in full.
   *
   * The value is compared against **state** — an option's *name*, not what it
   * resolves to. `when: { size: 'lg' }`, never `when: { size: 'text-lg' }`.
   *
   * Every entry must hold, and a dependency whose own `when` fails counts as
   * failed, so a chain resolves to its first unmet link.
   *
   * Ask first whether it should be one control. `icon: { type: 'enum', options:
   * ['none', 'chevron', 'arrow'] }` makes the dependency impossible rather than
   * merely handled, costs a knob rather than a field, and adds no concept. It is
   * the cheaper fix where it fits, and it loses only "remember my choice while it
   * is switched off".
   */
  when?: Record<string, Primitive>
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

/* ------------------------------------------------------------------------- *
 * Colour arithmetic.
 *
 * Here because every round re-derives it and gets it wrong quietly. The
 * WCAG luminance formula was hand-written for `2026-08/palette-exhibit` and
 * shipped a bug — the blue channel skipped the gamma transform, so white came
 * out at luminance 19.34 instead of 1, and every ratio on the sheet was
 * inverted. It rendered. It looked plausible. Nothing failed.
 *
 * What is in here is arithmetic with a specification behind it: the WCAG 2.2
 * relative-luminance formula, and sRGB alpha compositing, which is what the
 * browser actually does. What is deliberately *not* in here is anything with a
 * taste in it — no `lighten`/`darken`, which mean nothing without naming a
 * colour space and an amount convention; no scale generator, because a modular
 * scale breaks downward and every mature system hand-tunes the small end, so
 * shipping one would make the generated version the path of least resistance.
 * ------------------------------------------------------------------------- */

/** `#abc`, `#aabbcc` and `#aabbccdd` all in; `[r, g, b, a]` out, a in 0..1. */
function parseHex(hex: string): [number, number, number, number] {
  const s = hex.trim().replace('#', '')
  const full =
    s.length === 3 || s.length === 4
      ? [...s].map((c) => c + c).join('')
      : s
  // The character check is not redundant with the length one: "#xyz" expands to
  // a well-formed-looking "xxyyzz", and `parseInt` would hand back NaN, which
  // propagates all the way to a `background: "#NaNNaNNaN"` that renders as
  // nothing and reports nothing.
  if ((full.length !== 6 && full.length !== 8) || !/^[0-9a-f]+$/i.test(full)) {
    throw new Error(`atelier: "${hex}" is not a hex colour`)
  }
  const n = Number.parseInt(full.slice(0, 6), 16)
  const a = full.length === 8 ? Number.parseInt(full.slice(6, 8), 16) / 255 : 1
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, a]
}

const hex2 = (n: number): string =>
  Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')

const toHex = (r: number, g: number, b: number): string => `#${hex2(r)}${hex2(g)}${hex2(b)}`

/** WCAG 2.2 relative luminance, 0 (black) to 1 (white). */
export function luminance(hex: string): number {
  const [r, g, b] = parseHex(hex)
  const lin = (v: number): number => {
    const s = v / 255
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

/**
 * WCAG 2.2 contrast ratio, 1 to 21. Order does not matter.
 *
 * Throws on a translucent input rather than quietly ignoring the alpha: the
 * ratio depends on what is behind it, so there is no answer to give. `blend`
 * is how you get the flat colour to measure.
 */
export function contrast(a: string, b: string): number {
  for (const c of [a, b]) {
    if (parseHex(c)[3] < 1) {
      throw new Error(`atelier: contrast("${a}", "${b}") — "${c}" is translucent, so its ratio depends on what is behind it. Flatten it with blend() first.`)
    }
  }
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

/** The same colour at `opacity`, as an 8-digit hex — what you put in the CSS. */
export function alpha(hex: string, opacity: number): string {
  const [r, g, b, a] = parseHex(hex)
  return `${toHex(r, g, b)}${hex2(Math.max(0, Math.min(1, opacity)) * a * 255)}`
}

/**
 * `fg` at `opacity` composited over `bg`, flattened — what the browser will
 * actually show, and the thing you can measure. sRGB, non-premultiplied, which
 * is the browser's own normal blending. Any alpha already on `fg` multiplies in.
 */
export function blend(fg: string, opacity: number, bg: string): string {
  const [fr, fg_, fb, fa] = parseHex(fg)
  const [br, bg_, bb] = parseHex(bg)
  const t = Math.max(0, Math.min(1, opacity)) * fa
  return toHex(br + (fr - br) * t, bg_ + (fg_ - bg_) * t, bb + (fb - bb) * t)
}

/**
 * `t` of the way from `a` to `b` — `mix(a, b, 0)` is `a`. Sugar over `blend`,
 * so there is no colour-space choice hiding in it: this is sRGB, the same as
 * `color-mix(in srgb, …)` and the same as every hand-written hex lerp. Two
 * distant hues go muddy through the middle, which is a property of the space
 * rather than a bug — tints and shades against white or black, the common case,
 * are unaffected.
 */
export function mix(a: string, b: string, t: number): string {
  return blend(b, t, a)
}

/**
 * Whichever ink is legible on `bg`, by measurement rather than by a lightness
 * guess. Defaults to near-black and white, and returns the *higher* ratio when
 * neither clears 4.5 — a caller that needs to know it failed should ask
 * `contrast` directly rather than have this quietly pick the least-bad one and
 * say nothing.
 */
export function readableOn(bg: string, inks: readonly string[] = ['#000000', '#ffffff']): string {
  let best = inks[0] ?? '#000000'
  let bestRatio = 0
  for (const ink of inks) {
    const r = contrast(ink, bg)
    if (r > bestRatio) [best, bestRatio] = [ink, r]
  }
  return best
}
