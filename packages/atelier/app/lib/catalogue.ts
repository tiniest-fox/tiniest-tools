/**
 * A catalogue entry, turned into the four things the frame already knows how to render.
 *
 * The frame loads a *design*: a module exporting `meta`, `controls` and a component. A
 * catalogue entry is none of those — it is a real component the host wrote, plus what the
 * checker said about its props. So this is the adapter, and keeping it in one small file
 * is what stops the catalogue becoming a second rendering path through the chrome.
 *
 * ## Where a value comes from
 *
 * Two sources, and the order between them is the whole design:
 *
 *   1. the **preview** — `PREVIEW_PROPS` from `<Component>.preview.tsx`, written by a
 *      person, typechecked against the component by the host's own `tsc`;
 *   2. the **derivation** — what the props type implies, with `absent` read off the
 *      component's own parameter destructuring.
 *
 * A preview wins, and it wins by supplying the knob's **default** rather than by being
 * spread over the top of it. That matters: if it were a spread, the panel would open
 * showing one value and render another, and every knob would be a lie until touched.
 *
 * ## What the panel cannot hold
 *
 * A callback is not a knob and neither is a component. They are passed, not controlled —
 * and a no-op must return `null`, never `undefined`, because a component-valued prop
 * classifies as a callback and React refuses a component that returns undefined. A
 * null-returning stub is safe but **not inert**: where a component takes an optional icon
 * that replaces something else, supplying one silently changes what it draws. So an
 * optional component prop is omitted rather than stubbed, and only a required one gets a
 * stub, because without it there is nothing to look at at all.
 *
 * ## A union is a knob, not a second entry
 *
 * `Button`'s props being `AsButton | AsLink` makes it one component with two shapes, so
 * it is one entry with a knob naming the shape. Props both shapes share are always there;
 * `href` hangs off the knob and `onClick` off the other value of it. That is `when`, which
 * the panel already has — and the panel's half of `when` is only *display*, so the omission
 * happens here too. It has to: sending `href` alongside `onClick` is not a stray prop, it
 * is the wrong branch, and a component narrowing on `'href' in props` takes it.
 */

import { createElement, type ComponentType, type ReactNode } from 'react'
import {
  catalogue,
  entryLoaders,
  fixtureLoaders,
  previewLoaders,
  wrapperLoader,
  type CatalogueEntry,
  type CatalogueFixed,
  type CatalogueKnob,
} from 'virtual:atelier-manifest'
import { isControl, type Control, type Controls, type Primitive, type Values } from './controls'

/** Everything a preview module exports that could be its props. */
export function previewProps(mod: Record<string, unknown> | null): Record<string, unknown> {
  if (mod === null) return {}
  const props = mod['PREVIEW_PROPS']
  return typeof props === 'object' && props !== null ? (props as Record<string, unknown>) : {}
}

/**
 * The control manifest, with the preview's values as the defaults where it has them.
 *
 * A derived knob whose type the panel has no control for is dropped rather than guessed
 * at. There is no `number` control — the settled set is range, colour, enum, toggle and
 * text — so a bare number becomes a range with bounds nothing in the type justifies.
 * That is flagged in the manifest rather than hidden: the bounds are a guess and the
 * comment says so, because a slider that stops at 12 for no reason reads as a rule.
 */
export function entryControls(entry: CatalogueEntry, preview: Record<string, unknown>): Controls {
  const controls: Record<string, Control> = {}
  const branch = branchKnob(entry)

  if (branch !== null) {
    const options: Record<string, string> = {}
    for (const one of entry.branches) {
      options[one.label] =
        one.blockedBy === null ? one.label : `${one.label} · needs ${one.blockedBy}`
    }
    controls[branch] = { optional: false, type: 'enum', options, default: defaultBranch(entry) }
  }

  for (const knob of entry.knobs) {
    const supplied = preview[knob.name]
    // Carried onto every control the entry produces: it is a fact about the prop, read
    // off the props type, and it is what lets the panel offer "not sent" at all.
    const optional = knob.optional
    switch (knob.type) {
      case 'text':
        controls[knob.name] = {
          optional,
          type: 'text',
          default: typeof supplied === 'string' ? supplied : knob.default,
        }
        break
      case 'toggle':
        controls[knob.name] = {
          optional,
          type: 'toggle',
          default: typeof supplied === 'boolean' ? supplied : knob.default,
        }
        break
      case 'number': {
        const value = typeof supplied === 'number' ? supplied : knob.default
        // Bounds the type does not carry. Wide enough to be draggable, and the honest
        // answer is a number field, which the control set does not have yet.
        controls[knob.name] = {
          optional,
          type: 'range',
          min: Math.min(0, value),
          max: Math.max(12, value * 3),
          step: 1,
          default: value,
        }
        break
      }
      case 'enum': {
        const chosen = typeof supplied === 'string' ? supplied : knob.default
        const options = knob.options
        controls[knob.name] = {
          optional,
          type: 'enum',
          options,
          default: chosen in options ? chosen : (Object.keys(options)[0] ?? ''),
        }
        break
      }
      /*
       * A fixture knob is an enum and needs no control of its own — the panel already
       * has one, and a second that behaved identically would be a new renderer for the
       * same row. What is different is only *provenance*, and provenance is a mark: see
       * `entryMarks`. Settled in `.atelier/2026-08/catalogue-fixtures/v1/marked`.
       */
      case 'fixture': {
        const options = Object.fromEntries(Object.keys(knob.options).map((key) => [key, key]))
        controls[knob.name] = {
          optional,
          type: 'enum',
          options,
          default: knob.default in options ? knob.default : (Object.keys(options)[0] ?? ''),
          hint: `${Object.keys(knob.options).length} values from ${knob.from.join(', ')}`,
        }
        break
      }
    }
    // Props the chosen shape does not have are not drawn and not sent. `when` is the
    // panel's own word for a knob that only applies under another; nothing new is needed.
    const gate = gateOf(knob, branch)
    const held = controls[knob.name]
    if (gate !== undefined && held !== undefined) controls[knob.name] = { ...held, when: gate }
  }

  return controls
}

/**
 * What to call the knob that picks the shape.
 *
 * `as` because that is what the shapes are usually called after — `AsButton | AsLink` —
 * and because it is the React idiom for exactly this choice. It gives way to a real prop
 * of that name rather than shadowing one: a component that already takes `as` is telling
 * you what it calls the choice, and the panel should not have two rows meaning it.
 */
export function branchKnob(entry: CatalogueEntry): string | null {
  if (entry.branches.length < 2) return null
  const taken = new Set([...entry.knobs, ...entry.fixed].map((one) => one.name))
  return ['as', 'shape', 'variant', 'branch'].find((name) => !taken.has(name)) ?? 'branch'
}

/** The shape the entry opens on: the first that can render, so a card is not a dead end. */
function defaultBranch(entry: CatalogueEntry): string {
  const open = entry.branches.find((one) => one.blockedBy === null) ?? entry.branches[0]
  return open?.label ?? ''
}

/** `{ as: 'AsLink' }` for a prop only the link shape has, or null when every shape has it. */
function gateOf(one: CatalogueKnob | CatalogueFixed, branch: string | null): Control['when'] {
  if (branch === null || one.only === undefined) return undefined
  return { [branch]: one.only }
}

/** A stub that is safe as an event handler *and* as a component. Never `() => {}`. */
const noop = (): null => null

/**
 * The props the component is actually rendered with.
 *
 * Preview first, then what the panel is holding — so a knob the user has moved wins over
 * the value the preview opened it on, and a prop the preview supplies that no knob covers
 * survives untouched. That second half is why an entry with a preview can render a domain
 * object at all.
 */
export function entryProps(
  entry: CatalogueEntry,
  preview: Record<string, unknown>,
  values: Record<string, Primitive>,
  fixtures: Record<string, unknown> = {},
): Record<string, unknown> {
  const props: Record<string, unknown> = { ...preview }
  const branch = branchKnob(entry)
  const chosen = branch === null ? null : String(values[branch] ?? defaultBranch(entry))
  const belongs = (one: { only?: string[] }): boolean =>
    one.only === undefined || chosen === null || one.only.includes(chosen)

  for (const fixed of entry.fixed) {
    if (fixed.name in preview || !belongs(fixed)) continue
    apply(props, fixed)
  }

  for (const knob of entry.knobs) {
    if (!belongs(knob)) {
      delete props[knob.name]
      continue
    }
    /*
     * The value on the wire is the fixture's *name*, and the object is looked up here.
     *
     * Which is what keeps a fixture choice inside everything the panel already does:
     * `Values` are primitives, so the choice saves, round-trips through `?s=`, and shows a
     * change count, none of which an object in the state would survive.
     */
    if (knob.type === 'fixture') {
      /*
       * A stored value naming an option that no longer exists falls back to the default
       * rather than sending nothing.
       *
       * Saved state outlives the fixtures it names — delete an export, rename one, and any
       * link or saved card still asking for it arrives here. Dropping the prop is the worst
       * of the three answers available: a required one then arrives `undefined` and the
       * component throws somewhere that looks nothing like a stale name.
       */
      const asked = String(values[knob.name] ?? knob.default)
      const chosenIds = knob.options[asked] ?? knob.options[knob.default]
      if (chosenIds === undefined) continue
      const held = chosenIds.map((id) => fixtures[id]).filter((one) => one !== undefined)
      if (held.length < chosenIds.length) continue
      props[knob.name] = knob.list ? held : held[0]
      continue
    }
    const value = values[knob.name]
    if (value !== undefined) props[knob.name] = value
  }

  return props
}

/**
 * The glyph a knob wears, by name — today only `{}`, on a knob fed by a fixture.
 *
 * A side channel rather than a field on `Control`, because `Control` is the contract every
 * host repo carries in its own `atelier.ts` and no hand-written design would ever set
 * this. The panel is drawing something it knows about a knob; the knob is not claiming it.
 *
 * `{}` says the row sends a **structure**, which is the one fact the options actively
 * misrepresent: `driving | awaitingHuman` is indistinguishable from a derived string union
 * and is a set of module exports carrying objects. Where they came from is the hint's job,
 * so this stays one character. Settled in `.atelier/2026-08/catalogue-fixtures/v1/marked`.
 */
export function entryMarks(entry: CatalogueEntry): Record<string, string> {
  const marks: Record<string, string> = {}
  for (const knob of entry.knobs) if (knob.type === 'fixture') marks[knob.name] = '{}'
  return marks
}

function apply(props: Record<string, unknown>, fixed: CatalogueFixed): void {
  switch (fixed.kind) {
    case 'callback':
      props[fixed.name] = noop
      break
    case 'component':
      // Optional and absent is a different picture from optional and stubbed, and the
      // component's own is the true one. Only stub what it cannot render without.
      if (fixed.required) props[fixed.name] = noop
      break
    case 'const':
      props[fixed.name] =
        fixed.value === 'true' ? true : fixed.value === 'false' ? false : fixed.value
      break
  }
}

/** What the panel shows above the knobs. A catalogue entry makes no claim; it just is. */
export function entryMeta(entry: CatalogueEntry): Record<string, unknown> {
  return {
    name: entry.name,
    claim: entry.file,
    // Nothing declares a width, and nothing should have to: the entry is whatever the
    // component draws. `fit` is the frame that says exactly that.
    frame: 'fit',
  }
}

/** The component a loaded entry module exports — default, or the named one. */
export function entryComponent(entry: CatalogueEntry, mod: Record<string, unknown>): unknown {
  if (entry.isDefault) return mod['default']
  const named = entry.id.split('#')[1]
  return named === undefined ? mod['default'] : mod[named]
}

/* ---------------------------------------------------------------- loading one */

/**
 * An entry, imported and shaped into what `Body` renders.
 *
 * The component handed back is a *wrapper*: the frame passes it the knob values as
 * props, exactly as it does a design, and the wrapper turns those into the real
 * component's props. That is the whole reason the catalogue needs no second rendering
 * path — a design and an entry arrive at `Body` looking the same.
 */
/**
 * Every fixture value this entry's knobs can reach, by id.
 *
 * One import per *file*, not per option: a knob with four options usually has one module
 * behind it, and a fixture file feeds every entry whose props it fits.
 */
async function loadFixtures(entry: CatalogueEntry): Promise<Record<string, unknown>> {
  const files = new Set<string>()
  for (const knob of entry.knobs)
    if (knob.type === 'fixture') for (const f of knob.from) files.add(f)
  if (files.size === 0) return {}

  const loaded: Record<string, unknown> = {}
  await Promise.all(
    [...files].map(async (file) => {
      const load = fixtureLoaders[file]
      if (load === undefined) return
      const mod = await load()
      for (const [name, value] of Object.entries(mod)) loaded[`${file}#${name}`] = value
    }),
  )
  return loaded
}

/**
 * The host's providers, if it declares any.
 *
 * Loaded once and held, because every entry renders inside the same one and re-importing
 * per entry would build a fresh `QueryClient` — and a provider rebuilt on navigation is a
 * cache thrown away on navigation.
 *
 * A declared wrapper that does not default-export a component is an error rather than a
 * silent pass-through: the host asked for this, and quietly rendering without it produces
 * exactly the failure the wrapper exists to prevent, with nothing on screen to say why.
 */
/** Whether the host declared one at all — what the broken screen recommends turns on it. */
export const hasWrapper = wrapperLoader !== null

let heldWrapper: Promise<ComponentType<{ children: ReactNode }> | null> | null = null

function loadWrapper(): Promise<ComponentType<{ children: ReactNode }> | null> {
  if (wrapperLoader === null) return Promise.resolve(null)
  heldWrapper ??= wrapperLoader().then((mod) => {
    const Wrapper = mod['default']
    if (typeof Wrapper !== 'function') {
      throw new Error(
        'the catalogue wrapper named in atelier.config.json has no default export — ' +
          'it should be a component taking { children }',
      )
    }
    return Wrapper as ComponentType<{ children: ReactNode }>
  })
  return heldWrapper
}

export async function loadEntry(id: string): Promise<{
  Component: ComponentType<Record<string, unknown>>
  controls: Controls
  values: Values
  marks: Record<string, string>
  meta: Record<string, unknown>
}> {
  const entry = catalogue.find((candidate) => candidate.id === id)
  if (entry === undefined) throw new Error(`Unknown catalogue entry: ${id}`)

  const load = entryLoaders[id]
  if (load === undefined) throw new Error(`No loader for ${id}`)

  const loadPreview = previewLoaders[id]
  const [mod, previewMod, fixtures, Wrapper] = await Promise.all([
    load(),
    loadPreview === undefined ? Promise.resolve(null) : loadPreview(),
    loadFixtures(entry),
    loadWrapper(),
  ])

  const Real = entryComponent(entry, mod)
  if (typeof Real !== 'function') {
    throw new Error(`${entry.file} does not export ${entry.isDefault ? 'a default' : entry.name}`)
  }

  const preview = previewProps(previewMod)
  if (entry.blockedBy !== null && !(entry.blockedBy in preview)) {
    throw new Error(
      `${entry.name} needs "${entry.blockedBy}", which no type can supply.\n` +
        `Write ${entry.file.replace(/\.tsx$/, '.preview.tsx')} exporting PREVIEW_PROPS.`,
    )
  }

  /*
   * The host's providers go *outside* the component and inside nothing else — the frame
   * still owns the stage, so an entry is drawn in the same place with or without a
   * wrapper. Which is the whole reason this is one `createElement` and not a second
   * rendering path: a wrapped entry and a bare one arrive at `Body` identically.
   */
  const Component = (values: Record<string, unknown>): ReactNode => {
    const drawn = createElement(
      Real as ComponentType<Record<string, unknown>>,
      entryProps(entry, preview, values as Record<string, Primitive>, fixtures),
    )
    return Wrapper === null ? drawn : createElement(Wrapper, null, drawn)
  }

  const controls = entryControls(entry, preview)
  return {
    Component,
    controls,
    values: entryValues(controls),
    marks: entryMarks(entry),
    meta: entryMeta(entry),
  }
}

/**
 * The state an entry opens in — which is *unset* for anything optional with nothing to say.
 *
 * A control's default is what the field shows; it is not a claim that the prop is sent. For
 * a derived entry those come apart, and sending an empty string where the component wrote
 * `kbd?: string` is not a harmless blank: `kbd === undefined ? null : <chip/>` is ordinary
 * code, and `''` walks straight past it. The entry then shows a button wearing an empty
 * shortcut chip that nothing in the app renders.
 *
 * So the rule the file already applies to component props reaches values too — optional and
 * absent is the component's own picture, and it is the true one. The test is the derived
 * default being empty, which `placeholder` produces for exactly the props nothing described:
 * a destructuring default, a preview value or `children` all give a non-empty one and stay
 * sent.
 */
export function entryValues(controls: Controls): Values {
  const values: Values = {}
  for (const [name, control] of Object.entries(controls)) {
    if (!isControl(control)) continue
    if (control.optional === true && control.type === 'text' && control.default === '') {
      values[name] = null
    }
  }
  return values
}
