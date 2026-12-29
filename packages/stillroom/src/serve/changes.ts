import fs from 'node:fs'
import path from 'node:path'
import { structuredPatch } from 'diff'
import { isText } from '../exhibit/files.ts'
import { hashFile } from '../experiment/hash.ts'
import type {
  Changes,
  DiffLine,
  ExperimentView,
  FileChange,
  FileDiff,
  Since,
  TakeView,
} from '../experiment/model.ts'

/*
 * What changed in a take's own files since another take: its code and its inputs, never its
 * notes, exhibits or runs. A chip's counts and the diff it opens come from the one function,
 * `diffOf`, so they cannot disagree. Every file is diffed as lines of text, a CSV or JSONL
 * table included, and a file that is not text is only the same or changed.
 *
 * In-process rather than through `git diff --no-index`: takes sit under an ignored folder, and
 * the chips want one diff per file per other take, which would be a process each.
 */

/** Lines of context either side of a change, as `git diff` shows them. */
const CONTEXT = 3

interface Side {
  /** The file, or `null` when the take does not have it. */
  readonly full: string | null
  /** The take has it, and the record this copy came from went without it. */
  readonly leftOut: boolean
}

function textOf(side: Side): string | null {
  if (side.full === null || !isText(side.full)) return null
  return fs.readFileSync(side.full, 'utf8')
}

/** One file's change from `old` to `now`, and its hunks when they are asked for. */
function diffOf(old: Side, now: Side, hunks: boolean): FileChange & { hunks: DiffLine[][] } {
  if (old.leftOut || now.leftOut) return { status: 'left out', added: 0, removed: 0, hunks: [] }
  if (old.full === null && now.full === null) {
    return { status: 'same', added: 0, removed: 0, hunks: [] }
  }
  if (old.full !== null && now.full !== null && hashFile(old.full) === hashFile(now.full)) {
    return { status: 'same', added: 0, removed: 0, hunks: [] }
  }
  const status = old.full === null ? 'added' : now.full === null ? 'removed' : 'changed'
  const before = textOf(old)
  const after = textOf(now)
  // A file that is not text on either side is only said to differ.
  const binary = (old.full !== null && before === null) || (now.full !== null && after === null)
  if (binary) return { status, added: 0, removed: 0, hunks: [] }
  const patch = structuredPatch('a', 'b', before ?? '', after ?? '', undefined, undefined, {
    context: CONTEXT,
  })
  let added = 0
  let removed = 0
  const out: DiffLine[][] = []
  for (const h of patch.hunks) {
    let o = h.oldStart
    let n = h.newStart
    const lines: DiffLine[] = []
    for (const line of h.lines) {
      const text = line.slice(1)
      if (line.startsWith('+')) {
        added++
        lines.push({ kind: 'add', text, old: null, new: n++ })
      } else if (line.startsWith('-')) {
        removed++
        lines.push({ kind: 'del', text, old: o++, new: null })
      } else if (line.startsWith(' ')) {
        lines.push({ kind: 'same', text, old: o++, new: n++ })
      }
      // A `\ No newline at end of file` marker is the diff's, not a line of either file.
    }
    if (hunks) out.push(lines)
  }
  return { status, added, removed, hunks: out }
}

const takeDir = (dir: string, take: TakeView): string => path.join(dir, take.stage, take.id)

function sideOf(dir: string, take: TakeView, file: string): Side {
  const has = take.files.find((f) => f.path === file)
  if (has === undefined || has.leftOut) return { full: null, leftOut: has !== undefined }
  return { full: path.join(takeDir(dir, take), file), leftOut: false }
}

function sinceOf(dir: string, take: TakeView, other: TakeView): Since {
  const paths = [...new Set([...other.files, ...take.files].map((f) => f.path))]
  const files: Record<string, FileChange> = {}
  let added = 0
  let removed = 0
  for (const file of paths) {
    const {
      status,
      added: a,
      removed: r,
    } = diffOf(sideOf(dir, other, file), sideOf(dir, take, file), false)
    files[file] = { status, added: a, removed: r }
    added += a
    removed += r
  }
  const same = Object.values(files).every((f) => f.status === 'same')
  return { take: other.path, added, removed, same, files }
}

/**
 * What changed since each other take of the stage, oldest first, and since the take's baseline
 * when that is in another stage, so its files' dots have something to be marked against.
 */
export function changesOf(dir: string, x: ExperimentView, take: TakeView): Changes {
  const all = x.stages.flatMap((p) => p.takes)
  const others = all.filter((t) => t.stage === take.stage && t.path !== take.path)
  const baseline = all.find((t) => t.path === take.baseline)
  if (baseline !== undefined && baseline.stage !== take.stage) others.push(baseline)
  return { baseline: take.baseline, since: others.map((o) => sinceOf(dir, take, o)) }
}

/** One file's diff from another take to this one. */
export function fileDiffOf(dir: string, take: TakeView, other: TakeView, file: string): FileDiff {
  const { hunks, ...change } = diffOf(sideOf(dir, other, file), sideOf(dir, take, file), true)
  return { path: file, since: other.path, ...change, hunks }
}
