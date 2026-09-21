/**
 * The wireframe kit — a small set of deliberately rough parts.
 *
 * **Every component here earns its place by absorbing a silent failure.** That is
 * the whole admission test, and it is why the kit is this small rather than the
 * twenty-odd a mature wireframe tool ships. A part with no gotcha behind it is a
 * `<div>` and some Tailwind, which the skill already teaches and every agent
 * already knows; wrapping that trades a familiar API for a novel one and buys
 * nothing. What is here instead are the five places where a design that looks
 * perfectly correct in a browser is wrong to the tool — measured in
 * `.atelier/2026-08/wireframe-kit/v1/notes.md` and summarised per component below.
 *
 * **What this is for.** A wireframe is for the round where the question is
 * structure, flow or information hierarchy, and the treatment is the control you
 * hold still. It is the wrong instrument when the treatment *is* the question —
 * `references/comparing.md` is right that a detail left rough reads as the
 * direction being wrong, and the escape from that is the whole design being
 * declared provisional rather than one corner of it being unfinished.
 *
 * **The rule that governs the kit: wireframe the neighbours, never the subject.**
 * `references/controls.md` already says the button inside a modal study is
 * `design="outline"` and its padding is a different study; this is that rule
 * extended to parts that do not exist yet. A `WireBox` where the thing being
 * designed should be is a round with nothing in it.
 *
 * **And it strips style, never content.** The fixtures rule in `SKILL.md` holds
 * here exactly as it does everywhere — longest realistic string, zero state,
 * three-digit number. NN/g's finding is that *the content inspires feedback, not
 * the container*, and Balsamiq's own published position is to strip visual polish
 * and keep the copy. A `WireBox` stands in for an undesigned *region*; a
 * `WireBox` where the customer's name goes is the failure both are warning about.
 *
 * NOTE — like `./tweak.ts` and `./inject.ts`, this module's consumers are design
 * files in other repositories, reached through `atelier/wire` and re-exported by
 * `.atelier/atelier.ts`. It is not free to change shape the way the rest of
 * `app/lib` is, and it is in `knip.json`'s `entry` array because nothing in this
 * repo imports it: the Vite plugin answers a specifier with it.
 */
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  type CSSProperties,
  type ReactNode,
} from 'react'
import './wire.css'
import type { Primitive } from './controls'
import { useTweak } from './tweak'
import { declareWire } from './wireReport'

/* ---------------------------------------------------------------------------
 * The gate
 * ------------------------------------------------------------------------- */

const WireContext = createContext<{ inside: boolean; notes: boolean }>({
  inside: false,
  notes: true,
})

/**
 * Every part of the kit has to sit inside one of these.
 *
 * Not a style preference — the skin is what makes a wireframe legible *as* a
 * wireframe, so a `WireDialog` rendering outside it is a modal that looks like a
 * plain proposal and argues the opposite of what the design meant. That is
 * exactly the class `notes/2026-07/silent-failure.md` records, so it throws.
 *
 * It is also the declaration. A design that mounts this is saying *this round is
 * provisional*, which is a thing the reader needs to know before they judge the
 * button.
 */
export function Wireframe({
  children,
  notes = true,
  className = '',
  style,
  ...rest
}: {
  children: ReactNode
  /**
   * Whether annotations are drawn. Defaults to on — a note nobody can see is a
   * note nobody wrote. Wire it to a knob with `wireNotes()` when the round wants
   * to be looked at clean and then read.
   */
  notes?: boolean
  className?: string
  style?: CSSProperties
} & Omit<React.HTMLAttributes<HTMLDivElement>, 'children' | 'className' | 'style'>) {
  // Memoised because every part reads this context, so a fresh object each render
  // would re-render the whole design on any parent render rather than only when
  // the annotations knob moves.
  const context = useMemo(() => ({ inside: true, notes }), [notes])
  return (
    <WireContext.Provider value={context}>
      <div className={`wire ${className}`} style={style} {...rest}>
        {children}
      </div>
    </WireContext.Provider>
  )
}

function useInsideWireframe(part: string): void {
  const { inside } = useContext(WireContext)
  if (!inside) {
    throw new Error(
      `<${part}> must be inside <Wireframe>. Without it the skin is not loaded, so the part ` +
        `renders as an ordinary component and the design reads as a finished proposal rather ` +
        `than a wireframe — which is the opposite of what it means.`,
    )
  }
}

/* ---------------------------------------------------------------------------
 * The knob bridge
 * ------------------------------------------------------------------------- */

/**
 * The name an option resolved from.
 *
 * A design receives the *value* an enum option maps to, and `useTweak` demands
 * the *name* back — writing the resolved value throws rather than rendering
 * something subtly wrong. Every enum-backed part in this kit needs the round
 * trip, so it happens here rather than in each design.
 *
 * Exported because a design driving its own enum without one of these parts
 * needs the same conversion, and hand-rolling it is how it goes wrong.
 */
export function optionName(options: Record<string, string>, value: string): string {
  return matchOption(options, value).key
}

/**
 * State the harness can see.
 *
 * **This is the one thing in the kit that exists purely for the tool.** A native
 * `<select>` holds its value and a native checkbox its checked-ness as DOM
 * *properties*, which a DOM walk cannot read — so `atelier check` reports the
 * knob as moving nothing, and `atelier read` cannot tell you what it is set to.
 * Both work perfectly in a browser, which is why it went unnoticed until a round
 * was checked.
 *
 * Reflecting the value into an attribute costs nothing and makes the sweep, the
 * read and every headless instrument honest. Measured in that round's notes as
 * finding 2 — and it is the one capability lost by choosing the platform over a
 * component library, which renders its state into `data-state` for free.
 */
function reflect(value: string | number | boolean): Record<string, string> {
  return { 'data-wire-value': String(value) }
}

/* ---------------------------------------------------------------------------
 * What the parts declare, for `atelier check`
 * ------------------------------------------------------------------------- */

/**
 * Record what this part was given, for the lint channel to check against the
 * manifest.
 *
 * In an effect rather than in the render body, so what is recorded is what
 * committed. Keyed by part and knob and overwritten, so an HMR edit replaces the
 * entry rather than accumulating one — the same problem `getTweakReport` solves
 * by filtering downstream, answered here by the key instead, because unlike a
 * path this value is expected to change and only the latest one means anything.
 */
function useDeclared(part: string, knob: string, given: Primitive, unmatched?: string): void {
  useEffect(() => {
    declareWire({ part, knob, given, unmatched })
  }, [part, knob, given, unmatched])
}

/** The key an option resolved from, and whether it resolved at all. */
function matchOption(
  options: Record<string, string>,
  value: string,
): { key: string; unmatched?: string } {
  const found = Object.keys(options).find((k) => options[k] === value)
  if (found !== undefined) return { key: found }
  return { key: Object.keys(options)[0] ?? '', unmatched: value }
}

/* ---------------------------------------------------------------------------
 * Manifest fragments
 *
 * **A part cannot contribute a knob by existing, and it is worth knowing why.**
 * `controls` is a static export, read before anything renders — the panel,
 * `--set`, `brief` and the saved JSON all come from it. A knob that appeared
 * because a component mounted would flicker as branches render, be unreachable by
 * `--set` before the first paint, and make two designs' manifests differ by which
 * branch happened to draw.
 *
 * So the kit ships fragments a design spreads instead, which is the house idiom
 * already: `comparing.md` says to put a component and its manifest fragment
 * together and spread it, and `example-marketing` does exactly that.
 *
 * **What a kit knob is allowed to ask.** Structure, never treatment. Treatment is
 * the thing a wireframe holds still — a radius knob on a hand-drawn border is
 * meaningless and a colour knob is the mode arguing against itself. Each fragment
 * below asks one structural question that would otherwise cost a whole round to
 * answer, which is the trade `SKILL.md` opens with: a knob is one line, a round
 * trip is a message, a rebuild and a reload of the user's attention.
 * ------------------------------------------------------------------------- */

type Toggle = {
  type: 'toggle'
  label?: string
  hint?: string
  state?: boolean
  default: boolean
}
type Enum<O extends Record<string, string>> = {
  type: 'enum'
  label?: string
  hint?: string
  state?: boolean
  options: O
  default: string
}

/**
 * One scope filed under a caller-supplied key.
 *
 * The narrowing at the end is unavoidable and worth explaining: TypeScript widens
 * a *computed* key to a string index signature, so `{ [path]: scope }` types as
 * `{ [x: string]: S }` — which would erase the prop names a design destructures
 * out of `Props<typeof controls>` and turn every one of them into `any`. Built on
 * a `Partial` and narrowed once here, so the three fragments below stay literal.
 */
function scoped<K extends string, S>(path: K, scope: S): Record<K, S> {
  const out: Partial<Record<K, S>> = {}
  out[path] = scope
  return out as Record<K, S>
}

const OVERLAY_AS = {
  dialog: 'dialog',
  sheet: 'sheet',
  inline: 'inline',
  page: 'page',
} as const

const STEPS_AS = { tabs: 'tabs', steps: 'steps', accordion: 'accordion', all: 'all' } as const

const PICKER_AS = { select: 'select', radios: 'radios', segmented: 'segmented' } as const

/**
 * Where an interruption lives — `dialog`, `sheet`, `inline` or `page`.
 *
 * Pure information architecture, and today the alternative costs a new round.
 * Note that it is one scope holding both the state and the shape, because the
 * manifest is one level deep and `useTweak('confirm.open')` reaches into it.
 *
 *     export const controls = defineControls({ ...wireOverlay('confirm') })
 *     <WireOverlay state={confirm} scope="confirm" title="Confirm booking">
 */
export function wireOverlay<K extends string>(
  path: K,
): Record<K, { open: Toggle; as: Enum<typeof OVERLAY_AS> }> {
  return scoped(path, {
    // The `state: true` on each fragment's spine and not on its `as`: where you
    // are in the flow is state, and the shape the flow takes is the decision.
    open: { type: 'toggle', label: 'Open', state: true, default: false } satisfies Toggle,
    as: {
      type: 'enum',
      label: 'Shown as',
      hint: 'Where the interruption lives. A structural question, not a visual one.',
      options: OVERLAY_AS,
      default: 'dialog',
    } satisfies Enum<typeof OVERLAY_AS>,
  })
}

/**
 * Whether a set of sections is a tab strip, a wizard, an accordion or one long
 * page — possibly the most common structural argument there is, and genuinely the
 * same content in four shapes.
 *
 *     export const controls = defineControls({ ...wireSteps('step', STEPS) })
 *     <WireSteps of={STEPS} state={step} scope="step" />
 */
export function wireSteps<K extends string, O extends Record<string, string>>(
  path: K,
  options: O,
): Record<K, { value: Enum<O>; as: Enum<typeof STEPS_AS> }> {
  const first = Object.keys(options)[0] ?? ''
  return scoped(path, {
    value: { type: 'enum', label: 'At', state: true, options, default: first } satisfies Enum<O>,
    as: {
      type: 'enum',
      label: 'Shown as',
      hint: 'One at a time, or all of it. The same content in four shapes.',
      options: STEPS_AS,
      default: 'tabs',
    } satisfies Enum<typeof STEPS_AS>,
  })
}

/**
 * Whether a choice is a dropdown, a radio set or a segmented control — the classic
 * *how many options before a dropdown stops being right*, which is a question
 * about the content rather than about the control.
 *
 *     export const controls = defineControls({ ...wirePicker('service', SERVICES) })
 *     <WirePicker of={SERVICES} state={service} scope="service" label="Service" />
 */
export function wirePicker<K extends string, O extends Record<string, string>>(
  path: K,
  options: O,
): Record<K, { value: Enum<O>; as: Enum<typeof PICKER_AS> }> {
  const first = Object.keys(options)[0] ?? ''
  return scoped(path, {
    value: { type: 'enum', label: 'Value', state: true, options, default: first } satisfies Enum<O>,
    as: {
      type: 'enum',
      label: 'Shown as',
      hint: 'How the options are offered. A question about the content, not the control.',
      options: PICKER_AS,
      default: 'select',
    } satisfies Enum<typeof PICKER_AS>,
  })
}

/* ---------------------------------------------------------------------------
 * Parts
 * ------------------------------------------------------------------------- */

/** What the fragments hand back to a part, once the panel has resolved them. */
export type OverlayState = { open: boolean; as: string }
export type ChoiceState = { value: string; as: string }

/**
 * An interruption, in whichever of four places the knob says.
 *
 * Named for the category rather than for `dialog`, because a part named after one
 * of its four modes is wrong three-quarters of the time.
 *
 * Three of the four are the platform's own `<dialog>` wearing different CSS —
 * which is what buys the top layer, the `::backdrop`, Escape-to-close and
 * inertness behind it with no dependency at all. `inline` is the one that is
 * genuinely a different structure, because it is in flow and interrupts nothing.
 *
 * Absorbs four things, every one found by rendering rather than reading, and
 * every one silent:
 *
 * 1. **The modal mode is imperative.** `<dialog open>` as an attribute gives a
 *    non-modal dialog — in flow, no backdrop, no top layer. Only `showModal()`
 *    reaches the real thing, so a knob-driven overlay needs an effect pushing the
 *    prop into the element.
 * 2. **The platform dismisses it without telling React.** Escape closes a
 *    `<dialog>` directly, so without `onClose` writing back, the knob says open
 *    while the screen says shut — the two-truths failure the rule against
 *    `useState` exists to prevent, arriving by another route.
 * 3. **Tailwind's preflight deletes the centring.** `margin: 0` on every element
 *    overwrites the UA stylesheet's `margin: auto`, and the dialog opens hard
 *    against the top-left corner with the backdrop painting correctly.
 * 4. **`<dialog>` stays in the design's own DOM tree** while painting in the top
 *    layer, which is what makes it readable by `atelier read --scope`. A
 *    portalled dialog — every component library does this — renders outside the
 *    mount, so the picture shows it and the text instrument reports nothing at
 *    all. That was measured against Radix and is why this kit is not built on one.
 */
export function WireOverlay({
  state,
  scope,
  title,
  children,
  className = '',
}: {
  /** The scope `wireOverlay()` declared, as the design received it. */
  state: OverlayState
  /** That scope's path, for writing the open state back. */
  scope: string
  /** Rendered as the heading, and used as the accessible name. */
  title?: string
  children: ReactNode
  className?: string
}) {
  useInsideWireframe('WireOverlay')
  const { open, as } = state
  useDeclared('WireOverlay', `${scope}.open`, open)
  const set = useTweak(`${scope}.open`)
  const ref = useRef<HTMLDialogElement>(null)
  const labelId = useId()

  const inline = as === 'inline'

  useEffect(() => {
    const el = ref.current
    if (!el || inline) return
    if (open && !el.open) el.showModal()
    if (!open && el.open) el.close()
  }, [open, inline])

  const body = (
    <>
      {title === undefined ? null : <h2 id={labelId}>{title}</h2>}
      {children}
    </>
  )

  // In flow, so it pushes its siblings rather than covering them. That is the
  // whole structural difference and the reason this branch is not just CSS.
  if (inline) {
    if (!open) return null
    return (
      <section
        className={`wire-inline wire-border ${className}`}
        data-atelier={scope}
        {...reflect(as)}
      >
        {body}
      </section>
    )
  }

  return (
    <dialog
      ref={ref}
      onClose={() => set(false)}
      className={`wire-dialog wire-overlay-${as} ${className}`}
      aria-labelledby={title === undefined ? undefined : labelId}
      data-atelier={scope}
      {...reflect(as)}
    >
      {body}
    </dialog>
  )
}

/**
 * A set of sections, shown as a tab strip, a wizard, an accordion or all at once.
 *
 * Renders only the switcher — the design decides what each section contains, and
 * `as === 'all'` is the signal to draw every one of them. That split is deliberate:
 * a part that owned the content would be a layout component, and layout is the one
 * thing this kit does not take over.
 *
 * Absorbs the option-name round trip, and keeps the current section legible to
 * `atelier read`. No roving focus — this is three buttons, and a wireframe that
 * ships arrow-key navigation is answering a question nobody asked at this fidelity.
 */
export function WireSteps({
  of,
  state,
  scope,
  className = '',
}: {
  /** The same options map the fragment declared. */
  of: Record<string, string>
  /** The scope `wireSteps()` declared, as the design received it. */
  state: ChoiceState
  /** That scope's path, for writing the selection back. */
  scope: string
  className?: string
}) {
  useInsideWireframe('WireSteps')
  const { value, as } = state
  const { key: current, unmatched } = matchOption(of, value)
  useDeclared('WireSteps', `${scope}.value`, value, unmatched)
  const set = useTweak(`${scope}.value`)

  /*
   * Every section is on screen, so there is nothing to switch between — but the
   * scope still has to be findable. A declared scope with no `data-atelier` is a
   * panel section pointing at nothing, and `checkTags` says so; an empty tagged
   * element is the honest answer, because the region genuinely exists and is
   * genuinely empty at this setting.
   */
  if (as === 'all') return <div data-atelier={scope} {...reflect(current)} />

  const entries = Object.entries(of)

  if (as === 'accordion') {
    return (
      <div className={`wire-accordion ${className}`} data-atelier={scope} {...reflect(current)}>
        {entries.map(([key, label]) => (
          <button
            key={key}
            type="button"
            className="wire-accordion-row"
            aria-expanded={key === current}
            onClick={() => set(key)}
          >
            <span aria-hidden="true">{key === current ? '−' : '+'}</span> {label}
          </button>
        ))}
      </div>
    )
  }

  return (
    <div
      role="tablist"
      className={`wire-steps wire-steps-${as} ${className}`}
      data-atelier={scope}
      {...reflect(current)}
    >
      {entries.map(([key, label], i) => (
        <button
          key={key}
          type="button"
          role="tab"
          className="wire-tab"
          aria-selected={key === current}
          onClick={() => set(key)}
        >
          {as === 'steps' ? `${i + 1}. ${label}` : label}
        </button>
      ))}
    </div>
  )
}

/**
 * A choice, offered as a dropdown, a radio set or a segmented control.
 *
 * The reason it exists rather than a bare `<select>`: a native select keeps its
 * value as a DOM *property*, which a DOM walk cannot read — so `atelier check`
 * reports the knob as moving nothing and `atelier read` is blind to what it is set
 * to. This reflects it into an attribute.
 */
export function WirePicker({
  of,
  state,
  scope,
  label,
  className = '',
}: {
  of: Record<string, string>
  state: ChoiceState
  scope: string
  label?: string
  className?: string
}) {
  useInsideWireframe('WirePicker')
  const { value, as } = state
  const { key: current, unmatched } = matchOption(of, value)
  useDeclared('WirePicker', `${scope}.value`, value, unmatched)
  const set = useTweak(`${scope}.value`)
  const name = useId()
  const entries = Object.entries(of)

  let field: ReactNode
  if (as === 'radios') {
    field = (
      <div className="wire-radios" {...reflect(current)}>
        {entries.map(([key, text]) => (
          <label key={key} className="flex items-center gap-2">
            <input type="radio" name={name} checked={key === current} onChange={() => set(key)} />
            {text}
          </label>
        ))}
      </div>
    )
  } else if (as === 'segmented') {
    field = (
      <div className="wire-segmented" {...reflect(current)}>
        {entries.map(([key, text]) => (
          <button
            key={key}
            type="button"
            aria-pressed={key === current}
            className="wire-tab"
            onClick={() => set(key)}
          >
            {text}
          </button>
        ))}
      </div>
    )
  } else {
    field = (
      <select
        value={current}
        onChange={(e) => set(e.target.value)}
        className="w-full"
        {...reflect(current)}
      >
        {entries.map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
    )
  }

  return label === undefined ? (
    <div className={className} data-atelier={scope}>
      {field}
    </div>
  ) : (
    <div className={`wire-field ${className}`} data-atelier={scope}>
      <span>{label}</span>
      {field}
    </div>
  )
}

/**
 * A checkbox.
 *
 * Same reason as `WirePicker`: `checked` is a DOM property and invisible to every
 * headless instrument the tool has. No `as` knob — checkbox versus switch is a
 * treatment argument wearing a structural coat, and at this fidelity the two draw
 * nearly the same thing.
 */
export function WireCheck({
  checked,
  knob,
  label,
  className = '',
}: {
  checked: boolean
  knob: string
  label: ReactNode
  className?: string
}) {
  useInsideWireframe('WireCheck')
  useDeclared('WireCheck', knob, checked)
  const set = useTweak(knob)

  return (
    <label className={`flex items-center gap-2 ${className}`} {...reflect(checked)}>
      <input type="checkbox" checked={checked} onChange={(e) => set(e.target.checked)} />
      {label}
    </label>
  )
}

/**
 * A button, with the one visual property that encodes hierarchy rather than
 * treatment.
 *
 * **`emphasis` is a prop and not a knob, and that distinction is the point.**
 * Which action a design pushes you toward is a claim the design makes, declared
 * per button — a knob dragging "which one is primary" is incoherent when four are
 * on screen.
 *
 * Three levels, and no tone. There is no `danger` or `info`, because the label
 * already carries that — *"Delete account"* is danger and *"Learn more"* is info,
 * so a tone variant at this fidelity is redundant with the words. And tone is
 * carried by colour: red against a grey sketch is the most salient thing on the
 * page, and it would pull every reviewer's eye to the one element that is not the
 * question. The survey agrees — every kit examined ships secondary and ghost
 * buttons, and none ships a danger one. If a destructive action needs marking,
 * that is a `WireNote`, which visibly reads as a remark rather than as a decision.
 *
 * It exists at all on the kit's second admission arm — the same one that admitted
 * `WireBox` and `WireDevice`. There is no HTML for *this is the primary action*,
 * and the alternative is a class name every design has to remember.
 */
export function WireButton({
  emphasis = 'secondary',
  children,
  className = '',
  ...rest
}: {
  /** `primary` leads, `quiet` recedes. Anything finer is treatment. */
  emphasis?: 'primary' | 'secondary' | 'quiet'
  children: ReactNode
  className?: string
} & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'className'>) {
  useInsideWireframe('WireButton')
  return (
    <button type="button" className={`wire-btn-${emphasis} ${className}`} {...rest}>
      {children}
    </button>
  )
}

/**
 * A labelled text field.
 *
 * Absorbs a specificity collision rather than a behaviour. A design writing
 * `<label className="block">` loses: a `.wire label` rule would be 0,1,1 against
 * Tailwind's `.block` at 0,1,0, so the label goes `inline-block` and the whole
 * form reflows into a shape nobody wrote — rendering cleanly, reading as a bad
 * layout. The kit does not style `label` by tag at all; this owns its markup so
 * the collision cannot happen.
 *
 * Uncontrolled on purpose. Text a person types into a wireframe is not a decision,
 * so it does not want a knob — `references/specimens.md` is explicit that this is
 * not permission to turn every state into a switch.
 */
export function WireField({
  label,
  value,
  placeholder,
  multiline = false,
  rows = 3,
  className = '',
}: {
  label: string
  /** The fixture. Uncontrolled — a wireframe's typing is not a decision. */
  value?: string
  placeholder?: string
  multiline?: boolean
  rows?: number
  className?: string
}) {
  useInsideWireframe('WireField')
  return (
    <label className={`wire-field ${className}`}>
      <span>{label}</span>
      {multiline ? (
        <textarea rows={rows} defaultValue={value} placeholder={placeholder} className="w-full" />
      ) : (
        <input type="text" defaultValue={value} placeholder={placeholder} className="w-full" />
      )}
    </label>
  )
}

/**
 * A labelled rectangle standing in for something not designed yet.
 *
 * The escape hatch that stops the kit growing: anything with no part here is a
 * labelled box, and the label is what makes it rejectable. *"Date picker — not
 * designed yet"* is a proposal a reader can argue with; an unlabelled grey
 * rectangle is a hole.
 *
 * **It stands in for an undesigned region, never for content.** A box where the
 * customer's name goes is the failure the whole wireframe literature warns about.
 */
export function WireBox({
  label,
  height,
  className = '',
}: {
  /** What this stands in for, in the reader's words. */
  label: string
  /** A minimum height in px, when the space it takes is part of the argument. */
  height?: number
  className?: string
}) {
  useInsideWireframe('WireBox')
  return (
    <div
      className={`wire-box wire-border ${className}`}
      style={height === undefined ? undefined : { minHeight: height }}
    >
      {label}
    </div>
  )
}

/**
 * A phone, tablet or browser drawn around a screen.
 *
 * Device chrome is core wireframe vocabulary — it ships in almost every kit
 * surveyed, and Whimsical alone has nine frames. It earns a place on absence
 * rather than on danger: there is no element for it, and drawing one by hand in
 * every design is the retyping the skill warns about.
 *
 * **This is not the viewport.** The chrome already shows a design at 390 in a real
 * iframe, where media queries fire honestly, and that is the right instrument for
 * *is this design right on a phone*. This is for putting a phone and a desktop
 * **side by side on one page**, where the comparison is the point.
 */
export function WireDevice({
  kind = 'phone',
  width,
  caption,
  children,
  className = '',
}: {
  kind?: 'phone' | 'tablet' | 'browser'
  /** Overrides the default width for the kind. */
  width?: number
  /** The URL on a browser frame, or a label under any of them. */
  caption?: string
  children: ReactNode
  className?: string
}) {
  useInsideWireframe('WireDevice')
  const defaults = { phone: 390, tablet: 768, browser: 1024 } as const
  return (
    <div
      className={`wire-device wire-border ${className}`}
      style={{ width: width ?? defaults[kind] }}
      {...reflect(kind)}
    >
      <div className="wire-device-bar">
        {kind === 'browser' ? (
          <span className="wire-border px-2">{caption ?? 'https://'}</span>
        ) : null}
        {kind !== 'browser' && caption !== undefined ? <span>{caption}</span> : null}
      </div>
      <div className="wire-device-screen">{children}</div>
    </div>
  )
}

/* ---------------------------------------------------------------------------
 * Annotation
 *
 * The one thing that separates a wireframe kit from a component library. Every
 * wireframing tool surveyed ships a markup vocabulary — Balsamiq has a whole
 * Markup category, Whimsical has `w-annotation`, Figma's lo-fi kit ships
 * Annotations and Flow Lines — and no design system ships any of it, because a
 * design system describes what is built and a wireframe argues about what is not.
 *
 * **This is the author's half of a gesture the tool already has.** The Pin cell is
 * the reader pointing at a finished design and leaving a line in `notes.md`; these
 * are the writer pointing at it beforehand. They stay separate on purpose: an
 * annotation is *on* the design and travels with the file, a note is *about* the
 * round and travels with the record. Do not try to make one into the other.
 * ------------------------------------------------------------------------- */

/**
 * A remark on the design, drawn so it cannot be mistaken for the design.
 *
 * **This is the only place the kit uses colour, and it is the reason the rule
 * holds everywhere else.** A wireframe is grey so that nothing on it reads as a
 * decision; an annotation has to read as *not a decision*, which is the same
 * argument pointing the other way. It is a pen blue rather than red — red is the
 * most salient thing that can go on a grey sketch, and it would pull every
 * reviewer's eye to the one element that is not the question.
 *
 *     <WireNote>Two taps from the list. Deliberate — see notes.</WireNote>
 *     <WireNote mark="1">Total updates as you type.</WireNote>
 *
 * `mark` numbers it, for a design carrying several that get discussed by number.
 */
export function WireNote({
  children,
  mark,
  className = '',
}: {
  children: ReactNode
  /** A short marker — usually a number — for referring to this note out loud. */
  mark?: string
  className?: string
}) {
  useInsideWireframe('WireNote')
  const { notes } = useContext(WireContext)
  if (!notes) return null
  return (
    <aside className={`wire-note ${className}`} data-wire-note="">
      {mark === undefined ? null : <b className="wire-note-mark">{mark}</b>}
      <span>{children}</span>
    </aside>
  )
}

/**
 * Brackets a region as the thing this round is actually asking about.
 *
 * `SKILL.md` step 4 says to tell the user which knobs are the question and which
 * are a detail riding along, *"because the panel draws the two identically, so
 * nothing on screen tells them apart"*. That is a sentence you have to remember to
 * say at handover, and it is gone the moment the conversation is cleared. This
 * puts it on the design, where it survives.
 *
 *     <WireAsk label="the question: does the summary need to be visible here?">
 *       <aside>…</aside>
 *     </WireAsk>
 *
 * Use it once, or twice at most. A design where everything is bracketed has said
 * nothing, and a round asking about three unrelated things is `comparing.md`'s
 * problem rather than this one.
 */
export function WireAsk({
  label,
  children,
  className = '',
}: {
  /** What is being asked, in the words you would use out loud. */
  label: string
  children: ReactNode
  className?: string
}) {
  useInsideWireframe('WireAsk')
  const { notes } = useContext(WireContext)
  if (!notes) return <>{children}</>
  return (
    <div className={`wire-ask ${className}`} data-wire-note="">
      <div className="wire-ask-label">{label}</div>
      {children}
    </div>
  )
}

/**
 * The manifest fragment that puts annotations on a knob.
 *
 * The global wireframe knob that turns out to exist. Everything else the kit
 * could offer globally is either treatment — density, radius — or already the
 * chrome's job, like the viewport. This one is neither: it is *whether you are
 * looking at the design or reading about it*, which is a real thing to want to
 * switch while a round is in front of you.
 *
 *     export const controls = defineControls({ ...wireNotes(), … })
 *     <Wireframe notes={notes}>
 *
 * A fragment rather than something the component contributes, because a manifest
 * is a static export read before anything renders — a knob that appeared because
 * a part mounted would be unreachable by `--set` and would flicker with branches.
 */
export function wireNotes(): {
  notes: { type: 'toggle'; label: string; hint: string; state: true; default: boolean }
} {
  return {
    notes: {
      type: 'toggle',
      label: 'Annotations',
      hint: 'The remarks on the design, not the notes about the round.',
      // State: whether the remarks are showing is about how you are looking at
      // the wireframe, and no handoff implements it.
      state: true,
      default: true,
    },
  }
}
