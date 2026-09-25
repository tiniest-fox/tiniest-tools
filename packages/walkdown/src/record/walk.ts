import type { Claim, Flow, Walkdown } from './schema.ts'
import { HUNK_REF } from './vocabulary.ts'

/** One claim with the path that reaches it in the tree, which keys its source (`source.ts`). */
export interface Located {
  readonly claim: Claim
  readonly path: string
}

/** Every claim in the tree, the central claim first, in document order. */
export function everyClaim(root: Walkdown): Located[] {
  const out: Located[] = []
  const visit = (claim: Claim, path: string): void => {
    out.push({ claim, path })
    claim.claims?.forEach((child, i) => visit(child, `${path}claims[${i}].`))
  }
  visit(root, '')
  return out
}

/**
 * A leaf's one markdown block, `null` for a leaf with none, or `undefined` for a claim
 * that is not a leaf.
 */
export function leafText(claim: Claim): string | null | undefined {
  const body = claim.body ?? []
  if ((claim.claims ?? []).length > 0 || (claim.code ?? []).length > 0 || body.length > 1) {
    return undefined
  }
  const only = body[0]
  if (only === undefined) return null
  return typeof only === 'string' ? only : undefined
}

/** A leaf has no page: its row shows its markdown in place. */
export const isLeaf = (claim: Claim): boolean => leafText(claim) !== undefined

/** A claim's flow block, if its body has one, with where it sits. */
export function flowOf(claim: Claim): { flow: Flow; index: number } | null {
  const index = (claim.body ?? []).findIndex((b) => typeof b !== 'string' && b.type === 'flow')
  const block = claim.body?.[index]
  return block !== undefined && typeof block !== 'string' && block.type === 'flow'
    ? { flow: block, index }
    : null
}

export interface HunkRef {
  readonly raw: string
  readonly file: string
  readonly index: number
  /** The hunk id without the slice: what `walkdown hunks` prints. */
  readonly id: string
  readonly slice: { readonly from: number; readonly to: number } | null
}

/** A hunk reference taken apart. The schema has already checked the shape. */
export function parseHunkRef(raw: string): HunkRef {
  const m = HUNK_REF.exec(raw)
  const g = m?.groups
  if (g === undefined || g['file'] === undefined || g['index'] === undefined) {
    throw new Error(`not a hunk id: ${raw}`)
  }
  const slice =
    g['from'] === undefined || g['to'] === undefined
      ? null
      : { from: Number(g['from']), to: Number(g['to']) }
  return {
    raw,
    file: g['file'],
    index: Number(g['index']),
    id: `${g['file']}#${g['index']}`,
    slice,
  }
}
