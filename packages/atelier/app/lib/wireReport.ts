/**
 * What the wireframe parts declared, kept apart from the parts themselves.
 *
 * A module of its own for one reason: `./wire.tsx` imports the wireframe
 * stylesheet, so anything importing *it* pulls the skin — the borders, the
 * hatching and a 24KB font — into its own chunk. `app/frame.tsx` reads this
 * report for every design in the gallery, and a design that is not a wireframe
 * should not be paying for one.
 *
 * The same split `./tweak.ts` does not need, because nothing there has an asset
 * behind it.
 */
import type { Primitive } from './controls'

/**
 * One part, the knob it named, and the value it was handed.
 *
 * `unmatched` carries a value that failed to appear in an `of` map, which is the
 * one failure the parts can see and nothing else can: the lookup falls back to
 * the first option, so a mismatched map renders a plausible wrong answer rather
 * than an error.
 */
export type WireDeclared = {
  part: string
  knob: string
  given: Primitive
  unmatched?: string
}

/**
 * Keyed by part and knob and overwritten, so an HMR edit replaces the entry
 * rather than accumulating one.
 *
 * `getTweakReport` solves the same problem by filtering downstream, because a
 * path is expected to be stable and a stale one is a real complaint. Here the
 * value is expected to change on every knob turn and only the latest means
 * anything, so the key does the work instead.
 */
const declared = new Map<string, WireDeclared>()

export function declareWire(entry: WireDeclared): void {
  declared.set(`${entry.part}:${entry.knob}`, entry)
}

/** Read after the commit, by `app/frame.tsx`. */
export function getWireReport(): WireDeclared[] {
  return [...declared.values()]
}
