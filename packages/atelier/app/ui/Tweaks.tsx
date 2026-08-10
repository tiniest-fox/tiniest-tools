import { useState } from 'react'
import { useMenu } from '../lib/useMenu'
import { useToast } from './Toast'
import {
  blockerOf,
  defaultValue,
  defaults,
  controlAt,
  labelFor,
  satisfied,
  sectionsOf,
  titleCase,
  type Control,
  type Controls,
  type Primitive,
  type Values,
} from '../lib/controls'
import { exported } from '../lib/exported'
import { isRecord } from '../lib/json'
import { encodeValues } from '../lib/state'
import { Field } from './Field'
import { Chevron, Glyph } from './Glyph'
import './tweaks.css'

export type Side = 'left' | 'right'
export type Mode = 'attached' | 'detached'

type Props = {
  designId: string
  /** What the design calls itself, from its `meta` export. */
  title: string
  /**
   * The line under the title. Defaults to `designId`, which is right when the
   * panel is editing one design and wrong on a bench: naming a single design
   * under a title that is driving five of them reads as *you are editing this
   * one*, which is the opposite of what a shared panel does.
   */
  subtitle?: string
  /**
   * What the unscoped section holds, when it is not a design's own knobs.
   *
   * A catalogue entry is a component the host wrote, so calling its section "the design"
   * names something that does not exist — there is no design here, only props.
   */
  subject?: string
  /** Values this card opened on, where they are not simply the control defaults. */
  opening?: Values
  /**
   * A glyph to set beside a knob's name, by knob name.
   *
   * For what the panel knows about a knob that the knob does not claim about itself — a
   * catalogue entry's fixture-fed rows wear `{}`, because their options read exactly like
   * a derived string union and are not one. Kept off `Control` deliberately: that type is
   * the contract every host repo carries in its own `atelier.ts`, and no hand-written
   * design would ever set this.
   */
  marks?: Record<string, string>
  /**
   * "Chrome type / Iowan Old Style" — what the toast names when it reports.
   * The panel knows which design it is editing; it does not know which set that
   * design belongs to, and a confirmation that floats at the top of the window
   * has to say both to be worth reading from there.
   */
  where: string
  controls: Controls
  values: Values
  onChange: (values: Values) => void
  side: Side
  mode: Mode
  onDock: (dock: { side: Side; mode: Mode }) => void
  onClose: () => void
}

/**
 * What the save route answered, read only as far as the status line shows it.
 * `res.json()` is `any`, and the two paths through this — a written file or a
 * failure to write one — are the difference between "saved" and a red line, so
 * neither should rest on an unchecked field.
 */
function readSave(body: unknown): { json: string; png: string | null } {
  if (!isRecord(body) || body['ok'] !== true) {
    const error = isRecord(body) && typeof body['error'] === 'string' ? body['error'] : null
    throw new Error(error ?? 'save failed')
  }
  return {
    json: typeof body['json'] === 'string' ? body['json'] : 'saved',
    png: typeof body['png'] === 'string' ? body['png'] : null,
  }
}

/**
 * What a section is currently showing, and what it is holding back.
 *
 * A knob whose `when` is unmet is not drawn, so it is also not counted: the head
 * of a collapsed pane reports what you would find on opening it rather than what
 * the manifest declares. The alternative — counting everything — makes the number
 * a promise the panel does not keep.
 */
function split(entries: Array<[string, Control]>, values: Values, controls: Controls) {
  const shown: Array<[string, Control]> = []
  const hidden: Array<[string, Control]> = []
  for (const entry of entries) {
    ;(satisfied(entry[1], values, controls) ? shown : hidden).push(entry)
  }
  return { shown, hidden }
}

/**
 * The knobs a section is not drawing, against what each is waiting on.
 *
 * Two columns rather than a sentence: the left is scannable as a list, the right
 * is the answer, and neither has to be read as prose inside 316px. Without this
 * the design hides its own remedy — with `showIcon` off there would be nothing on
 * screen saying that turning it on brings three knobs back, so the panel would
 * give no reason to try. Settled in `.atelier/2026-08/panel-inert/v1`.
 */
function Withheld({
  entries,
  values,
  controls,
  scope,
}: {
  entries: Array<[string, Control]>
  values: Values
  controls: Controls
  scope: string | null
}) {
  if (entries.length === 0) return null

  /*
   * Both columns speak the panel's own language: the label a row would carry,
   * not the key a manifest writes. The first build named the knob on the left
   * and the *path* on the right — `Icon Type` waiting on `showIcon` — which put
   * two vocabularies in one two-column list and left the reader translating to
   * find the switch they were being sent to.
   *
   * The scope is named only when it is a different one. Inside `badge`, "Show"
   * is the row directly above; saying "Badge · Show" there is noise, and saying
   * it for a knob in another section is the whole point.
   */
  const naming = (path: string | null) => {
    if (!path) return null
    const target = controlAt(controls, path)
    if (!target) return path
    const [head, inner] = path.split('.')
    const label = labelFor(inner ?? head ?? path, target)
    return inner !== undefined && head !== scope ? `${titleCase(head ?? '')} · ${label}` : label
  }

  return (
    <div className="at-tweaks__withheld">
      <div className="at-tweaks__withheldHead">{entries.length} not shown</div>
      <dl className="at-tweaks__waiting">
        {entries.map(([key, control]) => (
          <div className="at-tweaks__waitingRow" key={key}>
            <dt>{labelFor(key, control)}</dt>
            <dd>{naming(blockerOf(control, values, controls))}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

/** How many knobs in a section have moved off their default. */
function movedIn(
  entries: Array<[string, unknown]>,
  values: Values,
  base: Values,
  scope: string | null,
) {
  const stored = (key: string) =>
    scope ? ((values[scope] ?? {}) as Record<string, Primitive>)[key] : values[key]
  const original = (key: string) =>
    scope ? ((base[scope] ?? {}) as Record<string, Primitive>)[key] : base[key]
  return entries.filter(([key]) => stored(key) !== undefined && stored(key) !== original(key))
    .length
}

// Over the 100-line limit, like `App` and for the same reason: the panel is one
// card — its two docking states, a pane per scope, save, copy, and the status
// line — and the parts of it that could be lifted out are already in `Field` and
// `fields/`. See main.tsx.
// oxlint-disable-next-line eslint/max-lines-per-function
export function Tweaks({
  designId,
  title,
  subtitle,
  subject = 'the design',
  opening,
  marks,
  controls,
  values,
  onChange,
  side,
  mode,
  onDock,
  onClose,
  where,
}: Props) {
  const [saving, setSaving] = useState(false)

  const sections = sectionsOf(controls)
  /*
   * Which *one* is expanded, rather than a list of what is hidden: every heading
   * stays on screen whatever is open, and the card only has room to show one
   * section's knobs at the size it is. Keyed by `scope ?? ''`, because the
   * unscoped section is a real section whose name happens to be nothing, and
   * `null` is already taken by "all of them shut".
   */
  const [chosen, setChosen] = useState<string | null | undefined>(undefined)
  /*
   * Three states, not two: nothing chosen yet, one section chosen, or all of
   * them deliberately shut. The first cannot be an initial `useState` value —
   * the manifest arrives a render or two after the card mounts, so anything
   * computed from `sections` up there is computed from nothing.
   */
  const first = sections[0]
  const openId = chosen === undefined ? (first ? (first.scope ?? '') : null) : chosen

  /*
   * One open menu at a time, for the whole card rather than per field — two
   * dropdowns open at once in a 316px panel is two menus arguing for the same
   * room. `useMenu` is the header's, unchanged: it closes on Escape and on a
   * click outside whatever its ref is on, which here is the card.
   */
  const menu = useMenu()
  const say = useToast()

  /*
   * What "unchanged" means for this card.
   *
   * Usually the control defaults, and for a catalogue entry not quite: a derived optional
   * string opens *unset*, because sending `''` where the component wrote `kbd?: string`
   * draws a shortcut chip nothing in the app renders. That is the state it opened in, so
   * it is the state Reset returns to and the one the count measures against — otherwise
   * the panel opens claiming a change nobody made, and Reset undoes the correctness.
   */
  const base = { ...defaults(controls), ...opening }

  /** One knob, in the subject or in a scope. Scopes are one level, so this is too. */
  const set = (scope: string | null, key: string, next: Primitive | null) => {
    // Choosing from a menu is the end of the choice, so the menu goes away.
    // Lists never opened one, and closing what is already closed costs nothing.
    menu.close()
    if (!scope) return onChange({ ...values, [key]: next })
    const current = (values[scope] ?? {}) as Record<string, Primitive | null>
    onChange({ ...values, [scope]: { ...current, [key]: next } })
  }

  /*
   * The card's own artifacts are unfiltered, and that is the change `pick` made
   * unnecessary. A panel could only ever guess which candidate a value belonged
   * to, so it needed a knob declaring the answer in advance; the bench narrows
   * by being pointed at instead — see `at-bench__take`.
   */
  const handoff = values

  async function save() {
    setSaving(true)
    try {
      const res = await fetch('/__atelier/save', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ designId, values: handoff }),
      })
      const saved = readSave(await res.json())
      // The last two segments only. `where` has already named the study and
      // the design, so the rest of the path is the part you could have worked
      // out — and a full path wraps the toast onto a second line.
      say(`Saved ${where} to ${saved.json.split('/').slice(-2).join('/')}`)
    } catch (err) {
      say((err as Error).message, 'error')
    } finally {
      setSaving(false)
    }
  }

  async function copy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text)
      say(`Copied ${label} for ${where}`)
    } catch {
      say('Clipboard blocked — nothing was copied', 'error')
    }
  }

  /**
   * One button per edge. Pressing the far edge moves the card there in the mode
   * it is already in; pressing the edge it is already on leaves it there and
   * changes the mode. Two buttons, four states, and neither of them a switch you
   * have to hold in your head — each draws the state it would put you in.
   */
  function edge(at: Side) {
    const here = side === at
    const next: Mode = here ? (mode === 'detached' ? 'attached' : 'detached') : mode
    const label = `${next === 'detached' ? 'Detached' : 'Attached'}, ${at} edge`
    return (
      <button
        type="button"
        className="at-tweaks__edge"
        data-edge={at}
        data-here={here || undefined}
        title={label}
        aria-label={label}
        onClick={() => onDock({ side: at, mode: next })}
      >
        <Glyph name={next === 'detached' ? 'float' : 'dock'} size={13} />
      </button>
    )
  }

  // Over the knobs actually on screen: a knob that is not drawn cannot have been
  // moved by anyone, and a badge counting one is a badge pointing at nothing.
  const moved = sections.reduce(
    (n, s) => n + movedIn(split(s.entries, values, controls).shown, values, base, s.scope),
    0,
  )

  return (
    <aside className="at-tweaks" data-side={side} data-mode={mode} ref={menu.ref}>
      <div className="at-tweaks__head">
        <div className="at-tweaks__ident">
          <b>{title}</b>
          <small>{subtitle ?? designId}</small>
        </div>
        {moved > 0 && (
          <span className="at-tweaks__badge" title={`${moved} knobs off default`}>
            {moved}
          </span>
        )}
        {edge('left')}
        {edge('right')}
        <button
          type="button"
          className="at-tweaks__close"
          aria-label="Close tweaks"
          onClick={onClose}
        >
          <Glyph name="close" size={13} />
        </button>
      </div>

      {/*
       * The panes are the structure: every scope's heading is a fixed row, and
       * only the open one flexes — so the list of scopes never scrolls out of
       * reach, the knobs scroll inside what the headings leave, and the rows
       * below the open section sit against the footer whichever one is open.
       */}
      <div className="at-tweaks__panes">
        {sections.length === 0 && (
          <div className="at-tweaks__empty">
            This design exports no <code>controls</code>, so there is nothing to tweak.
          </div>
        )}
        {sections.map((section) => {
          const id = section.scope ?? ''
          // The unscoped section is the design itself; the card is already
          // titled with its name, so the heading says what it holds instead.
          const name = section.scope ?? subject
          const on = openId === id
          const { shown, hidden } = split(section.entries, values, controls)
          const count = movedIn(shown, values, base, section.scope)
          return (
            <section className="at-tweaks__pane" key={id} data-open={on || undefined}>
              <h2 className="at-tweaks__paneHead">
                <button
                  type="button"
                  className="at-tweaks__paneName"
                  onClick={() => setChosen(on ? null : id)}
                >
                  <span className="at-tweaks__caret" data-open={on || undefined}>
                    <Chevron size={10} />
                  </span>
                  <span className="at-tweaks__scope">{name}</span>
                  {!on && (
                    <span className="at-tweaks__count" data-moved={count > 0 || undefined}>
                      {count > 0 ? `${count}/${shown.length}` : shown.length}
                    </span>
                  )}
                </button>
              </h2>
              {on && (
                <div className="at-tweaks__knobs">
                  {shown.map(([key, control]) => {
                    /*
                     * A knob the stored state has never held falls back to its own
                     * default, which is what `reconcile` would have put there anyway.
                     *
                     * `null` is NOT that case and must survive: it is the not-sent state,
                     * and coalescing it into the default is the difference between a knob
                     * declining to send a prop and one sending its default value.
                     */
                    const stored = section.scope
                      ? ((values[section.scope] ?? {}) as Record<string, Primitive | null>)[key]
                      : (values[key] as Primitive | null | undefined)
                    // Scoped, because two scopes may each declare a `radius`.
                    const fieldId = section.scope ? `${section.scope}.${key}` : key
                    return (
                      <Field
                        key={key}
                        name={key}
                        control={control}
                        value={stored === undefined ? defaultValue(control) : stored}
                        onChange={(v) => set(section.scope, key, v)}
                        open={menu.open === fieldId}
                        onToggle={() => menu.toggle(fieldId)}
                        {...(marks?.[key] === undefined ? {} : { mark: marks[key] })}
                      />
                    )
                  })}
                  <Withheld
                    entries={hidden}
                    values={values}
                    controls={controls}
                    scope={section.scope}
                  />
                </div>
              )}
            </section>
          )
        })}
      </div>

      <div className="at-tweaks__foot">
        <div className="at-tweaks__acts">
          {/* No Save in an exported file. It writes through a dev-server route,
              and there is no server behind a document someone opened off a disk
              — so the button would fail every time it was pressed. The two Copy
              verbs still work and are the way a reader gets values back out. */}
          {exported === null && (
            <button
              className="at-btn at-btn--primary"
              onClick={() => void save()}
              disabled={saving}
            >
              Save
            </button>
          )}
          {/* The two Copy verbs and Reset, as words rather than buttons: they are
              reached once a session, and three more filled rectangles beside
              Save would make the footer read as four equal choices. */}
          <span className="at-tweaks__verbs">
            <button
              className="at-btn at-btn--word"
              onClick={() =>
                void copy(
                  JSON.stringify({ design: designId, values: handoff }, null, 2),
                  'tweaks JSON',
                )
              }
            >
              json
            </button>
            {/* No link out of an export. What it copies is
                `location.origin + location.pathname`, which on a `file://`
                document is the reader's own absolute path — a link that works
                for them and is meaningless to anyone they send it to. Same
                treatment as the header's Prompt cell, and for the same reason:
                a verb whose output assumes a shared server has no job in a file
                that was made to travel without one. `json` still carries the
                values for anyone who wants them. */}
            {exported === null && (
              <button
                className="at-btn at-btn--word"
                onClick={() =>
                  void copy(
                    `${location.origin}${location.pathname}?d=${encodeURIComponent(designId)}&s=${encodeValues(values)}`,
                    'shareable link',
                  )
                }
              >
                link
              </button>
            )}
            <button
              className="at-btn at-btn--word"
              onClick={() => {
                onChange(base)
                say(`Reset ${where} to its defaults`)
              }}
            >
              reset
            </button>
          </span>
        </div>
      </div>
    </aside>
  )
}
