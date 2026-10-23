import { diffHunks, resolveCommit } from '@tiniestfox/kit/diff'
import type { Hunk } from '@tiniestfox/kit/hunk'
import {
  countsOf,
  hunkLines,
  select,
  startsOf,
  wholeDiff,
  type Code,
  type FileCode,
} from '../record/code.ts'
import { formatRange, type Range } from '../record/format.ts'
import type { MarginRecord, Place, RecordGroup, Remark, StaleReason } from '../record/model.ts'
import { readCode } from './code.ts'

/*
 * Whether a record written at one head still describes the pull request at another. It
 * does while every range it names holds the same text — removed lines included — and no
 * hunk appears that the record's head did not have. A rebase moves line numbers without
 * changing a range's text, so each range is carried through the diff between the two heads
 * (or, for a removed line, between the two merge bases) before its text is compared; raw
 * numbers are never compared. A fresh record comes back with its ranges at the new head.
 */

/** A head and the merge base its diff runs from. */
export interface Anchor {
  readonly head: string
  readonly base: string
}

export type Staleness =
  | { readonly fresh: true; readonly record: MarginRecord }
  | { readonly fresh: false; readonly reasons: readonly StaleReason[] }

export function staleness(
  repo: string,
  record: MarginRecord,
  then: Anchor,
  now: Anchor,
): Staleness {
  if (then.head === now.head && then.base === now.base) return { fresh: true, record }
  const missing = missingOf(repo, then)
  if (missing.length > 0) return { fresh: false, reasons: missing }
  const paths = [...new Set(record.groups.flatMap(pathsOf))]
  const before = readCode(repo, then.base, then.head, { paths })
  const after = readCode(repo, now.base, now.head, { paths })
  const moves: Moves = {
    new: byFile(diffHunks(repo, then.head, now.head)),
    old: then.base === now.base ? new Map() : byFile(diffHunks(repo, then.base, now.base)),
  }
  const reasons: StaleReason[] = []
  const carry = new Carry(before, after, moves, reasons)
  const groups = record.groups.map((g) => carry.group(g))
  reasons.push(...newHunks(before, after, moves.new))
  return reasons.length > 0
    ? { fresh: false, reasons }
    : { fresh: true, record: { ...record, groups } }
}

/**
 * The record's own commits that are not here. `push` makes them reachable from the record's
 * ref, so this is a record pushed by an older margin whose head the author has since
 * rewritten: nothing can carry its ranges, and only a new record answers it.
 */
function missingOf(repo: string, then: Anchor): StaleReason[] {
  const trailers: [string, string][] = [
    ['Head', then.head],
    ['Base', then.base],
  ]
  return trailers.flatMap(([key, sha]) => {
    try {
      resolveCommit(repo, sha)
      return []
    } catch {
      return [
        {
          kind: 'missing' as const,
          where: `${key}: ${sha.slice(0, 10)}`,
          message: `the commit the record was written at is gone from the repository; the author regenerates the record and runs margin push`,
        },
      ]
    }
  })
}

const pathsOf = (g: RecordGroup): string[] => [
  ...g.pieces.map((p) => p.path),
  ...g.notes.map((n) => n.path),
  ...g.concerns.map((c) => c.path),
]

/** Each side's diff between the two anchors, by file: the heads' for new lines, the bases' for old. */
interface Moves {
  readonly new: ReadonlyMap<string, readonly Hunk[]>
  readonly old: ReadonlyMap<string, readonly Hunk[]>
}

function byFile(hunks: readonly Hunk[]): Map<string, Hunk[]> {
  const out = new Map<string, Hunk[]>()
  for (const h of hunks) out.set(h.file, [...(out.get(h.file) ?? []), h])
  return out
}

/**
 * Where line `line` of one side of `hunks` is on the other: `from` `old` carries a line
 * forward, `new` carries it back. Null when the diff removes or adds it.
 */
export function moveLine(
  hunks: readonly Hunk[] | undefined,
  line: number,
  from: 'old' | 'new',
): number | null {
  const to = from === 'old' ? 'new' : 'old'
  let shift = 0
  for (const h of hunks ?? []) {
    const start = startsOf(h)
    if (line < start[from]) return line + shift
    const hit = hunkLines(h).find((l) => l[from] === line)
    if (hit !== undefined) return hit[to]
    const counts = countsOf(h)
    shift = start[to] + counts[to] - (start[from] + counts[from])
  }
  return line + shift
}

/** A range carried forward, or null when any line of it was changed or something was set inside it. */
function moveRange(hunks: readonly Hunk[] | undefined, r: Range): Range | null {
  const from = moveLine(hunks, r.from, 'old')
  const to = moveLine(hunks, r.to, 'old')
  if (from === null || to === null || to - from !== r.to - r.from) return null
  for (let n = r.from + 1; n < r.to; n++) if (moveLine(hunks, n, 'old') === null) return null
  return { side: r.side, from, to }
}

/** The text a set of rows holds, sign by sign, to compare across heads. */
const textOf = (file: FileCode, picked: readonly number[]): string =>
  picked.map((i) => `${file.rows[i]?.sign ?? ''}${file.rows[i]?.text ?? ''}`).join('\n')

const where = (at: Place): string => `${at.file}:${at.line}`

/** Carries each range of a record from one head to the other, saying why when one cannot be. */
class Carry {
  private readonly before: Code
  private readonly after: Code
  private readonly moves: Moves
  private readonly reasons: StaleReason[]

  constructor(before: Code, after: Code, moves: Moves, reasons: StaleReason[]) {
    this.before = before
    this.after = after
    this.moves = moves
    this.reasons = reasons
  }

  group(g: RecordGroup): RecordGroup {
    const pieces = g.pieces.map((p) => {
      if (p.ranges === null) {
        this.whole(p.path, p.at)
        return p
      }
      return {
        ...p,
        ranges: p.ranges.map((r) => ({ ...r, range: this.range(p.path, r.range, r.at) })),
      }
    })
    const remark = (m: Remark): Remark => ({ ...m, range: this.range(m.path, m.range, m.at) })
    return { ...g, pieces, notes: g.notes.map(remark), concerns: g.concerns.map(remark) }
  }

  private stale(at: Place, message: string): void {
    this.reasons.push({ kind: 'range', where: where(at), message })
  }

  /** The range at the new head; on a reason, the range as it was, since nothing will draw it. */
  private range(path: string, r: Range, at: Place): Range {
    const named = `${path} ${formatRange(r)}`
    const moved = moveRange((r.side === 'new' ? this.moves.new : this.moves.old).get(path), r)
    const was = this.before.files.get(path)
    const is = this.after.files.get(path)
    if (moved === null || was === undefined || is === undefined) {
      this.stale(at, `${named} changed since the record was written`)
      return r
    }
    const a = select(was, r)
    const b = select(is, moved)
    if (typeof a === 'string' || typeof b === 'string' || textOf(was, a) !== textOf(is, b)) {
      this.stale(at, `${named} no longer reads as it did when the record was written`)
      return r
    }
    return moved
  }

  /** A piece of a whole file holds while the file's diff reads the same. */
  private whole(path: string, at: Place): void {
    const was = this.before.files.get(path)
    const is = this.after.files.get(path)
    const a = was === undefined ? null : wholeDiff(was)
    const b = is === undefined ? null : wholeDiff(is)
    const same =
      was !== undefined &&
      is !== undefined &&
      Array.isArray(a) &&
      Array.isArray(b) &&
      textOf(was, a) === textOf(is, b)
    if (!same) this.stale(at, `the diff of ${path} changed since the record was written`)
  }
}

/** Each run of the new head's hunks that overlaps none of the record head's. */
function newHunks(
  before: Code,
  after: Code,
  moves: ReadonlyMap<string, readonly Hunk[]>,
): StaleReason[] {
  const reasons: StaleReason[] = []
  for (const path of after.changed) {
    const file = after.files.get(path)
    if (file === undefined) continue
    const had = touched(before.files.get(path))
    for (const run of runsOf(file)) {
      const back = run.positions.flatMap((n) => moveLine(moves.get(path), n, 'new') ?? [])
      if (back.some((n) => had.has(n))) continue
      reasons.push({
        kind: 'hunk',
        where: `${path}:${run.first}`,
        message: `a change at ${path}:${run.first} is not in the record's diff`,
      })
    }
  }
  return reasons
}

/** The head lines a file's hunks hold or sit between. */
function touched(file: FileCode | undefined): Set<number> {
  const out = new Set<number>()
  for (const r of file?.rows ?? []) {
    if (!r.inDiff) continue
    if (r.new !== null) out.add(r.new)
    else {
      out.add(r.after)
      out.add(r.after + 1)
    }
  }
  return out
}

/** Each run of adjacent diff rows: the head lines it holds or sits between, and its first. */
function runsOf(file: FileCode): { positions: number[]; first: number }[] {
  const runs: { positions: number[]; first: number }[] = []
  let open: { positions: number[]; first: number } | null = null
  for (const r of file.rows) {
    if (!r.inDiff) {
      open = null
      continue
    }
    if (open === null) {
      open = { positions: [], first: r.new ?? r.after + 1 }
      runs.push(open)
    }
    if (r.new !== null) open.positions.push(r.new)
    else open.positions.push(r.after, r.after + 1)
  }
  return runs
}
