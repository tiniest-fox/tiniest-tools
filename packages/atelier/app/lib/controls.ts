/**
 * The control manifest is the contract between a variant file and the panel.
 * A variant exports `controls`; everything the panel renders is derived from it.
 *
 * A manifest is one level deep. Its root is the thing being designed; a nested
 * object is a *scope* — a named part of it, which must also appear in the markup
 * as `data-atelier="<name>"`.
 *
 * Two representations travel around, and keeping them apart matters:
 *
 *   - **State** — what the panel edits, what localStorage and the URL carry, and
 *     what `saved/<variant>.json` records. For a control with `options`, this is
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
  /** Human label. Defaults to a title-cased version of the key. */
  label?: string
  /** Extra help text under the control. */
  hint?: string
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
export type Values = Record<string, Primitive | Record<string, Primitive>>

export const CONTROL_TYPES = ['range', 'color', 'enum', 'toggle', 'text'] as const

/**
 * A control is anything carrying one of the five type tags; everything else at
 * the root is a scope. Nothing declares which it is — the shape says it.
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
 * A variant's optional `meta` export. Nothing here is required — it exists so a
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
  /** Narrowest viewport this design is meant for. Presets below it are disabled. */
  minWidth?: number
  /** Shorthand for `minWidth: 1024`. */
  desktopOnly?: boolean
}

/**
 * What the gallery shows for a design.
 *
 * `claim` and `why` come back null rather than empty when unset, because the UI
 * treats a missing rationale as something to point at — a design nobody can
 * argue with is the thing this export exists to prevent — rather than as a gap
 * to quietly close up.
 */
export function describe(variantName: string, meta: Meta | null | undefined) {
  return {
    name: meta?.name?.trim() || titleCase(variantName),
    claim: meta?.claim?.trim() || null,
    why: meta?.why?.trim() || null,
  }
}

/** Resolve a variant's declared floor, in px. Zero means "no claim, show everything". */
export function minWidthOf(meta: Meta | undefined | null): number {
  if (!meta) return 0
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
    return declared !== undefined && declared in options ? declared : (names[0] ?? '')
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
 * A name with no matching option falls through as itself — a URL or a saved file
 * can outlive the manifest that wrote it, and a stale knob should look wrong
 * rather than blank the design.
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
      // A scope's worth of values under a knob's name means the manifest changed
      // shape since this was saved; the knob's own default is the answer.
      out[key] = resolve(node, isRecord(stored) ? undefined : stored)
      continue
    }
    const saved = isRecord(stored) ? stored : {}
    const scope: Record<string, Primitive | Bundle> = {}
    for (const [inner, control] of Object.entries(node)) {
      if (isControl(control)) scope[inner] = resolve(control, saved[inner])
    }
    out[key] = scope
  }
  return out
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
 * The panel's sections, in declaration order: the subject's own knobs first,
 * then one section per scope.
 *
 * There is no cosmetic grouping. A heading in the panel names a thing you can
 * point at on screen — which is what makes clicking the thing to reach its knobs
 * possible at all.
 */
export type Section = { scope: string | null; entries: Array<[string, Control]> }

export function sectionsOf(controls: Controls): Section[] {
  const root: Section = { scope: null, entries: [] }
  const scopes: Section[] = []

  for (const [key, node] of Object.entries(controls)) {
    if (isControl(node)) {
      root.entries.push([key, node])
      continue
    }
    const entries = Object.entries(node).filter((entry): entry is [string, Control] =>
      isControl(entry[1]),
    )
    scopes.push({ scope: key, entries })
  }

  return root.entries.length > 0 ? [root, ...scopes] : scopes
}
