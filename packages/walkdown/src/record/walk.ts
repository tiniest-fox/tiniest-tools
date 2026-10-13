import type { Claim, Excerpt, Flow, Guide, Walkdown, Walkthrough } from './schema.ts'
import type { Segment } from './source.ts'
import { diffRows, linesOf, plainRows } from './texts.ts'
import type { TextRow } from './texts.ts'
import { HUNK_REF, LINE_RANGE, SOURCE_REF } from './vocabulary.ts'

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

/**
 * The claims a claim's atlases draw as entries, atlas by atlas in the order written: drawn
 * in the atlas, so not again as rows.
 */
export const atlasClaims = (claim: Claim): string[] =>
  (claim.body ?? []).flatMap((b) =>
    typeof b === 'string' || b.type !== 'atlas' ? [] : b.entries.map((e) => e.claim),
  )

/** A claim's guide block, if its body has one, with where it sits. */
export function guideOf(claim: Claim): { guide: Guide; index: number } | null {
  const index = (claim.body ?? []).findIndex((b) => typeof b !== 'string' && b.type === 'guide')
  const block = claim.body?.[index]
  return block !== undefined && typeof block !== 'string' && block.type === 'guide'
    ? { guide: block, index }
    : null
}

/** One file a guide lists, with the concept it is under and where both are written. */
export interface GuideEntry {
  /** The concept's claim. */
  readonly concept: string
  readonly file: Guide['concepts'][number]['files'][number]
  /** The path to the file, from the central claim. */
  readonly fields: readonly Segment[]
}

/** Every file the record's guide lists, concept by concept in the order written. */
export function guideFiles(root: Walkdown): GuideEntry[] {
  const found = guideOf(root)
  if (found === null) return []
  return found.guide.concepts.flatMap((concept, c) =>
    concept.files.map((file, f) => ({
      concept: concept.claim,
      file,
      fields: ['body', found.index, 'concepts', c, 'files', f],
    })),
  )
}

/**
 * The claims a claim's figures draw themselves, so they are not rows: its flow's or
 * walkthrough's steps and the claims their labels open, its annotations' claims and its
 * atlases' entries.
 */
export function figureClaims(claim: Claim): string[] {
  const steps = [...(flowOf(claim)?.flow.steps ?? []), ...(walkthroughOf(claim)?.walk.steps ?? [])]
  return [
    ...steps.flatMap((s) => (typeof s === 'string' ? [s] : (s.claim ?? []))),
    ...annotationSets(claim).flatMap((set) => set.annotations.map((n) => n.claim)),
    ...atlasClaims(claim),
  ]
}

/**
 * Whether a claim listed in a guide opens in place, in a frame grown from its row: nothing
 * under it needs a page, because its own figures draw every claim under it and each of those
 * is a leaf. Any other claim opens its page, since a frame holds no rows that open pages.
 */
export function opensInPlace(claim: Claim): boolean {
  const drawn = new Set(figureClaims(claim))
  return (claim.claims ?? []).every((c) => drawn.has(c.id) && isLeaf(c))
}

/** A run of a hunk's printed lines, counted from 1, both ends kept. */
export interface LineRange {
  readonly from: number
  readonly to: number
}

/**
 * A hunk id or a source reference, taken apart. A source reference reads as a hunk of the
 * whole file at `head`, every line context, so its id is the path and its slice counts the
 * file's own lines: everything that resolves a hunk id resolves one unchanged.
 */
export interface HunkRef {
  readonly raw: string
  readonly file: string
  /** The hunk's number within its file; 0 for a source reference. */
  readonly index: number
  /** The hunk id without the slice: what `walkdown hunks` prints, or the source's path. */
  readonly id: string
  /** The ranges the slice keeps, in the order written; null for the whole hunk or file. */
  readonly ranges: readonly LineRange[] | null
  /** Whether it names a file at `head` rather than a hunk of the diff. */
  readonly source: boolean
}

/** `a-b`, or `a` for one line. */
export function parseRange(text: string): LineRange | null {
  const m = LINE_RANGE.exec(text)?.groups
  if (m === undefined || m['from'] === undefined) return null
  const from = Number(m['from'])
  return { from, to: m['to'] === undefined ? from : Number(m['to']) }
}

const rangesOf = (text: string | undefined): LineRange[] | null =>
  text === undefined ? null : text.split(',').flatMap((r) => parseRange(r) ?? [])

/** A hunk id or a source reference taken apart. The schema has already checked the shape. */
export function parseHunkRef(raw: string): HunkRef {
  const g = HUNK_REF.exec(raw)?.groups
  if (g !== undefined && g['file'] !== undefined && g['index'] !== undefined) {
    return {
      raw,
      file: g['file'],
      index: Number(g['index']),
      id: `${g['file']}#${g['index']}`,
      ranges: rangesOf(g['ranges']),
      source: false,
    }
  }
  const s = SOURCE_REF.exec(raw)?.groups
  if (s === undefined || s['file'] === undefined) throw new Error(`not a hunk id: ${raw}`)
  return {
    raw,
    file: s['file'],
    index: 0,
    id: s['file'],
    ranges: rangesOf(s['ranges']),
    source: true,
  }
}

/** Every file a source reference in the record names, once each, in the order first named. */
export function sourceFiles(root: Walkdown): string[] {
  const files = everyClaim(root).flatMap(({ claim }) =>
    hunkRefsOf(claim).flatMap(({ raw }) => {
      const ref = parseHunkRef(raw)
      return ref.source ? [ref.file] : []
    }),
  )
  // A snapshot's guide reads every file it lists whole: one with no lines chosen is drawn
  // whole, and one with some still says how many lines the file has.
  if (root.base === undefined) files.push(...guideFiles(root).map((g) => g.file.path))
  return [...new Set(files)]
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
 * atlas entry's excerpt, each flow step's lines and key lines, each walkthrough step's
 * key lines, and the lines a guide chooses from each of its files. `check`, coverage and `build` go through all of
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
    if (block.type === 'atlas') {
      block.entries.forEach((entry, e) => {
        if (entry.excerpt !== undefined)
          out.push({ fields: ['body', b, 'entries', e, 'excerpt'], raw: entry.excerpt })
      })
    }
    if (block.type === 'guide') {
      block.concepts.forEach((concept, c) =>
        concept.files.forEach((file, f) =>
          (file.lines ?? []).forEach((raw, i) =>
            out.push({ fields: ['body', b, 'concepts', c, 'files', f, 'lines', i], raw }),
          ),
        ),
      )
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

/** An excerpt's rows: its one text, or its before and after as one diff. */
export const excerptRows = (e: Excerpt): TextRow[] =>
  e.text !== undefined ? plainRows(e.text) : diffRows(e.before ?? '', e.after ?? '')

/** One figure's annotations, wherever in the body they are written. */
export interface AnnotationSet {
  /** The path to the `annotations` list, from the claim. */
  readonly fields: readonly Segment[]
  readonly annotations: readonly { readonly lines: number | string; readonly claim: string }[]
  /** The rows the annotated text draws; null for a snippet, whose lines are its hunk's. */
  readonly lines: number | null
}

/**
 * Every set of annotations a claim's body holds, in the order written: a snippet's, an
 * excerpt's, each case block's and a sketch's. Each ties lines to the claim's own supporting
 * claims, which are drawn beside the lines rather than as rows.
 */
export function annotationSets(claim: Claim): AnnotationSet[] {
  const out: AnnotationSet[] = []
  for (const [b, block] of (claim.body ?? []).entries()) {
    if (typeof block === 'string') continue
    if (block.type === 'snippet' && block.annotations !== undefined) {
      out.push({ fields: ['body', b, 'annotations'], annotations: block.annotations, lines: null })
    }
    if (block.type === 'excerpt' && block.annotations !== undefined) {
      const lines = excerptRows(block).length
      out.push({ fields: ['body', b, 'annotations'], annotations: block.annotations, lines })
    }
    if (block.type === 'sketch') {
      const lines = linesOf(block.text).length
      out.push({ fields: ['body', b, 'annotations'], annotations: block.annotations, lines })
    }
    if (block.type === 'cases') {
      const sets = block.cases.flatMap((one, c) =>
        one.blocks.flatMap((text, k): AnnotationSet[] =>
          text.annotations === undefined
            ? []
            : [
                {
                  fields: ['body', b, 'cases', c, 'blocks', k, 'annotations'],
                  annotations: text.annotations,
                  lines: linesOf(text.text).length,
                },
              ],
        ),
      )
      out.push(...sets)
    }
  }
  return out
}
