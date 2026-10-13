/*
 * A diff's hunks, and what a reference to one resolves to. Pure, apart from `hunks.ts`
 * and its `git diff` call, so the view model can resolve references wherever it is built.
 */

/**
 * One hunk of the record's diff, with the id a record names; or a file a source reference
 * names, read whole at a commit as a hunk whose every line is context.
 */
export interface Hunk {
  /** `path#n`: the file, then the hunk's 1-based number within that file's diff; or the path. */
  readonly id: string
  readonly file: string
  readonly index: number
  /** The `@@ -a,b +c,d @@ context` line, verbatim. */
  readonly header: string
  readonly oldStart: number
  readonly newStart: number
  /** The body lines with their ` `, `+` or `-` prefix. A slice `:a-b` counts these from 1. */
  readonly lines: readonly string[]
  /** The full SHA a source file was read at. Absent on a hunk of the diff. */
  readonly at?: string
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
  if (hunk === undefined) {
    // A hunk id ends `#n`; anything else is a source reference's path.
    const reason = /#\d+$/.test(id)
      ? `no hunk ${id} in this diff`
      : `no text file ${id} at this commit`
    return { ok: false, reason }
  }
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

/** What a diff did to one file: whether it is new, changed or gone, and how many lines moved. */
export interface FileFact {
  readonly status: 'added' | 'modified' | 'deleted'
  readonly added: number
  readonly removed: number
}

/** Each file a diff changes, by path, in the diff's order. */
export type FileFacts = Readonly<Record<string, FileFact>>

/** A side of a hunk header that holds nothing: `0,0`. */
const empty = (start: string | undefined, count: string | undefined): boolean =>
  start === '0' && count === '0'

const SIDES = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/

/**
 * What the diff did to each file, from its hunks alone. A new file's one hunk starts from
 * nothing, `-0,0`, and a deleted file's ends in nothing, `+0,0`: the parser keeps a path per
 * hunk and not the `/dev/null` side, and the pinned diff call takes no flag to say it another
 * way. A file with no hunks, an empty or a binary one, is not here.
 */
export function fileFacts(hunks: readonly Hunk[]): FileFacts {
  const out: Record<string, FileFact> = {}
  for (const h of hunks) {
    if (h.at !== undefined) continue
    const sides = SIDES.exec(h.header)
    const status = empty(sides?.[1], sides?.[2])
      ? 'added'
      : empty(sides?.[3], sides?.[4])
        ? 'deleted'
        : 'modified'
    const was = out[h.file]
    out[h.file] = {
      status: was === undefined ? status : 'modified',
      added: (was?.added ?? 0) + h.lines.filter((l) => l.startsWith('+')).length,
      removed: (was?.removed ?? 0) + h.lines.filter((l) => l.startsWith('-')).length,
    }
  }
  return out
}
