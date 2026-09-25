import type { Hunk } from '../git/resolve.ts'
import { indexHunks, resolveRef } from '../git/resolve.ts'
import { flowGraph } from '../record/flow.ts'
import type { Claim, Figure, Note, NoteKind, Walkdown } from '../record/schema.ts'
import { NOTE_KINDS } from '../record/vocabulary.ts'
import { flowOf, parseHunkRef } from '../record/walk.ts'

/*
 * The view model: record → pages → rows. `read` prints it and the renderer draws it, so
 * what the crit reads is what a person clicks through. Nothing here knows what anything
 * looks like; it knows what opens from where, and in what order.
 *
 * One rule at every depth. A **claim page** — the top page, or a drawer — draws its
 * claim's heading, its body blocks in order, then the supporting claims that are not steps
 * of its flow as **rows**. A flow block draws its steps as rows inside the flow, where the
 * block sits. Every row opens a drawer for its claim, which is a claim page one level
 * down. Nothing is drawn open in place: a claim with no supporting claims is still a row.
 *
 * A row and a drawer are addressed by the claim's `id`, which the author wrote, is unique
 * and survives reordering. A drawer is `drawer:<id>`.
 *
 * Reading order is a flow's steps by rank, then the rows outside it in the order written.
 * "Step n of N", prev and next in a drawer, and `read` all follow it. The flow's order,
 * ranks and loops are worked out here so `read` prints what the page shows; where a
 * station sits on the map is the page's.
 */

export type PageKind = 'top' | 'drawer'

export interface Link {
  readonly page: string
  readonly title: string
}

/** How many notes of one kind are anchored on a claim. Only kinds present are listed. */
export interface NoteCount {
  readonly kind: NoteKind
  readonly count: number
}

/** One line of a hunk, numbered in the column it belongs to: `-` has no new line, `+` no old. */
export interface HunkLine {
  readonly kind: 'context' | 'added' | 'removed'
  readonly old: number | null
  readonly new: number | null
  /** Without its ` `, `+` or `-` prefix. */
  readonly text: string
}

/**
 * A hunk a record names, as far as it could be read: not at all without the commit's
 * hunks, a reason when the reference does not resolve, its lines when it does.
 */
export type FoldedHunk =
  | { readonly state: 'unread'; readonly ref: string }
  | { readonly state: 'missing'; readonly ref: string; readonly reason: string }
  | {
      readonly state: 'read'
      readonly ref: string
      readonly header: string
      readonly lines: readonly HunkLine[]
    }

/** A claim's code, gathered by file. */
export interface FileChange {
  readonly path: string
  /** Over the lines shown, so a slice counts only what it keeps. Undefined without hunks. */
  readonly counts: { readonly added: number; readonly removed: number } | undefined
  readonly hunks: readonly FoldedHunk[]
}

/** A claim drawn closed: what it says, what it carries, and the page it opens. */
export interface Row {
  /** The claim's id, which is also its address. */
  readonly id: string
  readonly title: string
  readonly line: string | null
  /** In `NOTE_KINDS` order, so a row's evidence always reads the same way round. */
  readonly notes: readonly NoteCount[]
  /** Distinct files the claim's code touches. */
  readonly files: number
  readonly opens: string
}

/** A hop out of a step, as the step lists it. */
export interface StepHop {
  readonly to: string
  /** The target's place in reading order. */
  readonly n: number
  readonly label: string | null
  readonly back: boolean
}

/** A step of a flow: its row, where it falls in reading order, and where it goes next. */
export interface Step {
  readonly row: Row
  /** 1-based, in reading order: "Step n of N". */
  readonly n: number
  readonly rank: number
  /** The label on the one forward hop into this step, if it has exactly one. */
  readonly branch: string | null
  readonly next: readonly StepHop[]
}

export interface FlowHop {
  readonly from: string
  readonly to: string
  readonly label: string | null
  readonly back: boolean
}

export interface FlowView {
  /** In reading order. */
  readonly steps: readonly Step[]
  readonly hops: readonly FlowHop[]
  /** No fork, no join and no loop: drawn as Rail. Anything else is drawn as Split. */
  readonly straight: boolean
}

/**
 * A body block as a page draws it. Markdown and the figures other than a flow are the
 * record's own, passed through; a flow is resolved into its steps.
 */
export type BodyBlock =
  | { readonly kind: 'markdown'; readonly text: string }
  | { readonly kind: 'figure'; readonly figure: Exclude<Figure, { type: 'flow' }> }
  | { readonly kind: 'flow'; readonly flow: FlowView }

export interface Page {
  readonly id: string
  /** The claim's id. */
  readonly address: string
  readonly kind: PageKind
  /** 0 on the top page and one more for each drawer opened over it. Unbounded. */
  readonly level: number
  /** The page this one opens from, for the stack beneath a drawer. */
  readonly parent: Link | null
  /** The row that opens this page, as drawn where it opens from. Null on the top page. */
  readonly row: Row | null
  readonly title: string
  readonly line: string | null
  readonly body: readonly BodyBlock[]
  /** The supporting claims that are not steps of the flow, in the order written. */
  readonly rows: readonly Row[]
  /** Whether the body has a flow, so `rows` are the ones outside it. */
  readonly flowed: boolean
  readonly notes: readonly Note[]
  readonly files: readonly FileChange[]
  /** The neighbours in the parent page's reading order. */
  readonly prev: Link | null
  readonly next: Link | null
}

export interface View {
  readonly title: string
  readonly commit: string
  readonly questions: readonly string[]
  /** The top page first, then each page's drawers in its reading order, depth first. */
  readonly pages: readonly Page[]
}

export const TOP = 'top'
export const drawerId = (claim: string): string => `drawer:${claim}`

/** What every page needs to reach: the notes, the hunks, and the output. */
interface Build {
  readonly notes: readonly Note[]
  /** `null` when no commit's hunks were given: files list their refs, unread. */
  readonly hunks: ReadonlyMap<string, Hunk> | null
  readonly pages: Page[]
}

/** The view of a checked record, with its hunk refs resolved against `hunks` when given. */
export function buildView(record: Walkdown, hunks: readonly Hunk[] | null): View {
  const build: Build = {
    notes: record.notes ?? [],
    hunks: hunks === null ? null : indexHunks(hunks),
    pages: [],
  }
  buildPage(build, record, {
    id: TOP,
    kind: 'top',
    level: 0,
    parent: null,
    row: null,
    prev: null,
    next: null,
  })
  return {
    title: record.title,
    commit: record.commit,
    questions: record.questions ?? [],
    pages: build.pages,
  }
}

const anchored = (b: Build, id: string): Note[] => b.notes.filter((n) => n.on.includes(id))

/**
 * A hunk's lines from `from` on, numbered. The first line's numbers are the hunk's
 * starts advanced over the lines the slice skips, per column: a `-` line moves only the
 * old count and a `+` line only the new, so a slice's numbers are not `start + from - 1`.
 */
function numbered(hunk: Hunk, from: number, lines: readonly string[]): HunkLine[] {
  let old = hunk.oldStart
  let now = hunk.newStart
  for (const skipped of hunk.lines.slice(0, from - 1)) {
    if (!skipped.startsWith('+')) old += 1
    if (!skipped.startsWith('-')) now += 1
  }
  return lines.map((raw): HunkLine => {
    const text = raw.slice(1)
    if (raw.startsWith('+')) return { kind: 'added', old: null, new: now++, text }
    if (raw.startsWith('-')) return { kind: 'removed', old: old++, new: null, text }
    return { kind: 'context', old: old++, new: now++, text }
  })
}

function fold(b: Build, raw: string): FoldedHunk {
  if (b.hunks === null) return { state: 'unread', ref: raw }
  const ref = parseHunkRef(raw)
  const found = resolveRef(b.hunks, ref.id, ref.slice)
  if (!found.ok) return { state: 'missing', ref: raw, reason: found.reason }
  const { hunk, from, lines } = found.extract
  return { state: 'read', ref: raw, header: hunk.header, lines: numbered(hunk, from, lines) }
}

/** A claim's code, by file in the order first named. */
function filesOf(b: Build, claim: Claim): FileChange[] {
  const byPath = new Map<string, FoldedHunk[]>()
  for (const raw of claim.code ?? []) {
    const path = parseHunkRef(raw).file
    byPath.set(path, [...(byPath.get(path) ?? []), fold(b, raw)])
  }
  return [...byPath].map(([path, hunks]) => {
    const shown = hunks.flatMap((h) => (h.state === 'read' ? h.lines : []))
    return {
      path,
      counts:
        b.hunks === null
          ? undefined
          : {
              added: shown.filter((l) => l.kind === 'added').length,
              removed: shown.filter((l) => l.kind === 'removed').length,
            },
      hunks,
    }
  })
}

function rowOf(b: Build, claim: Claim): Row {
  const on = anchored(b, claim.id)
  return {
    id: claim.id,
    title: claim.title,
    line: claim.line ?? null,
    notes: NOTE_KINDS.map((kind) => ({
      kind,
      count: on.filter((n) => n.kind === kind).length,
    })).filter((c) => c.count > 0),
    files: new Set((claim.code ?? []).map((r) => parseHunkRef(r).file)).size,
    opens: drawerId(claim.id),
  }
}

/**
 * A claim's flow resolved against its supporting claims, or null without one. A step
 * that names no supporting claim is dropped: `check` refuses it, and the view is also
 * built from records nothing checked.
 */
function flowView(b: Build, claim: Claim): FlowView | null {
  const found = flowOf(claim)
  if (found === null) return null
  const byId = new Map((claim.claims ?? []).map((c) => [c.id, c]))
  const known = [...new Set(found.flow.steps.filter((id) => byId.has(id)))]
  const graph = flowGraph({ ...found.flow, steps: known })
  const n = new Map(graph.order.map((id, i) => [id, i + 1]))
  const steps = graph.order.flatMap((id): Step[] => {
    const c = byId.get(id)
    if (c === undefined) return []
    const into = graph.hops.filter((h) => h.to === id && !h.back)
    return [
      {
        row: rowOf(b, c),
        n: n.get(id) ?? 0,
        rank: graph.rank.get(id) ?? 0,
        branch: into.length === 1 ? (into[0]?.label ?? null) : null,
        next: graph.hops
          .filter((h) => h.from === id)
          .map((h) => ({ to: h.to, n: n.get(h.to) ?? 0, label: h.label, back: h.back })),
      },
    ]
  })
  return { steps, hops: graph.hops, straight: graph.straight }
}

/** Where a page sits: its id, what it is, how deep, and what it opens from. */
interface At {
  readonly id: string
  readonly kind: PageKind
  readonly level: number
  readonly parent: Link | null
  readonly row: Row | null
  readonly prev: Link | null
  readonly next: Link | null
}

function buildPage(b: Build, claim: Claim, at: At): void {
  const top = at.kind === 'top'
  const flow = flowView(b, claim)
  const inFlow = new Set(flow?.steps.map((s) => s.row.id))
  const outside = (claim.claims ?? []).filter((c) => !inFlow.has(c.id))
  const rows = outside.map((c) => rowOf(b, c))
  const body = (claim.body ?? []).map((block): BodyBlock => {
    if (typeof block === 'string') return { kind: 'markdown', text: block }
    if (block.type !== 'flow') return { kind: 'figure', figure: block }
    // A second flow is refused by `check`; unchecked, every flow block draws the first.
    return { kind: 'flow', flow: flow ?? { steps: [], hops: [], straight: true } }
  })

  b.pages.push({
    ...at,
    address: claim.id,
    title: claim.title,
    line: claim.line ?? null,
    body,
    rows,
    flowed: flow !== null,
    notes: [...anchored(b, claim.id), ...(top ? b.notes.filter((n) => n.on.length === 0) : [])],
    files: filesOf(b, claim),
  })

  const byId = new Map((claim.claims ?? []).map((c) => [c.id, c]))
  const reading = [...(flow?.steps.flatMap((s) => byId.get(s.row.id) ?? []) ?? []), ...outside]
  const here: Link = { page: at.id, title: claim.title }
  const link = (c: Claim | undefined): Link | null =>
    c === undefined ? null : { page: drawerId(c.id), title: c.title }
  const rowFor = new Map([...(flow?.steps.map((s) => s.row) ?? []), ...rows].map((r) => [r.id, r]))
  reading.forEach((child, i) =>
    buildPage(b, child, {
      id: drawerId(child.id),
      kind: 'drawer',
      level: at.level + 1,
      parent: here,
      row: rowFor.get(child.id) ?? rowOf(b, child),
      prev: link(reading[i - 1]),
      next: link(reading[i + 1]),
    }),
  )
}
