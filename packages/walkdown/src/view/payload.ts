/*
 * A payload as its sheet draws it: each stage's data pretty-printed and diffed, line by
 * line, against the payload the stage received, and the fold the sheet's default Changes
 * view shows. Worked out here rather than in the page so `read` prints the same lines.
 */

/** One line of a payload's pretty-printed JSON, and whether the stage added or removed it. */
export interface JsonLine {
  readonly text: string
  readonly mark: 'same' | 'add' | 'del'
}

/**
 * What a stage's sheet shows of its data. `none`: no data on either side. `unchanged`: the
 * step changed nothing. `whole`: nothing to diff against, the input or a payload that
 * changed shape, so it is shown plain. `changed`: the lines, marked.
 */
export type PayloadDiff =
  | { readonly kind: 'none' }
  | { readonly kind: 'unchanged'; readonly lines: readonly JsonLine[] }
  | { readonly kind: 'whole'; readonly lines: readonly JsonLine[] }
  | {
      readonly kind: 'changed'
      readonly lines: readonly JsonLine[]
      readonly added: number
      readonly removed: number
    }

const pretty = (v: unknown): string[] => JSON.stringify(v, null, 2).split('\n')

const plain = (v: unknown): JsonLine[] => pretty(v).map((text) => ({ text, mark: 'same' }))

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * `after` diffed against `before`, either of which may be missing. Two objects with no key
 * in common are two shapes, params and then a record's changes, and every line would be
 * marked: those are shown whole instead.
 */
export function diffPayload(before: unknown, after: unknown): PayloadDiff {
  if (after === undefined)
    return before === undefined ? { kind: 'none' } : { kind: 'unchanged', lines: plain(before) }
  if (before === undefined) return { kind: 'whole', lines: plain(after) }
  if (JSON.stringify(before) === JSON.stringify(after))
    return { kind: 'unchanged', lines: plain(after) }
  if (isObject(before) && isObject(after) && !Object.keys(before).some((k) => k in after)) {
    return { kind: 'whole', lines: plain(after) }
  }
  const lines = diffLines(pretty(before), pretty(after))
  return {
    kind: 'changed',
    lines,
    added: lines.filter((l) => l.mark === 'add').length,
    removed: lines.filter((l) => l.mark === 'del').length,
  }
}

/** A line diff by longest common subsequence, removed lines before the added ones. */
function diffLines(b: readonly string[], a: readonly string[]): JsonLine[] {
  const w = a.length + 1
  // lcs[i * w + j]: the longest common subsequence of `b` from i on and `a` from j on.
  const lcs = new Uint32Array((b.length + 1) * w)
  for (let i = b.length - 1; i >= 0; i--) {
    for (let j = a.length - 1; j >= 0; j--) {
      lcs[i * w + j] =
        b[i] === a[j]
          ? (lcs[(i + 1) * w + j + 1] ?? 0) + 1
          : Math.max(lcs[(i + 1) * w + j] ?? 0, lcs[i * w + j + 1] ?? 0)
    }
  }
  const out: JsonLine[] = []
  let i = 0
  let j = 0
  while (i < b.length || j < a.length) {
    const bi = b[i]
    const aj = a[j]
    if (bi !== undefined && aj !== undefined && bi === aj) {
      out.push({ text: aj, mark: 'same' })
      i++
      j++
    } else if (
      bi !== undefined &&
      (aj === undefined || (lcs[(i + 1) * w + j] ?? 0) >= (lcs[i * w + j + 1] ?? 0))
    ) {
      out.push({ text: bi, mark: 'del' })
      i++
    } else if (aj !== undefined) {
      out.push({ text: aj, mark: 'add' })
      j++
    }
  }
  return out
}

/** A run of unchanged lines the Changes view folds away, by how many there are. */
export interface Folded {
  readonly skipped: number
}

/** What a fold says in place of the lines it hides: `⋯ 12 unchanged lines`. */
export const foldedText = (f: Folded): string =>
  `⋯ ${f.skipped} unchanged line${f.skipped === 1 ? '' : 's'}`

/** How many unchanged lines the Changes view keeps either side of a change. */
const CONTEXT = 2

/**
 * The lines the Changes view shows: each change with two lines either side, and every
 * longer run of unchanged lines folded into its count, `⋯ n unchanged lines`.
 */
export function foldLines(lines: readonly JsonLine[]): (JsonLine | Folded)[] {
  const near = lines.map((_, k) =>
    lines.slice(Math.max(0, k - CONTEXT), k + CONTEXT + 1).some((l) => l.mark !== 'same'),
  )
  const out: (JsonLine | Folded)[] = []
  let skipped = 0
  lines.forEach((l, k) => {
    if (near[k] !== true) {
      skipped++
      return
    }
    if (skipped > 0) out.push({ skipped })
    skipped = 0
    out.push(l)
  })
  if (skipped > 0) out.push({ skipped })
  return out
}
