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

/** The hunk a reference names, and the lines its slice keeps. */
export interface Extract {
  readonly hunk: Hunk
  readonly from: number
  readonly to: number
  readonly lines: readonly string[]
}

export type Resolution = { ok: true; extract: Extract } | { ok: false; reason: string }

export function resolveRef(
  byId: ReadonlyMap<string, Hunk>,
  id: string,
  slice: { readonly from: number; readonly to: number } | null,
): Resolution {
  const hunk = byId.get(id)
  if (hunk === undefined) return { ok: false, reason: `no hunk ${id} in this commit` }
  const from = slice?.from ?? 1
  const to = slice?.to ?? hunk.lines.length
  if (from < 1 || to > hunk.lines.length || from > to) {
    return {
      ok: false,
      reason: `${id} has ${hunk.lines.length} lines; the slice ${from}-${to} is outside them`,
    }
  }
  return { ok: true, extract: { hunk, from, to, lines: hunk.lines.slice(from - 1, to) } }
}

export const indexHunks = (hunks: readonly Hunk[]): Map<string, Hunk> =>
  new Map(hunks.map((h) => [h.id, h]))
