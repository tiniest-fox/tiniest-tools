import { r2 } from './r2.ts'
import type { Target } from './target.ts'

/**
 * Everywhere a page can be sent.
 *
 * One entry, and the seam is built for a second — `--s3` over a signed
 * `PutObject`, which would reach S3, B2, Spaces and anything else speaking that
 * API. It is deliberately not written yet: an abstraction with one
 * implementation is a guess about the second, and the honest way to find out
 * whether this shape holds is to add one when somebody needs it rather than to
 * design against an imagined caller.
 *
 * What the seam does already guarantee is the part worth guaranteeing: every
 * target puts a page at the key its tool names, so a link differs between
 * providers only in its host.
 */
export const TARGETS: Target[] = [r2]

/** The target these flags select, or `null` when none was asked for. */
export function targetFrom(has: (flag: string) => boolean): Target | null {
  return TARGETS.find((target) => has(target.flag)) ?? null
}
