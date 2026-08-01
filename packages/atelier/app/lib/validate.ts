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
  isControl,
  optionsOf,
  type Bundle,
  type ColorOptions,
  type Control,
  type Controls,
  type Options,
} from './controls'
import type { InjectReport } from './inject'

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

function checkControl(path: string, control: Control, issues: string[]) {
  const options = optionsOf(control)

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

  if (options) {
    const names = Object.keys(options)
    const declared = control.default
    if (declared !== undefined && names.length > 0 && !(String(declared) in options)) {
      issues.push(`${path}: default "${declared}" is not one of ${names.join(', ')}`)
    }
  }

  if (control.type === 'color') {
    if (control.options) checkSwatches(path, control.options, issues)
    else if (!isColor(control.default)) {
      issues.push(`${path}: default "${control.default}" is not a colour`)
    }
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

/** Everything answerable from the manifest alone. */
export function checkControls(controls: Controls): string[] {
  const issues: string[] = []

  for (const [key, node] of Object.entries(controls)) {
    if (isControl(node)) {
      checkControl(key, node, issues)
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
        checkControl(`${key}.${inner}`, child, issues)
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
 * Scopes against tags, both directions.
 *
 * A scope with no tag is a panel section pointing at nothing; a tag with no
 * scope breaks click-to-edit silently and looks like nothing at all. Read from
 * the DOM rather than the source, because what matters is that the thing is on
 * screen — a tag inside a branch that never renders is the same problem as no
 * tag at all.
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
  for (const tag of tagged) {
    if (!declared.has(tag)) {
      issues.push(`data-atelier="${tag}" is not a declared scope`)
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
