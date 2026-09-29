import type { ReactNode } from 'react'

/**
 * The control manifest is the contract between a design file and the panel.
 * A design exports `controls`; everything the panel renders is derived from it.
 *
 * A manifest is one level deep. Its root is the thing being designed; a nested
 * object is a *scope* — a named part of it, which must also appear in the markup
 * as `data-atelier="<name>"`.
 *
 * Two representations travel around, and keeping them apart matters:
 *
 *   - **State** — what the panel edits, what localStorage and the URL carry, and
 *     what `saved/<design>.json` records. For a control with `options`, this is
 *     the option's *name* (`radius: "lg"`), because that is the word the design
 *     system uses and the word the handoff has to say.
 *   - **Props** — what the component is handed. `propsOf` resolves names through
 *     the options map, so the component receives `"rounded-lg"`.
 *
 * Keeping them apart is what makes a *fat* option cost almost nothing: a bundle
 * lives on the props side only, so state stays one name per knob and every walk
 * over it below is unchanged.
 */

export type ControlBase = {
  /**
   * The prop this knob stands for is `foo?:` — the knob may decline to send it.
   *
   * **Unset is not the same as empty, and not the same as the default.** A component
   * with `dot = true` in its own destructuring renders a dot when nobody passes one, so
   * a two-state toggle resting at `false` describes a component that does not exist.
   * Measured across one real client, eleven components have a default that is neither
   * false nor empty.
   *
   * Stored as `null`, and rendered by **omitting the key** rather than passing
   * `undefined`. Those are the same thing to a destructuring default and different to
   * `'loading' in props`, which is a real narrowing pattern — passing `undefined` leaves
   * the key present and resolves a discriminated union to the wrong branch.
   *
   * Set by the catalogue from the props type. A hand-written manifest may set it too.
   */
  optional?: boolean
  /**
   * A *state knob*: where you were standing rather than a decision about the
   * output. Which screen a prototype is on, whether its drawer is open, which tab
   * is showing. It stays a knob so `?s=`, the saved file and `atelier shot --set`
   * can name it. What reads the flag: the panel, which draws the root ones in a
   * pane of their own (`sectionsOf`) and marks a scoped one in place; the copied
   * `json`, which leaves it out (`handoffOf`), because nobody implements
   * `screen: "cart"`; and `atelier pick`, which keeps it live in the settled file
   * rather than freezing it with the decisions.
   *
   * Unrelated to whether the design writes it back through `useTweak`. A
   * prototype's spine can be panel-only, and a real control in the design can
   * write an output knob.
   */
  state?: boolean
  /** Human label. Defaults to a title-cased round of the key. */
  label?: string
  /** Extra help text under the control. */
  hint?: string
  /**
   * What has to be true elsewhere for this knob to mean anything.
   *
   *   showIcon: { type: 'toggle', default: true },
   *   iconType: { type: 'enum', options: {…}, when: { showIcon: true } },
   *
   * Unsatisfied, the knob is **not drawn** — the panel lists it at the foot of
   * its section against what it is waiting on instead. Settled in
   * `.atelier/2026-08/panel-inert/v1`, against dimming it, striking out its
   * control, and indenting it under its dependency. The header goes the other
   * way for its own cells (`notes/2026-07/the-exhibit.md`) and the difference is
   * the surface: removing a cell from a fixed row moves the layout, and removing
   * a row from a scrolling list costs nothing.
   *
   * **The key is a path, read exactly as `useTweak` reads one** — a bare key is a
   * root knob, `scope.key` is a scoped one. So a knob inside a scope that depends
   * on a sibling names it in full. One resolution rule in the codebase rather
   * than two, and `controlAt` already implements it.
   *
   * The value is compared against **state** — an option's *name*, not what it
   * resolves to — because that is what the panel holds and what the saved file
   * records. `when: { size: 'lg' }`, never `when: { size: 'text-lg' }`.
   *
   * **A list means any of them.** `when: { as: ['AsButton', 'AsLink'] }` is a knob that
   * applies under either, which is what a prop shared by two branches of a union props
   * type needs and what a single value cannot say. One value stays the common case and
   * reads better for it, so both are allowed rather than everything becoming a list.
   *
   * Every entry must hold, and a dependency whose own `when` fails counts as
   * failed, so a chain resolves to its first unmet link.
   */
  when?: Record<string, Primitive | Primitive[]>
}

export type RangeControl = ControlBase & {
  type: 'range'
  min: number
  max: number
  step?: number
  /** Display-only: the suffix shown beside the number. Designs compose their own units. */
  unit?: string
  default: number
}

export type Primitive = string | number | boolean

/**
 * A *fat* option: one name carrying several values that travel together.
 *
 * A typeface is not a drop-in — Baskerville at 13px reads two steps smaller than
 * Iowan at 13px — so picking a face has to bring its size, weight and tracking
 * with it. The bundle reaches the design whole; state still records only the
 * name, which is the same argument that keeps class strings in the manifest.
 *
 * It locks what it carries: once `rockwell` means 34/400/−0.02 there is nothing
 * left to nudge. Where a design needs to nudge afterwards it declares the
 * override knob itself, which is one line and says out loud that it is one.
 */
export type Bundle = Record<string, Primitive>

/** `name: value` — the name is recorded, the value is what the component gets. */
export type EnumOption = string | Bundle
export type Options = Record<string, EnumOption>

/**
 * A colour whose value is not itself a colour has to say what it looks like.
 *
 * This is *not* a fat option, and the difference is the control type rather than
 * the shape: a record on a `color` is the panel's chip, and the design receives
 * `value` alone. Colour is the one type with a preview, so it is the one type
 * whose options have a field the chrome reads — see `resolve`.
 */
export type ColorOption = string | { value: string; swatch: string }
export type ColorOptions = Record<string, ColorOption>

export type ColorControl = ControlBase & {
  type: 'color'
  /** Present → a fixed palette. Absent → a free picker. */
  options?: ColorOptions
  /**
   * A palette that also admits an arbitrary colour — the escape hatch.
   *
   * **Declared rather than assumed**, and the reason is the line above: a colour
   * option's value need not be a colour. A palette of `bg-brand-600` hands the
   * design a class name, and an arbitrary hex handed to the same prop is a broken
   * class rather than a custom colour — it renders unstyled and nothing says why,
   * because `resolve` passes an unrecognised value straight through. So the hatch
   * is opened one knob at a time, by an author who has looked at what their
   * options resolve to. `checkFree` reports it on a palette that would break —
   * reports rather than refuses, like every other check here: the panel still
   * draws what the manifest asked for, and the complaint is what tells you the
   * manifest was wrong.
   *
   * With it, state holds either an option's name or a colour, and which one is
   * knowable by looking: a name is in `options` and a colour is not. Settled in
   * `.atelier/2026-08/colour-escape/v1/custom-row.tsx`.
   */
  free?: boolean
  default: string
}

export type EnumControl = ControlBase & {
  type: 'enum'
  options: Options
  default?: string
}

export type ToggleControl = ControlBase & { type: 'toggle'; default: boolean }

/**
 * There is no `multiline` here any more.
 *
 * The settled text control is one shape — two lines, growing to fit — and it is
 * that shape for a one-word button label as much as for a paragraph, so the flag
 * had nothing left to switch. See `app/ui/fields/Text.tsx`.
 */
export type TextControl = ControlBase & {
  type: 'text'
  default: string
  placeholder?: string
}

export type Control = RangeControl | ColorControl | EnumControl | ToggleControl | TextControl

export type Scope = Record<string, Control>
export type Controls = Record<string, Control | Scope>

/**
 * A record here means a *scope*, and only ever that — a fat option is resolved
 * on the way to the props and never stored, so the shape still says which is
 * which without consulting the manifest.
 */
/**
 * What the panel is holding.
 *
 * `null` is **not sent** — the one value a knob can hold that is not a value. It is
 * outside `Primitive` on purpose, so nothing that reads a knob can mistake it for a
 * string, and it survives JSON, which is what lets a saved handoff and a `?s=` link both
 * carry it without a second encoding.
 */
export type Values = Record<string, Primitive | null | Record<string, Primitive | null>>

export const CONTROL_TYPES = ['range', 'color', 'enum', 'toggle', 'text'] as const

/**
 * A control is anything carrying one of the type tags; everything else at the
 * root is a scope. Nothing declares which it is — the shape says it.
 */
export function isControl(node: unknown): node is Control {
  if (!node || typeof node !== 'object') return false
  const type = (node as { type?: unknown }).type
  return typeof type === 'string' && (CONTROL_TYPES as readonly string[]).includes(type)
}

function isRecord(value: unknown): value is Record<string, Primitive> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

/**
 * A widget's frame: what it is, and what it is judged on.
 *
 * A page's width comes from the chrome — it gets the viewport presets, zoom and
 * fit, and no caption, because it fills its frame. A widget's width comes from
 * the design, and it gets paper, a ground, a caption and siblings on one sheet.
 * That is the whole difference, and which one a design wants is a judgement
 * about what is being looked at rather than a fact about the component.
 * Responsiveness is one reason to want a page, not the definition of one.
 *
 * The ground belongs to the *design* rather than to the chrome, and that is the
 * whole reason it is here. A harness that picks the surface changes what it is
 * showing you: a control whose argument is pale text on white is a different
 * control on grey, and it would have been the harness that decided so.
 */
export type WidgetFrame = {
  /**
   * The width to show it at, in px. **A choice about the exhibit rather than a
   * measurement of the component** — plenty of real UI is fluid, and picking 900
   * for a row that stretches is the same kind of decision as picking its ground.
   * Nothing measures it: shrink-wrapping needs a two-pass measure and stops
   * meaning anything the moment a design says `width: 100%`. Static, so it
   * cannot be a knob — see `resolveFrame`, which never sees a value.
   */
  width?: number
  /** The mini canvas behind it. Omit for the themed product ground. */
  ground?: string
  /** Space between the widget and its canvas edge. */
  pad?: number
}

/**
 * How a design is sized. Mirrors `templates/atelier.ts`, which has the argument.
 *
 * `'page'` fills the viewport. `'fit'` is laid out at the viewport too and only
 * *photographed* at what it painted — no paper, no ground, no caption, because
 * those belong to an exhibit and this is a measurement. A `WidgetFrame` declares
 * a width and gets all three.
 */
export type Frame = 'page' | 'fit' | 'widget' | WidgetFrame

/**
 * A design's optional `meta` export. Nothing here is required — it exists so a
 * design can say what it is *for*, rather than the harness assuming every design
 * is meant to survive a 390px phone.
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
  /** Narrowest viewport this design is meant for. Pages only — see `frameOf`. */
  minWidth?: number
  /** Shorthand for `minWidth: 1024`. */
  desktopOnly?: boolean
}

/**
 * One framed thing a design produces. A design may produce several.
 *
 * **The layer below a design**, and the unit the chrome actually frames:
 * study → round → design → specimen. A design is a *source* of specimens, one
 * by default, which is its default export and is every design written before
 * this existed.
 *
 * The default export is one widget in one frame on one page of paper. A design
 * that wants four — a field at rest, focused, in error and disabled, each judged
 * on its own ground — used to have to draw all four inside that single frame,
 * which makes it a small *page* containing four things rather than four widgets.
 * The difference is not cosmetic: one frame means one width, one ground and one
 * paper, and the chrome cannot lay the parts out, caption them, or measure them
 * apart.
 *
 * So a design may export `specimens` instead, and each one gets its own iframe,
 * its own frame declaration and its own paper. The chrome lays them out, the way
 * it lays out a group — because at that point they *are* the same thing seen
 * from two sides: a group is several designs to compare, and a specimen set is
 * one design seen several ways.
 */
export type Specimen = {
  /** What this one is called. Defaults to a title-cased key. */
  name?: string
  /** One line: what this specimen is showing. */
  claim?: string
  /** Two or three sentences arguing for it, including what it gives up. */
  why?: string
  /** Its own frame. Falls back to the design's `meta.frame`. */
  frame?: Frame
  /**
   * The scopes belonging to this specimen alone — what to hand over when the
   * handoff is *this one*.
   *
   * Specimens change the render, never the manifest: one file is one `controls`
   * export and one saved file, so a specimen needing a knob its siblings do not
   * puts that knob in the shared manifest and it reaches the handoff along with
   * everyone else's. Which of them apply cannot be inferred from any render —
   * that `framed` owns `edge` and `shadow` is only knowable here.
   *
   * Optional, and most sets need none: four states of one field are drawn from
   * the same knobs, so there is nothing to attribute. Declare it when the
   * specimens are *competing* rather than co-existing.
   */
  scopes?: readonly string[]
  /** Rendered with the same props the default export would receive. */
  render: (props: Record<string, unknown>) => ReactNode
}

export type Specimens = Record<string, Specimen>

/**
 * A specimen set with the drawing taken out — every specimen minus its `render`.
 *
 * What the *chrome* holds. It lays a set out, captions it and sizes the grid from
 * it, and it never draws one: the frames do that, each in its own document. So
 * the one field it cannot use is also the one field that cannot cross
 * `postMessage`, and dropping it is what lets the declarations travel as data.
 *
 * `Specimens` is assignable to this, which is the point — the frame keeps handing
 * `specimensOf` the real thing and nothing about that path changes.
 */
export type SpecimenDeclarations = Record<string, Omit<Specimen, 'render'>>

/** A widget's frame with every default filled in, or null for a page. */
export type ResolvedFrame = { width: number; ground: string | null; pad: number }

/** A widget nobody sized. Wide enough for a control, narrow enough to sit four across. */
const WIDGET_DEFAULTS: ResolvedFrame = { width: 360, ground: null, pad: 24 }

/**
 * A frame, normalised — null means a page.
 *
 * Three declared forms collapse to one resolved shape here so nothing downstream
 * has to know there were three.
 *
 * Takes the frame rather than the `meta` holding it, because a frame is a
 * property of a **specimen** and only defaults to the design's. The specimen is
 * the unit the chrome puts on a page of paper; a design is a source of one or
 * more of them.
 */
export function resolveFrame(frame: Frame | undefined): ResolvedFrame | 'fit' | null {
  if (frame === undefined || frame === 'page') return null
  // Carried through as the string it was written as. There is nothing to
  // normalise — a fit design declares no width, no ground and no padding, which
  // is the whole of what it is — and a caller that has to branch on it should
  // have to say so rather than read a width off an object that guessed one.
  if (frame === 'fit') return 'fit'
  if (frame === 'widget') return WIDGET_DEFAULTS
  return {
    width: frame.width ?? WIDGET_DEFAULTS.width,
    // Null and not a colour: the chrome paints the themed product ground, which
    // is a different answer in light and dark and cannot be written as one hex.
    ground: frame.ground ?? null,
    pad: frame.pad ?? WIDGET_DEFAULTS.pad,
  }
}

/** The design's own frame — what its specimens fall back to. */
export function frameOf(meta: Meta | undefined | null): ResolvedFrame | 'fit' | null {
  return resolveFrame(meta?.frame)
}

/**
 * The declared width, or null when there is not one — a page or a fit.
 *
 * Most callers only ever wanted this. Both of the frames without a width belong
 * on the stage, where the viewport decides, so collapsing them here keeps the
 * three-way branch to the two places that genuinely need it: the frame document,
 * which has to style the mount, and the capture, which has to measure it.
 */
export function widgetFrameOf(meta: Meta | undefined | null): ResolvedFrame | null {
  const frame = frameOf(meta)
  return frame === 'fit' ? null : frame
}

/**
 * Every specimen a design produces, as the chrome wants them.
 *
 * A design with no `specimens` export produces exactly one — itself — and that
 * is what keeps every existing design working: one design, one specimen, one
 * frame, unchanged. This returns null for that case; `key` is what the frame's
 * `?i=` carries for the rest.
 */
export type SpecimenCell = {
  /** The `?i=` this specimen answers to. Always a name — see `BenchCell`, whose
   *  `specimen` is null for the design that produces exactly itself. */
  key: string
  name: string
  claim: string | null
  why: string | null
  /**
   * Never null — **a specimen is a widget.** Not a claim about size: a page
   * takes its width from the chrome, so a specimen declaring one leaves the
   * sheet with no number to lay it out at. A design whose candidates are pages
   * wants to be several designs, where each gets its own claim and its own
   * argument. `checkSpecimens` says so; this is where the rule is enforced.
   *
   * Nothing here bounds the width. A wide set is a legitimate set — the sheet
   * wraps, so specimens too wide to sit beside each other stack into a column
   * and keep their papers and captions.
   */
  frame: ResolvedFrame
  /**
   * Scopes belonging to a *sibling* — what `forCell` drops when the handoff is
   * this one. Computed across the whole set, because "claimed by someone else"
   * is not a question a specimen can answer about itself.
   */
  drop: readonly string[]
}

export function specimensOf(
  meta: Meta | undefined | null,
  specimens: SpecimenDeclarations | undefined,
) {
  // `widgetFrameOf`, so a design declaring `frame: 'fit'` does not hand a
  // width-less frame down to specimens that need one. Fit is a page-shaped
  // answer for this purpose: the sheet has no number to lay a track out at, so
  // the specimens fall through to the widget defaults exactly as they would
  // under a design declaring a page. `checkSpecimens` reports the contradiction.
  const own = widgetFrameOf(meta)
  const entries = Object.entries(specimens ?? {})
  if (entries.length === 0) return null

  // Scope → the specimen claiming it. A scope claimed twice is reported by
  // `checkSpecimens`; here the later claim simply wins, so the set still
  // resolves to something rather than half-dropping the scope for everyone.
  const owner = new Map<string, string>()
  for (const [key, specimen] of entries) {
    for (const scope of specimen.scopes ?? []) owner.set(scope, key)
  }

  return entries.map(([key, specimen]): SpecimenCell => {
    // A specimen falls back to the design's frame first — a design saying
    // `frame: { width: 260 }` once should not repeat it on all four states — and
    // only then to the widget defaults. `=== undefined` rather than `??`,
    // because `resolveFrame` returns null for *both* "undeclared" and "a page",
    // and a specimen that declared a page must not silently inherit a width.
    const declared = specimen.frame === undefined ? own : resolveFrame(specimen.frame)
    const frame = (declared === 'fit' ? null : declared) ?? WIDGET_DEFAULTS
    return {
      key,
      name: specimen.name?.trim() || titleCase(key),
      claim: specimen.claim?.trim() || null,
      why: specimen.why?.trim() || null,
      frame,
      drop: [...owner].filter(([, held]) => held !== key).map(([scope]) => scope),
    }
  })
}

/**
 * What the gallery shows for a design.
 *
 * `claim` and `why` come back null rather than empty when unset, because the UI
 * treats a missing rationale as something to point at — a design nobody can
 * argue with is the thing this export exists to prevent — rather than as a gap
 * to quietly close up.
 */
export function describe(designName: string, meta: Meta | null | undefined) {
  return {
    name: meta?.name?.trim() || titleCase(designName),
    claim: meta?.claim?.trim() || null,
    why: meta?.why?.trim() || null,
  }
}

/**
 * Resolve a design's declared floor, in px. Zero means "no claim, show everything".
 *
 * Zero for a widget whatever it declared: a floor is a statement about the
 * viewport, and a widget has none. `checkFrame` reports the contradiction rather
 * than this silently swallowing it.
 */
export function minWidthOf(meta: Meta | undefined | null): number {
  if (!meta || widgetFrameOf(meta)) return 0
  if (typeof meta.minWidth === 'number') return meta.minWidth
  return meta.desktopOnly ? 1024 : 0
}

export function colorValue(option: ColorOption): string {
  return typeof option === 'string' ? option : option.value
}

/** What the panel paints in the chip. Falls back to the value when it is a colour. */
export function colorSwatch(option: ColorOption): string {
  return typeof option === 'string' ? option : option.swatch
}

/**
 * The names a control offers, or null if it offers a free value. Colour's pair
 * is assignable to `EnumOption`, so both types fit one shape — but only as far
 * as the *names*, which is all any caller of this wants. What an option resolves
 * to differs by type, and `resolve` is where that is decided.
 */
export function optionsOf(control: Control): Options | null {
  if (control.type === 'enum') return control.options
  if (control.type === 'color') return control.options ?? null
  return null
}

export function defaultValue(control: Control): Primitive {
  const options = optionsOf(control)
  if (options) {
    const names = Object.keys(options)
    const declared =
      control.type === 'enum' || control.type === 'color' ? control.default : undefined
    if (declared !== undefined && declared in options) return declared
    // A free palette may default to a colour it does not itself hold — the whole
    // point of the hatch is that the value space is larger than the option list,
    // and a default outside it is a legitimate thing to declare rather than a
    // typo to be corrected into the first option.
    if (declared !== undefined && control.type === 'color' && control.free) return declared
    return names[0] ?? ''
  }
  if (control.type === 'enum') return ''
  return control.default
}

/** One scope's defaults. A scope holds controls and nothing deeper. */
function scopeDefaults(scope: Record<string, Control>): Record<string, Primitive> {
  const out: Record<string, Primitive> = {}
  for (const [inner, control] of Object.entries(scope)) {
    if (isControl(control)) out[inner] = defaultValue(control)
  }
  return out
}

export function defaults(controls: Controls): Values {
  const out: Values = {}
  for (const [key, node] of Object.entries(controls)) {
    out[key] = isControl(node) ? defaultValue(node) : scopeDefaults(node)
  }
  return out
}

/**
 * Merge stored state over defaults, dropping anything whose control no longer
 * exists. Walks one level, because the manifest is one level.
 */
export function reconcile(controls: Controls, stored: Values | null | undefined): Values {
  const base = defaults(controls)
  if (!stored) return base

  for (const [key, node] of Object.entries(controls)) {
    const saved = stored[key]
    if (saved === undefined) continue

    if (isControl(node)) {
      if (!isRecord(saved)) base[key] = saved
      continue
    }
    if (!isRecord(saved)) continue
    const scope = base[key] as Record<string, Primitive>
    for (const inner of Object.keys(scope)) {
      const value = saved[inner]
      if (value !== undefined) scope[inner] = value
    }
  }
  return base
}

/**
 * Resolve state into the props the component receives: option names become the
 * values they stand for, everything else passes through.
 *
 * A name with no matching option falls through as itself. That covers two cases
 * now, and they want the same behaviour for different reasons: a URL or a saved
 * file can outlive the manifest that wrote it, and a stale knob should look wrong
 * rather than blank the design — and a `free` colour is *deliberately* holding a
 * value its options do not list, which has to reach the design untouched.
 *
 * That the two are indistinguishable here is why `free` is declared rather than
 * assumed. On a palette resolving to class names this line is what turns an
 * arbitrary colour into a broken class silently, so the decision about whether
 * that can happen is made in the manifest, where someone can see the options.
 *
 * The two types with options resolve differently, which is why this branches on
 * the type rather than on the option's shape: a record on an `enum` is a bundle
 * and goes to the design whole, a record on a `color` is `{ value, swatch }` and
 * the swatch was only ever for the panel. Nothing has to guess between them.
 *
 * A bundle is handed on by reference, so its identity is stable across renders —
 * a design may put it in a dependency array.
 */
function resolve(control: Control, value: Primitive | undefined): Primitive | Bundle {
  const fallback = value ?? defaultValue(control)

  if (control.type === 'color') {
    const option = control.options?.[String(fallback)]
    return option === undefined ? fallback : colorValue(option)
  }
  if (control.type !== 'enum') return fallback

  return control.options[String(fallback)] ?? fallback
}

export function propsOf(controls: Controls, values: Values): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [key, node] of Object.entries(controls)) {
    const stored = values[key]
    if (isControl(node)) {
      // Not sent: the key is left off entirely rather than set to undefined. See
      // `ControlBase.optional` — the two differ to `'key' in props`, and a component
      // whose props are a discriminated union narrows on exactly that.
      if (stored === null && node.optional === true) continue
      // A scope's worth of values under a knob's name means the manifest changed
      // shape since this was saved; the knob's own default is the answer.
      // `typeof` rather than `isRecord`: a Record<string, Primitive | null> still
      // satisfies Record<string, unknown>, so the guard's false branch does not exclude
      // it and the narrowing never happens.
      const held = stored === null || typeof stored === 'object' ? undefined : stored
      out[key] = resolve(node, held)
      continue
    }
    // Same reason as the `typeof` above: `isRecord` cannot narrow a scope's record out
    // of this union, so its values would arrive as `unknown` and `null` would not read
    // as the not-sent state it is.
    const saved = typeof stored === 'object' && stored !== null ? stored : {}
    const scope: Record<string, Primitive | Bundle> = {}
    for (const [inner, control] of Object.entries(node)) {
      if (!isControl(control)) continue
      const held = saved[inner]
      if (held === null && control.optional === true) continue
      scope[inner] = resolve(control, held ?? undefined)
    }
    out[key] = scope
  }
  return out
}

/**
 * The control a dotted path names, or null.
 *
 * A path is `key` or `scope.key` and never deeper, because the manifest is never
 * deeper. Null for anything that does not land on a control — a missing knob, a
 * scope named where a control was wanted, a third segment — and the callers all
 * treat null as "the design asked for something that is not there" rather than
 * trying to guess.
 */
export function controlAt(controls: Controls, path: string): Control | null {
  const [head, inner, ...rest] = path.split('.')
  if (head === undefined || rest.length > 0) return null

  const node = controls[head]
  if (node === undefined) return null
  if (isControl(node)) return inner === undefined ? node : null
  if (inner === undefined) return null

  const child = node[inner]
  return child !== undefined && isControl(child) ? child : null
}

/**
 * The value a dotted path holds in state, or undefined.
 *
 * `null` is returned as itself rather than folded into undefined: it is the *not sent*
 * state, and a caller that cannot tell it from "nothing stored yet" would draw a voided
 * knob as an untouched one.
 */
export function readValue(values: Values, path: string): Primitive | null | undefined {
  const [head, inner] = path.split('.')
  if (head === undefined) return undefined

  const node = values[head]
  if (node === null) return inner === undefined ? null : undefined
  if (inner === undefined) return typeof node === 'object' ? undefined : node
  return typeof node === 'object' ? node[inner] : undefined
}

/**
 * Whether a knob can currently act — every entry in its `when` met, and every
 * dependency it names able to act itself.
 *
 * The recursion is what makes a chain honest. `iconRotation` needing
 * `iconType: 'chevron'` is not satisfied merely because `iconType` *is* chevron,
 * if `iconType` is itself waiting on `showIcon`: the value in state is a leftover
 * from when the knob last meant something, and treating it as live would draw a
 * knob whose dependency is not on screen.
 *
 * `seen` is a cycle guard rather than a feature. Two knobs declaring each other
 * is a manifest bug — `checkWhen` reports it — but the panel renders every frame
 * and must not hang while someone is still typing the manifest, so a path already
 * being resolved counts as met and the render completes.
 */
/**
 * Whether state holds what a `when` entry asked for. A list asks for any of its values.
 *
 * **A knob nobody has touched holds its default, not nothing.** State records what has
 * been *changed*, so an untouched enum reads back `undefined` — and a gate comparing that
 * against a value hides a knob whose dependency is already sitting where it wanted it,
 * until you click the option it is on. `Field` resolves the same way, which is what makes
 * the panel show a selected option for a key state does not have. `null` is different and
 * does not fall through: it is the deliberate not-sent, and it satisfies nothing.
 */
function wanted(
  gate: Control | null,
  held: Primitive | null | undefined,
  want: Primitive | Primitive[],
): boolean {
  const value = held === undefined && gate !== null ? defaultValue(gate) : held
  return Array.isArray(want) ? want.some((one) => one === value) : value === want
}

export function satisfied(
  control: Control,
  values: Values,
  controls: Controls,
  seen: ReadonlySet<string> = new Set(),
): boolean {
  if (!control.when) return true
  return Object.entries(control.when).every(([path, want]) => {
    if (seen.has(path)) return true
    const gate = controlAt(controls, path)
    if (!wanted(gate, readValue(values, path), want)) return false
    return gate ? satisfied(gate, values, controls, new Set([...seen, path])) : true
  })
}

/**
 * The path a knob is actually waiting on, or null when it can act.
 *
 * **The first *unmet* link, not the nearest one.** With a chain, the nearest
 * condition is often already true — `iconRotation` wants `iconType: 'chevron'`
 * and state says chevron — so naming it produces a panel telling you it is
 * waiting for something that has already happened. That was a real defect in the
 * first draft of `.atelier/2026-08/panel-inert/v1` and the pictures are what
 * caught it. Walking to the root cause is the whole difference between a useful
 * line and a confusing one.
 */
export function blockerOf(
  control: Control,
  values: Values,
  controls: Controls,
  seen: ReadonlySet<string> = new Set(),
): string | null {
  if (!control.when) return null
  for (const [path, want] of Object.entries(control.when)) {
    if (seen.has(path)) continue
    const gate = controlAt(controls, path)
    if (!wanted(gate, readValue(values, path), want)) return path
    if (gate && !satisfied(gate, values, controls, new Set([...seen, path]))) {
      return blockerOf(gate, values, controls, new Set([...seen, path]))
    }
  }
  return null
}

/**
 * One knob written, everything else copied — the state side, not the props side.
 *
 * The value is what state records: an option's *name* for a control with
 * options, the value itself for the rest. Same as what the panel writes, which
 * is the point — `useTweak` and a click in the panel have to land in the same
 * shape or the two would disagree about what the design is showing.
 */
export function writeValue(values: Values, path: string, value: Primitive | null): Values {
  const [head, inner] = path.split('.')
  if (head === undefined) return values
  if (inner === undefined) return { ...values, [head]: value }

  const scope = values[head]
  return { ...values, [head]: { ...(isRecord(scope) ? scope : {}), [inner]: value } }
}

/** "checkout-summary" / "checkoutSummary" → "Checkout summary". */
export function titleCase(text: string): string {
  return text
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[-_]+/g, ' ')
    .replace(/^./, (c) => c.toUpperCase())
}

export function labelFor(key: string, control: Control): string {
  return control.label ?? titleCase(key)
}

/**
 * The panel's sections, in declaration order: the root's state knobs first as
 * `view`, then the subject's own knobs, then one section per scope.
 *
 * There is no cosmetic grouping. A heading in the panel names a thing you can
 * point at on screen — which is what makes clicking the thing to reach its knobs
 * possible at all. `view` is the one exception and it is drawn as one: a plain
 * band where the scopes take the accent wash, so it does not pass as a scope.
 * Settled in `.atelier/2026-07/tweaks-panel/2026-09-18-final`.
 *
 * Only root state knobs are hoisted. A scoped one stays in its scope, marked,
 * because a scope's section has to hold all of that part's knobs — otherwise
 * clicking the part on screen no longer reaches them.
 */
export type Section = {
  /** `null` for the two root sections: the subject's own knobs, and `view`. */
  scope: string | null
  /** The root's state knobs. Never true of a scope. */
  view: boolean
  entries: Array<[string, Control]>
}

export function sectionsOf(controls: Controls): Section[] {
  const view: Section = { scope: null, view: true, entries: [] }
  const root: Section = { scope: null, view: false, entries: [] }
  const scopes: Section[] = []

  for (const [key, node] of Object.entries(controls)) {
    if (isControl(node)) {
      ;(node.state === true ? view : root).entries.push([key, node])
      continue
    }
    const entries = Object.entries(node).filter((entry): entry is [string, Control] =>
      isControl(entry[1]),
    )
    scopes.push({ scope: key, view: false, entries })
  }

  // A section with nothing in it is not drawn — a `view` heading over an empty
  // pane would claim a kind of knob the design does not have.
  return [view, root].filter((s) => s.entries.length > 0).concat(scopes)
}

/**
 * The values the copied `json` says: every knob that is not state.
 *
 * Only the two `json` verbs read this. The saved file, the `?s=` address and the
 * `link` verb carry the state knobs too — `pick` reads the saved file, an export
 * bakes it in so a design opens where its author left it, and an address to a
 * specific screen is the reason state is a knob rather than `useState`. Dropping
 * them here is a matter of noise: a handoff saying `screen: "cart"` beside
 * `radius: "lg"` is two kinds of sentence in one list.
 *
 * A scope whose knobs are all state goes with them, rather than staying as `{}`.
 */
export function handoffOf(controls: Controls, values: Values): Values {
  const out: Values = {}
  for (const [key, value] of Object.entries(values)) {
    const node = controls[key]
    if (isControl(node)) {
      if (node.state !== true) out[key] = value
      continue
    }
    if (node === undefined || value === null || typeof value !== 'object') {
      out[key] = value
      continue
    }
    const kept = Object.fromEntries(
      Object.entries(value).filter(([inner]) => node[inner]?.state !== true),
    )
    if (Object.keys(kept).length > 0) out[key] = kept
  }
  return out
}

/**
 * The values one widget on the sheet is actually rendering from — its handoff.
 *
 * A design is one manifest and one saved state however many specimens it
 * produces, which is exactly what makes a comparison between them fair: they
 * cannot drift apart. The cost is that the object holds every candidate's knobs
 * at once, and that excess is invisible in a render — so an artifact copied
 * whole says more than it means, and whoever implements from it cannot tell
 * which half applies.
 *
 * Three rules, all of them silently wrong if guessed at:
 *
 *   1. **Only knobs the manifest still declares survive.** A value left over
 *      from a knob that has since been deleted never reached the design, so
 *      carrying it out would record something that was never rendered.
 *   2. **Unscoped root controls are never dropped.** They are the globals. They
 *      applied to every specimen, which is what made the comparison fair.
 *   3. **A scope nobody claims is kept.** `label`, `field`, `value` belong to
 *      everyone. The rule is *drop what a sibling claims*, so the failure mode
 *      is including too much rather than too little.
 *
 * And the fourth, which lives at the call sites rather than here: **filtering
 * the handoff is not filtering the render.** Every specimen keeps drawing.
 * Hiding the others would spend the side-by-side, which is the reason the set
 * is on one sheet at all.
 */
export function forCell(controls: Controls, values: Values, drop: readonly string[]): Values {
  const dropped = new Set(drop)
  const out: Values = {}

  for (const [key, value] of Object.entries(values)) {
    const node = controls[key]
    // Rule 1.
    if (node === undefined) continue
    // Rule 2, expressed as a shape question: only a scope can be dropped, so a
    // root control sharing a name with a claimed scope is still a global.
    if (dropped.has(key) && !isControl(node)) continue
    out[key] = value
  }

  return out
}
