import type { Claim, Flow, Walkdown, Walkthrough } from './schema.ts'
import type { Segment } from './source.ts'
import { HUNK_REF, LINE_RANGE } from './vocabulary.ts'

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

/** A claim's walkthrough block, if its body has one, with where it sits. */
export function walkthroughOf(claim: Claim): { walk: Walkthrough; index: number } | null {
  const index = (claim.body ?? []).findIndex(
    (b) => typeof b !== 'string' && b.type === 'walkthrough',
  )
  const block = claim.body?.[index]
  return block !== undefined && typeof block !== 'string' && block.type === 'walkthrough'
    ? { walk: block, index }
    : null
}

/** A run of a hunk's printed lines, counted from 1, both ends kept. */
export interface LineRange {
  readonly from: number
  readonly to: number
}

export interface HunkRef {
  readonly raw: string
  readonly file: string
  readonly index: number
  /** The hunk id without the slice: what `walkdown hunks` prints. */
  readonly id: string
  /** The ranges the slice keeps, in the order written; null for the whole hunk. */
  readonly ranges: readonly LineRange[] | null
}

/** `a-b`, or `a` for one line. */
export function parseRange(text: string): LineRange | null {
  const m = LINE_RANGE.exec(text)?.groups
  if (m === undefined || m['from'] === undefined) return null
  const from = Number(m['from'])
  return { from, to: m['to'] === undefined ? from : Number(m['to']) }
}

/** A hunk reference taken apart. The schema has already checked the shape. */
export function parseHunkRef(raw: string): HunkRef {
  const m = HUNK_REF.exec(raw)
  const g = m?.groups
  if (g === undefined || g['file'] === undefined || g['index'] === undefined) {
    throw new Error(`not a hunk id: ${raw}`)
  }
  return {
    raw,
    file: g['file'],
    index: Number(g['index']),
    id: `${g['file']}#${g['index']}`,
    ranges:
      g['ranges'] === undefined ? null : g['ranges'].split(',').flatMap((r) => parseRange(r) ?? []),
  }
}

/**
 * Why a slice cannot be drawn as written, or null: a range that runs backwards, or one
 * that does not start after the range before it ends. `⋯` stands for lines left out, so
 * ranges that touch or go back would draw one where nothing was.
 */
export function sliceProblem(ref: HunkRef): string | null {
  const ranges = ref.ranges ?? []
  for (const [i, r] of ranges.entries()) {
    if (r.from > r.to) return `"${ref.raw}" slices backwards at ${r.from}-${r.to}`
    const before = ranges[i - 1]
    if (before !== undefined && r.from <= before.to + 1) {
      return `"${ref.raw}": ${r.from} does not come after the range before it with a line left out between, so there is nothing for ⋯ to stand for`
    }
  }
  return null
}

/**
 * Every hunk reference a claim holds, with the path to it: its `code`, each snippet's, each
 * flow step's lines and key lines, and each walkthrough step's key lines. `check`, coverage and `build` go through all of
 * them, so a reference in a figure resolves as one in a header does.
 */
export function hunkRefsOf(claim: Claim): { fields: Segment[]; raw: string }[] {
  const out: { fields: Segment[]; raw: string }[] = (claim.code ?? []).map((raw, i) => ({
    fields: ['code', i],
    raw,
  }))
  for (const [b, block] of (claim.body ?? []).entries()) {
    if (typeof block === 'string') continue
    if (block.type === 'snippet') {
      block.code.forEach((raw, i) => out.push({ fields: ['body', b, 'code', i], raw }))
    }
    if (block.type === 'walkthrough') {
      for (const [step, code] of Object.entries(block.code ?? {})) {
        code.key.forEach((raw, i) => out.push({ fields: ['body', b, 'code', step, 'key', i], raw }))
      }
    }
    if (block.type !== 'flow') continue
    const steps = Object.entries(block.code ?? {}).flatMap(([step, code]) =>
      (['lines', 'key'] as const).flatMap((field) =>
        (code[field] ?? []).map((raw, i) => ({ fields: ['body', b, 'code', step, field, i], raw })),
      ),
    )
    out.push(...steps)
  }
  return out
}
