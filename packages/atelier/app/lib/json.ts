/**
 * True for a plain JSON object, which is the only shape worth reading a field
 * off. Arrays are excluded on purpose: `typeof [] === 'object'` is the trap this
 * exists to close.
 *
 * The Node side has the same guard in `@tiniestfox/kit/json`, as `isObject`. This copy
 * stays because `app/` ships as source and is compiled by Vite inside the host
 * repository, where the kit is not installed: an import of it would not resolve there.
 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
