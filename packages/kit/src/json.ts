/**
 * True for a plain JSON object, which is the only shape worth reading a field off. Arrays
 * are excluded on purpose: `typeof [] === 'object'` is the trap this exists to close.
 *
 * A predicate rather than a cast, because what a tool parses — a config, a saved state, a
 * record's front matter, a request — is something a person or an agent is free to write
 * wrongly. `as` would be a claim about it; this is a check of it.
 *
 * `isObject`, not `isRecord`: in walkdown a record is a walkdown.
 */
export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
