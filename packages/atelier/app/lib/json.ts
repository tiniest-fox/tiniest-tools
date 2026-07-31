/**
 * True for a plain JSON object, which is the only shape worth reading a field
 * off. Arrays are excluded on purpose: `typeof [] === 'object'` is the trap this
 * exists to close.
 *
 * `src/lib/json.ts` is the same eleven lines. They stay apart because the viewer
 * is bundled for a browser and the CLI is not — importing across that seam is
 * what the lint config forbids — and a guard this size is cheaper to duplicate
 * than a shared package would be to introduce.
 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
