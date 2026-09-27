/*
 * A commit's hunks, and what a reference to one resolves to. Pure, apart from `hunks.ts`
 * and its `git diff` call, so the view model can resolve references wherever it is built.
 */

/** One hunk of the commit's diff against its first parent, with the id a record names. */
export interface Hunk {
  /** `path#n`: the file, then the hunk's 1-based number within that file's diff. */
  readonly id: string
  readonly file: string
  readonly index: number
  /** The `@@ -a,b +c,d @@ context` line, verbatim. */
  readonly header: string
  readonly oldStart: number
  readonly newStart: number
  /** The body lines with their ` `, `+` or `-` prefix. A slice `:a-b` counts these from 1. */
  readonly lines: readonly string[]
}

/** A run of lines a slice keeps: where it starts in the hunk, counted from 1, and its lines. */
export interface Run {
  readonly from: number
  readonly lines: readonly string[]
}

/** The hunk a reference names, and the runs of lines its slice keeps. */
export interface Extract {
  readonly hunk: Hunk
  /** One run for a whole hunk or a single range; a gap between two is lines left out. */
  readonly runs: readonly Run[]
}

export type Resolution = { ok: true; extract: Extract } | { ok: false; reason: string }

export function resolveRef(
  byId: ReadonlyMap<string, Hunk>,
  id: string,
  ranges: readonly { readonly from: number; readonly to: number }[] | null,
): Resolution {
  const hunk = byId.get(id)
  if (hunk === undefined) return { ok: false, reason: `no hunk ${id} in this commit` }
  const n = hunk.lines.length
  const kept = ranges ?? [{ from: 1, to: n }]
  const outside = kept.find((r) => r.from < 1 || r.to > n || r.from > r.to)
  if (outside !== undefined) {
    return {
      ok: false,
      reason: `${id} has ${n} lines; the slice ${outside.from}-${outside.to} is outside them`,
    }
  }
  return {
    ok: true,
    extract: {
      hunk,
      runs: kept.map((r) => ({ from: r.from, lines: hunk.lines.slice(r.from - 1, r.to) })),
    },
  }
}

export const indexHunks = (hunks: readonly Hunk[]): Map<string, Hunk> =>
  new Map(hunks.map((h) => [h.id, h]))
