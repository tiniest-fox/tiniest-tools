import { isObject } from '@tiniestfox/kit/json'
import { UsageError } from '@tiniestfox/kit/errors'

/**
 * A knob's value. The manifest is one level deep — its root is the thing being
 * designed, and a nested object is a *scope*, a named part of it — so the type
 * bottoms out after one nesting and says so.
 */
export type ScalarValue = string | number | boolean

export type Values = Record<string, ScalarValue | Record<string, ScalarValue>>

/**
 * What the frame's `?s=` accepts, which is one value wider than `Values`: `null`
 * is a knob deliberately not sent — an `optional` knob the panel switched off —
 * and `app/lib/controls.ts`'s `propsOf` leaves it off the props for it. The CLI
 * never writes one from `--set`, but a saved file holds them and a comparison
 * against the saved state has to send them through rather than drop them.
 */
export type Wire = Record<string, ScalarValue | null | Record<string, ScalarValue | null>>

function isScalar(value: unknown): value is ScalarValue {
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
}

/**
 * Read values off the wire — a save body, a decoded URL — keeping only what the
 * manifest could have produced.
 *
 * Dropping the rest rather than rejecting it is deliberate: the saved JSON is a
 * record of chosen knob values, and a knob that has since been renamed or
 * removed should not make an otherwise good save fail. What must not happen is
 * the file growing a shape nothing can read back, which is why the second level
 * is where this stops — see the `Values` comment above.
 */
function scopeFrom(raw: Record<string, unknown>): Record<string, ScalarValue> {
  const scope: Record<string, ScalarValue> = {}
  for (const [name, value] of Object.entries(raw)) {
    if (isScalar(value)) scope[name] = value
  }
  return scope
}

export function parseValues(raw: unknown): Values {
  if (!isObject(raw)) return {}

  const values: Values = {}
  for (const [key, value] of Object.entries(raw)) {
    if (isScalar(value)) values[key] = value
    else if (isObject(value)) values[key] = scopeFrom(value)
  }
  return values
}

/** Matches app/lib/state.ts so a CLI-built URL and a panel-built URL agree. */
export function encodeValues(values: Wire): string {
  return Buffer.from(JSON.stringify(values), 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

/** Parse `--set fontSize=20` into a typed value: numbers and booleans, else string. */
export function parseSetValue(raw: string): ScalarValue {
  if (raw === 'true') return true
  if (raw === 'false') return false
  if (raw !== '' && !Number.isNaN(Number(raw))) return Number(raw)
  return raw
}

/**
 * `--set heading.size=32` reaches into a scope. One dot, because the manifest is
 * one level deep.
 *
 * Here rather than in a command because `shot` and `read` both take `--set` and
 * mean exactly the same thing by it — and this is argv-to-values decoding, which
 * is what this file is. Exporting it from `shot.ts` would have made a command the
 * home of a thing two commands share.
 */
export function overridesFrom(pairs: string[]): Values {
  const overrides: Values = {}

  for (const pair of pairs) {
    const index = pair.indexOf('=')
    if (index < 0) throw new UsageError(`--set expects key=value, got "${pair}"`)
    const key = pair.slice(0, index)
    const value = parseSetValue(pair.slice(index + 1))

    const dot = key.indexOf('.')
    if (dot < 0) {
      overrides[key] = value
      continue
    }

    const scope = key.slice(0, dot)
    const existing = overrides[scope]
    const scoped: Record<string, ScalarValue> = typeof existing === 'object' ? existing : {}
    overrides[scope] = { ...scoped, [key.slice(dot + 1)]: value }
  }

  return overrides
}

/** `--set` and `--sweep` can name the same scope, so this merges rather than replaces. */
export function withOverride(values: Values, key: string, value: ScalarValue): Values {
  const dot = key.indexOf('.')
  if (dot < 0) return { ...values, [key]: value }

  const scope = key.slice(0, dot)
  const existing = values[scope]
  const scoped: Record<string, ScalarValue> = typeof existing === 'object' ? existing : {}
  return { ...values, [scope]: { ...scoped, [key.slice(dot + 1)]: value } }
}
