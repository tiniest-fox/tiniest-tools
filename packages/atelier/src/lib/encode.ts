import { isRecord } from './json.ts'

/**
 * A knob's value. The manifest is one level deep — its root is the thing being
 * designed, and a nested object is a *scope*, a named part of it — so the type
 * bottoms out after one nesting and says so.
 */
export type ScalarValue = string | number | boolean

export type Values = Record<string, ScalarValue | Record<string, ScalarValue>>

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
  if (!isRecord(raw)) return {}

  const values: Values = {}
  for (const [key, value] of Object.entries(raw)) {
    if (isScalar(value)) values[key] = value
    else if (isRecord(value)) values[key] = scopeFrom(value)
  }
  return values
}

/** Matches app/lib/state.ts so a CLI-built URL and a panel-built URL agree. */
export function encodeValues(values: Values): string {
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
