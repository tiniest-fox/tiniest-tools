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
  colorSwatch,
  isControl,
  optionsOf,
  type Control,
  type Controls,
} from './controls'

function isColor(value: string): boolean {
  if (typeof CSS === 'undefined' || !CSS.supports) return true
  return CSS.supports('color', value)
}

function checkControl(path: string, control: Control, issues: string[]) {
  const options = optionsOf(control)

  if (control.type === 'range') {
    if (control.min > control.max) issues.push(`${path}: min (${control.min}) is above max (${control.max})`)
    if (control.step !== undefined && control.step <= 0) issues.push(`${path}: step must be positive`)
  }

  if (control.type === 'enum' && Object.keys(control.options).length === 0) {
    issues.push(`${path}: enum has no options`)
  }

  if (options) {
    const names = Object.keys(options)
    const declared = control.default
    if (declared !== undefined && names.length > 0 && !(declared in options)) {
      issues.push(`${path}: default "${declared}" is not one of ${names.join(', ')}`)
    }
  }

  if (control.type === 'color') {
    if (control.options) {
      for (const [name, option] of Object.entries(control.options)) {
        const swatch = colorSwatch(option)
        if (!isColor(swatch)) {
          issues.push(
            `${path}.${name}: the panel cannot draw "${swatch}" — give the option a swatch, as { value, swatch }`,
          )
        }
      }
    } else if (!isColor(control.default)) {
      issues.push(`${path}: default "${control.default}" is not a colour`)
    }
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
    if (!node || typeof node !== 'object') {
      issues.push(`${key}: not a control or a scope`)
      continue
    }

    // The commonest way to land here is a control the harness no longer has —
    // `type: 'select'` reads as a scope, and its knobs then vanish silently.
    const type = (node as { type?: unknown }).type
    if (typeof type === 'string') {
      issues.push(`${key}: "${type}" is not a control type — use one of ${CONTROL_TYPES.join(', ')}`)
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
      .filter(([, node]) => !isControl(node) && typeof (node as { type?: unknown })?.type !== 'string')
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
