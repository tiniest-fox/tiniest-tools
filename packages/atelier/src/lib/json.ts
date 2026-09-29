/**
 * True for a plain JSON object, which is the only shape worth reading a field
 * off. Arrays are excluded on purpose: `typeof [] === 'object'` is the trap this
 * exists to close.
 *
 * A predicate rather than a cast, because everything this package parses — a
 * save body, `.atelier/atelier.config.json`, a saved state — is a file or a
 * request a person is free to hand-edit. `as` would be a claim about it; this
 * is a check of it.
 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
