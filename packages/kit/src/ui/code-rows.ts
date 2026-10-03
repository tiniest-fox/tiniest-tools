/*
 * What the code view draws, worked out without React so it can be tested in Node: which of a
 * file's lines show, which are a range the author chose, which fade as context, and which
 * fold away behind a `⋯ N lines` row. Line numbers are 1-based and inclusive throughout,
 * as a person reads them in a gutter.
 */

/** A run of lines someone chose, tinted. */
export interface CodeRange {
  readonly from: number
  readonly to: number
}

/**
 * One piece of the view, top to bottom. A `gap` is a closed run of lines; `key` is the first
 * line of the whole gap it belongs to, the same whether its context shows or not, so opening
 * it is remembered by one number.
 */
export type CodeSegment =
  | { readonly kind: 'range'; readonly index: number; readonly from: number; readonly to: number }
  | { readonly kind: 'lines'; readonly from: number; readonly to: number; readonly dim: boolean }
  | { readonly kind: 'gap'; readonly key: number; readonly from: number; readonly to: number }

/**
 * Ranges in order, clipped to the file and to each other. An overlap is given to the range
 * that starts first, rather than refused, because the view only draws: whoever filed the
 * ranges is told about the overlap where they are checked.
 */
function tidy(
  total: number,
  ranges: readonly CodeRange[],
): { from: number; to: number; index: number }[] {
  const sorted = ranges
    .map((r, index) => ({ from: Math.max(1, r.from), to: Math.min(total, r.to), index }))
    .toSorted((a, b) => a.from - b.from)
  const out: { from: number; to: number; index: number }[] = []
  for (const r of sorted) {
    const from = Math.max(r.from, (out.at(-1)?.to ?? 0) + 1)
    if (from <= r.to) out.push({ ...r, from })
  }
  return out
}

/**
 * The segments of a file of `total` lines. With no ranges it is the whole file, plain. With
 * ranges, only they show, tinted; every run between them, and before the first and after the
 * last, is a gap. A closed gap keeps `context` faded lines next to each range it touches;
 * an open one (its `key` in `open`, or `open` is `'all'`) shows all its lines faded.
 */
export function segmentsOf(
  total: number,
  ranges: readonly CodeRange[],
  context: number,
  open: ReadonlySet<number> | 'all',
): CodeSegment[] {
  const rs = tidy(total, ranges)
  if (rs.length === 0) return total > 0 ? [{ kind: 'lines', from: 1, to: total, dim: false }] : []
  const out: CodeSegment[] = []
  const gap = (from: number, to: number, lead: boolean, trail: boolean): void => {
    if (to < from) return
    if (open === 'all' || open.has(from)) {
      out.push({ kind: 'lines', from, to, dim: true })
      return
    }
    const len = to - from + 1
    const before = lead ? Math.min(context, len) : 0
    const after = trail ? Math.min(context, len - before) : 0
    if (before > 0) out.push({ kind: 'lines', from, to: from + before - 1, dim: true })
    if (len - before - after > 0)
      out.push({ kind: 'gap', key: from, from: from + before, to: to - after })
    if (after > 0) out.push({ kind: 'lines', from: to - after + 1, to, dim: true })
  }
  rs.forEach((r, i) => {
    const prev = rs[i - 1]
    // Context sits next to a range, so the gap above the first range has none above it.
    gap(prev === undefined ? 1 : prev.to + 1, r.from - 1, prev !== undefined, true)
    out.push({ kind: 'range', index: r.index, from: r.from, to: r.to })
  })
  gap((rs.at(-1)?.to ?? 0) + 1, total, true, false)
  return out
}

/**
 * Every block a line opens with a `{` or `[` at its end and a later line closes with a `}`
 * or `]` at its start, from the opening line to the closing one, where it spans more than
 * one line between. Enough for pretty-printed JSON and most code; a tool passes what it wants
 * folded, so a language this misreads is simply not given folds.
 */
export function bracketFolds(lines: readonly string[]): Map<number, number> {
  const out = new Map<number, number>()
  const stack: number[] = []
  lines.forEach((l, i) => {
    const t = l.trim()
    if (/[{[]$/.test(t)) stack.push(i + 1)
    else if (/^[}\]]/.test(t)) {
      const s = stack.pop()
      if (s !== undefined && i + 1 - s > 1) out.set(s, i + 1)
    }
  })
  return out
}

/** The lines a set of folded blocks hides: everything strictly inside each. */
export function foldedAway(
  folds: ReadonlyMap<number, number>,
  folded: ReadonlySet<number>,
): Set<number> {
  const hidden = new Set<number>()
  for (const [from, to] of folds)
    if (folded.has(from)) for (let n = from + 1; n < to; n += 1) hidden.add(n)
  return hidden
}
