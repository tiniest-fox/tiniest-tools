/**
 * Cheap checks on a manifest, and on whether it matches what got rendered.
 *
 * These are the mistakes that are exact — a name that is not in its own options,
 * a scope with nothing on screen to point at. Nothing here tries to know the
 * host repo's design system: whether `bg-brand-600` is a real class is a
 * question for the codebase the agent is already running in.
 *
 * They run in the frame, which is the one place that has both halves — the
 * manifest as an object and the markup as a DOM.
 */

import {
  CONTROL_TYPES,
  colorValue,
  controlAt,
  frameOf,
  isControl,
  optionsOf,
  propsOf,
  type Bundle,
  type ColorOptions,
  type Control,
  type Controls,
  type Meta,
  type Options,
  type Values,
} from './controls'
import type { InjectReport } from './inject'
import type { WireDeclared } from './wireReport'

function isColor(value: string): boolean {
  // `atelier shot` runs this in a real browser, but a manifest can also be
  // checked outside one, and a check that cannot run is not a failed check.
  if (typeof CSS === 'undefined') return true
  return CSS.supports('color', value)
}

/**
 * A manifest is written by hand, so `Controls` is a claim about it rather than a
 * guarantee — which is the whole reason this file exists. Guards here take
 * `unknown` deliberately: checking a value the types already promise is exactly
 * what the checker has to do.
 */
function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null
}

/**
 * The one check that has to see the rest of the manifest.
 *
 * Everything else about a control is answerable from the control, which is why
 * `checkControl` took three arguments for so long. `when` names *another* knob,
 * so a typo in it is invisible locally and fatal in exactly the quiet way this
 * file exists to catch: a path that resolves to nothing reads as `undefined`,
 * which never equals what `when` wanted, so the knob is hidden **permanently**
 * and the foot of the section reports it as waiting on a knob that does not
 * exist. Nothing throws, and a manifest that looks right in the file produces a
 * panel quietly missing a control.
 *
 * Not checked here: whether a chain is *reachable*. Deciding that a knob can
 * never be shown means searching the product of every enum and toggle in the
 * manifest, which is the offline search `atelier read` is the place for.
 */
function checkWhen(path: string, control: Control, controls: Controls, issues: string[]) {
  if (!control.when) return
  const [scope] = path.split('.')

  for (const [target, asked] of Object.entries(control.when)) {
    if (target === path) {
      issues.push(`${path}: when refers to itself`)
      continue
    }

    const gate = controlAt(controls, target)
    if (!gate) {
      // The likeliest cause by far, so it is worth saying rather than leaving
      // "no such knob" to be puzzled over: paths are absolute, the way
      // `useTweak` reads them, so a sibling inside a scope needs naming in full.
      const sibling =
        scope !== undefined && !target.includes('.') && controlAt(controls, `${scope}.${target}`)
      issues.push(
        sibling
          ? `${path}: when names "${target}", which is not a root knob — write "${scope}.${target}"`
          : `${path}: when names "${target}", which is not a knob`,
      )
      continue
    }

    // A list asks for any of its values, so every one of them has to be a value the
    // gate can hold — an unreachable member is the same silent defect as a wrong
    // single value, only harder to spot because the knob still shows sometimes.
    for (const want of Array.isArray(asked) ? asked : [asked]) {
      if (gate.type === 'toggle' && typeof want !== 'boolean') {
        issues.push(`${path}: when wants ${JSON.stringify(want)} from "${target}", a toggle`)
        continue
      }

      // Against the option *names*, because `when` is compared with state and
      // state records the name. A design writing the resolved value here gets a
      // knob that is never shown and no reason why.
      const options = optionsOf(gate)
      if (options && !(String(want) in options)) {
        issues.push(
          `${path}: when wants "${String(want)}" from "${target}", which offers ${Object.keys(options).join(', ')}`,
        )
      }
    }
  }
}

function checkControl(path: string, control: Control, controls: Controls, issues: string[]) {
  const options = optionsOf(control)
  checkWhen(path, control, controls, issues)

  if (control.type === 'range') {
    if (control.min > control.max)
      issues.push(`${path}: min (${control.min}) is above max (${control.max})`)
    if (control.step !== undefined && control.step <= 0)
      issues.push(`${path}: step must be positive`)
  }

  if (control.type === 'enum') {
    if (Object.keys(control.options).length === 0) issues.push(`${path}: enum has no options`)
    else checkBundles(path, control.options, issues)
  }

  // A free colour's value space is larger than its option list, so a default
  // outside it is legal there and nowhere else. The colour branch below checks
  // that it is at least a colour.
  const free = control.type === 'color' && control.free === true

  if (options && !free) {
    const names = Object.keys(options)
    const declared = control.default
    if (declared !== undefined && names.length > 0 && !(String(declared) in options)) {
      issues.push(`${path}: default "${declared}" is not one of ${names.join(', ')}`)
    }
  }

  if (control.type === 'color') {
    if (control.options) {
      checkSwatches(path, control.options, issues)
      if (free) checkFree(path, control.options, control.default, issues)
    } else if (!isColor(control.default)) {
      issues.push(`${path}: default "${control.default}" is not a colour`)
    }
  }
}

/**
 * A palette can only offer the escape hatch if its options *are* colours.
 *
 * This is the check `free` was worth adding a flag for. An option's value need
 * not be a colour — `bg-brand-600` painted as `#4f46e5` is the documented shape —
 * and the design behind such a knob is expecting a class name. An arbitrary hex
 * reaching it is a broken class: the component renders, unstyled, and nothing
 * anywhere says why, because `resolve` cannot tell a deliberate free value from a
 * stale one and passes both through. Nothing else in the tool can catch it, and
 * neither can the person looking at the result.
 *
 * The swatch is not what is tested — `checkSwatches` has that, and a swatch is
 * only ever the panel's chip. What has to be a colour is the value the design
 * receives, since that is the slot the hatch writes into.
 */
function checkFree(path: string, options: ColorOptions, fallback: string, issues: string[]) {
  const wrong = Object.entries(options)
    .filter(([, option]) => !isColor(colorValue(option)))
    .map(([name]) => name)

  if (wrong.length > 0) {
    issues.push(
      `${path}: free, but ${wrong.join(', ')} resolve to values that are not colours — an arbitrary colour would reach the design where it expects those`,
    )
  }

  if (!(fallback in options) && !isColor(fallback)) {
    issues.push(
      `${path}: default "${fallback}" is neither one of ${Object.keys(options).join(', ')} nor a colour`,
    )
  }
}

/**
 * Fat options, checked against each other rather than against a schema: the
 * first declared option is the shape, and the rest have to match it.
 *
 * This is the check the feature was worth building with. An option missing
 * `tracking` hands the design `undefined` and the design *draws* — one face
 * untracked, nothing said anywhere — which is the failure class this file exists
 * for. Anchoring on the first option rather than the union of all keys keeps a
 * typo to one complaint about the option that has it.
 */
function checkBundles(path: string, options: Options, issues: string[]) {
  const entries = Object.entries(options)
  const bundles = entries.filter((entry): entry is [string, Bundle] => typeof entry[1] !== 'string')
  const first = bundles[0]
  if (first === undefined) return

  if (bundles.length !== entries.length) {
    const plain = entries.filter(([, option]) => typeof option === 'string').map(([name]) => name)
    issues.push(
      `${path}: mixes bundles with plain values (${plain.join(', ')}) — an enum is one or the other`,
    )
  }

  const [shape, reference] = first
  const keys = Object.keys(reference)
  if (keys.length === 0) issues.push(`${path}.${shape}: a bundle with no keys hands the design {}`)

  for (const [name, bundle] of bundles) {
    for (const key of Object.keys(bundle)) {
      // `Primitive` is what the type says and `unknown` is what the file is, per
      // the note at the top: a nested record would reach the design intact.
      const value: unknown = bundle[key]
      if (isObject(value)) {
        issues.push(`${path}.${name}.${key}: a bundle holds strings, numbers and booleans`)
      }
      if (name !== shape && !(key in reference)) {
        issues.push(`${path}.${name}: "${key}" is not in ${shape}, so only this option has it`)
      }
    }
    if (name === shape) continue
    for (const key of keys) {
      if (key in bundle) continue
      issues.push(`${path}.${name}: no "${key}" — the design gets undefined and draws anyway`)
    }
  }
}

/**
 * Every colour option has to be something the panel can actually paint — and,
 * now that a record can also mean a bundle, has to be the pair colour expects. A
 * `{ value }` with no swatch used to report as *cannot draw "undefined"*, which
 * sends you looking at the colour rather than at the missing field.
 */
function checkSwatches(path: string, options: ColorOptions, issues: string[]) {
  for (const [name, option] of Object.entries(options)) {
    if (typeof option !== 'string') {
      const missing = (['value', 'swatch'] as const).filter(
        (field) => typeof option[field] !== 'string',
      )
      if (missing.length > 0) {
        issues.push(
          `${path}.${name}: a colour option is { value, swatch } — no ${missing.join(' or ')} here. Bundles are enum-only`,
        )
        continue
      }
    }
    const swatch = typeof option === 'string' ? option : option.swatch
    if (isColor(swatch)) continue
    issues.push(
      `${path}.${name}: the panel cannot draw "${swatch}" — give the option a swatch, as { value, swatch }`,
    )
  }
}

/**
 * The `meta` export, checked for things it cannot mean.
 *
 * Separate from `checkControls` because it reads the other export. Everything
 * here is a contradiction rather than a break: the design renders, and something
 * it asked for is being quietly ignored — which is the failure class this file
 * exists for.
 */
export function checkMeta(meta: unknown): string[] {
  const issues: string[] = []
  if (!isObject(meta)) return issues

  // `unknown` in, per the note at the top of this file: `meta` is hand-written,
  // so `Meta` is a claim about it and this is where the claim gets checked. The
  // read is narrowed here and `frameOf` gets a value it can trust.
  const declared: Meta = meta
  const frame = frameOf(declared)

  if (frame === null) return issues

  /*
   * A fit takes its width from its content and is capped by the viewport, so it
   * has nothing to check: no declared width, no pad, no ground. `minWidth` and
   * `desktopOnly` *do* still mean something on one, unlike on a widget — the cap
   * is a viewport, so a floor under it is a real claim — which is why this
   * returns before the widget rules below rather than sharing them.
   */
  if (frame === 'fit') return issues

  if (declared.minWidth !== undefined || declared.desktopOnly === true) {
    const said =
      declared.desktopOnly === true ? 'desktopOnly' : `minWidth: ${String(declared.minWidth)}`
    issues.push(
      `meta.${said} on a widget does nothing — a floor is a claim about a viewport, and a widget has none`,
    )
  }
  if (!(frame.width > 0)) issues.push('meta.frame.width must be a positive number')
  if (!(frame.pad >= 0)) issues.push('meta.frame.pad must be zero or more')
  if (frame.ground !== null && !isColor(frame.ground)) {
    issues.push(`meta.frame.ground: "${frame.ground}" is not a colour`)
  }

  return issues
}

/**
 * The `specimens` export — a design that produces several widgets.
 *
 * Every one of these ends with something missing from a bench rather than an
 * error: a specimen that cannot render is a blank page of paper among four good
 * ones, which reads as the design's fault.
 */
export function checkSpecimens(specimens: unknown, controls: Controls): string[] {
  const issues: string[] = []
  if (specimens === undefined) return issues
  if (!isObject(specimens)) {
    issues.push('specimens must be an object of named specimens')
    return issues
  }

  const entries = Object.entries(specimens)
  if (entries.length === 0) {
    issues.push('specimens is empty — a design with none should export a component instead')
  }

  // Scope → the specimen that claimed it, so a second claim can name the first.
  const owner = new Map<string, string>()

  for (const [key, value] of entries) {
    if (!isObject(value)) {
      issues.push(`specimens.${key}: not a specimen`)
      continue
    }
    const specimen: { render?: unknown; frame?: unknown; scopes?: unknown } = value
    if (typeof specimen.render !== 'function') {
      issues.push(`specimens.${key}: no render — a specimen is { render } plus what to call it`)
    }
    // Its own frame is optional, but a declared one still has to be a frame —
    // and must not be a page. Not a size rule: a page takes its width from the
    // chrome, so the sheet is left with no number to lay it out at. Width is
    // otherwise unbounded here, because a wide set is a legitimate set.
    if (specimen.frame !== undefined) {
      const named = specimen.frame
      if (named === 'page') {
        issues.push(
          `specimens.${key}.frame: a specimen is a widget — a page takes its width from the chrome, so the sheet has nothing to lay it out at. Declare a width, or make it a design of its own if it is a whole screen`,
        )
      } else if (named !== 'widget' && !isObject(named)) {
        issues.push(`specimens.${key}.frame: expected 'widget' or { width, ground, pad }`)
      }
    }
    checkSpecimenScopes(key, specimen.scopes, controls, owner, issues)
  }

  return issues
}

/**
 * One specimen's claimed scopes, against the manifest that has to contain them.
 *
 * Every one of these ends in a wrong handoff rather than a broken screen, which
 * is the class of failure this file exists for: a claimed scope that does not
 * exist drops nothing, and a scope claimed twice is dropped for whichever
 * specimen is read second — so the artifact is quietly missing a decision.
 */
function checkSpecimenScopes(
  key: string,
  scopes: unknown,
  controls: Controls,
  owner: Map<string, string>,
  issues: string[],
) {
  if (scopes === undefined) return
  if (!Array.isArray(scopes)) {
    issues.push(`specimens.${key}.scopes: expected a list of scope names`)
    return
  }

  for (const scope of scopes as unknown[]) {
    if (typeof scope !== 'string') {
      issues.push(`specimens.${key}.scopes: a scope is named by a string`)
      continue
    }
    const node = controls[scope]
    if (node === undefined) {
      issues.push(`specimens.${key}.scopes: no scope called "${scope}" in this manifest`)
    } else if (isControl(node)) {
      issues.push(
        `specimens.${key}.scopes: "${scope}" is a control, not a scope — an unscoped knob is a global and belongs to every specimen`,
      )
    }

    const held = owner.get(scope)
    if (held === undefined) owner.set(scope, key)
    else issues.push(`specimens: "${scope}" is claimed by both ${held} and ${key}`)
  }
}

/** Everything answerable from the manifest alone. */
export function checkControls(controls: Controls): string[] {
  const issues: string[] = []

  for (const [key, node] of Object.entries(controls)) {
    if (isControl(node)) {
      checkControl(key, node, controls, issues)
      continue
    }
    if (!isObject(node)) {
      issues.push(`${key}: not a control or a scope`)
      continue
    }

    // The commonest way to land here is a control the harness no longer has —
    // `type: 'select'` reads as a scope, and its knobs then vanish silently.
    const type = (node as { type?: unknown }).type
    if (typeof type === 'string') {
      issues.push(
        `${key}: "${type}" is not a control type — use one of ${CONTROL_TYPES.join(', ')}`,
      )
      continue
    }

    for (const [inner, child] of Object.entries(node)) {
      if (isControl(child)) {
        checkControl(`${key}.${inner}`, child, controls, issues)
        continue
      }
      const childType = (child as { type?: unknown } | null)?.type
      if (typeof childType === 'string') {
        issues.push(`${key}.${inner}: "${childType}" is not a control type`)
      } else {
        issues.push(`${key}.${inner}: scopes are one level deep`)
      }
    }
  }

  return issues
}

/**
 * Every declared scope, against the tag it needs on screen.
 *
 * A scope with no tag is a panel section pointing at nothing. Read from the DOM
 * rather than the source, because what matters is that the thing is on screen — a
 * tag inside a branch that never renders is the same problem as no tag at all.
 *
 * **One direction only, deliberately.** This used to warn the other way too, for a
 * `data-atelier` that was not also a declared control scope. That was right when a
 * tag existed to wire up a panel section and nothing else; it is wrong now that
 * `atelier read --scope <name>` is how an agent points at the thing it just
 * changed. Under that reading, tagging a region liberally is a virtue and the cost
 * of tagging one should be nothing — and a warning fired at someone for tagging a
 * region they have no intention of putting a knob on is fighting the primary use
 * case, not catching a mistake. It also fired on every design in a real round, on
 * every shot, all round, while producing the crop anyway.
 *
 * The typo case it was nominally guarding — a tag misspelled against its scope —
 * is still caught, by the loop below, from the side that has a declaration to
 * compare against.
 */
export function checkTags(controls: Controls, root: ParentNode): string[] {
  const issues: string[] = []
  const declared = new Set(
    Object.entries(controls)
      // A misspelled control type reads as a scope, and `checkControls` already
      // says so — repeating it here as a missing tag sends you looking for the
      // wrong thing.
      .filter(
        ([, node]) =>
          !isControl(node) && typeof (node as { type?: unknown } | null)?.type !== 'string',
      )
      .map(([key]) => key),
  )

  const tagged = new Set<string>()
  for (const el of root.querySelectorAll('[data-atelier]')) {
    const name = el.getAttribute('data-atelier')?.trim()
    if (name) tagged.add(name)
  }

  for (const scope of declared) {
    if (!tagged.has(scope)) {
      issues.push(`scope "${scope}" has no data-atelier="${scope}" on screen`)
    }
  }

  return issues
}

/**
 * Every `useTweak` path, against the manifest it has to name a knob in.
 *
 * The same class of failure as a scope with no tag, from the other side: the
 * design has a switch on screen and the switch writes nowhere. Clicking it
 * throws — `useTweak` refuses rather than dropping the write — but that only
 * says so once someone clicks, and a picture of the design says nothing at all.
 * This is what puts it in front of whoever is writing the design.
 *
 * Filtered here rather than recorded that way, because the report accumulates
 * across an HMR edit and a knob renamed mid-session would otherwise complain
 * about its old path for the rest of the session.
 */
export function checkTweaks(controls: Controls, paths: readonly string[]): string[] {
  return paths
    .filter((path) => controlAt(controls, path) === null)
    .map((path) => `useTweak("${path}") names no knob in this manifest — the write would throw`)
}

/**
 * The wireframe kit, against the manifest it says it is driving.
 *
 * Two failures, and both are the class this whole file exists for — the design
 * renders, the picture looks right, and the thing that is wrong is a
 * disagreement no screenshot can show.
 *
 * **A part whose value disagrees with its knob.** `<WireDialog open={x} knob="modal">`
 * is handed a value and told a path, and nothing in the type system says the two
 * are the same thing. Pass a `useState` boolean and the panel says one thing while
 * the screen shows another, the saved handoff records the panel's, and both halves
 * are behaving — which is exactly why `SKILL.md` forbids it and why nothing
 * previously reported it. The knob sweep catches it eventually, by finding the knob
 * dead; this catches it on the first render, and says which part.
 *
 * **A value that is not in its own `of` map.** `optionName` falls back to the first
 * option, so a stale or mismatched map renders a plausible wrong answer. That one
 * the part can see and nothing else can, so it is carried up rather than derived.
 *
 * A knob naming nothing is deliberately *not* reported here — every part calls
 * `useTweak` with its path, so `checkTweaks` already has it, and two messages for
 * one mistake sends you looking twice.
 */
export function checkWire(
  controls: Controls,
  values: Values,
  report: readonly WireDeclared[],
): string[] {
  const issues: string[] = []
  if (report.length === 0) return issues
  const props = propsOf(controls, values)

  for (const { part, knob, given, unmatched } of report) {
    if (unmatched !== undefined) {
      issues.push(
        `<${part} knob="${knob}"> was given ${JSON.stringify(unmatched)}, which is not a value in ` +
          `its \`of\` map — the first option is being shown instead. Pass the same options object ` +
          `the manifest declares`,
      )
    }

    // Reported by `checkTweaks` from the `useTweak` side. Saying it twice sends
    // you looking for two mistakes.
    if (controlAt(controls, knob) === null) continue

    const [head, inner] = knob.split('.')
    if (head === undefined) continue
    const scope = props[head]
    const held =
      inner === undefined
        ? scope
        : ((scope as Record<string, unknown> | undefined)?.[inner] ?? null)
    // A bundle reaches the design as an object, and comparing one to the scalar a
    // part was handed would fire on every correctly-wired enum. Those are out of
    // scope for this check rather than passing it.
    if (held !== null && typeof held === 'object') continue

    if (held !== given) {
      issues.push(
        `<${part} knob="${knob}"> was given ${JSON.stringify(given)} but the knob holds ` +
          `${JSON.stringify(held)} — two truths. The value must be the one this design received ` +
          `as a prop, never local state`,
      )
    }
  }

  return issues
}

/**
 * Whether the round's injection rules found anything.
 *
 * A rule that matched nothing is the failure mode this whole check exists for:
 * the design still renders, it just renders the host unchanged, so a screenshot
 * of it looks like a success and reads like a subtle design. Nothing else in the
 * tool can tell those two apart, and neither can the agent looking at the image.
 *
 * The untouched inventory is carried in the same message rather than a separate
 * one, because "nothing matched" and "here is what was on screen instead" are
 * one thought — it doubles as the menu of what the rule could have aimed at.
 */
export function checkInjection(report: InjectReport): string[] {
  const issues: string[] = []

  for (const label of report.missed) {
    const seen = report.untouched.length > 0 ? summarise(report.untouched) : 'nothing else rendered'
    issues.push(`injection: ${label} never fired — rendered and untouched: ${seen}`)
  }

  // Not a problem, and worth saying: a swap that reached through a memo() looks
  // exactly like a miss from the outside until you are told it did not.
  for (const [wrapper, label] of Object.entries(report.pierced)) {
    issues.push(`injection: ${wrapper} pierced → ${label}`)
  }

  return issues
}

/** Under a real host this lists every component below it; an unreadable line is an ignored one. */
function summarise(names: string[]): string {
  const shown = names.slice(0, 12).join(', ')
  return names.length > 12 ? `${shown}, +${names.length - 12} more` : shown
}
