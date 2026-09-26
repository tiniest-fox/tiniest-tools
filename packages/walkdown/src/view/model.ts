import type { Hunk } from '../git/resolve.ts'
import { indexHunks, resolveRef } from '../git/resolve.ts'
import type { FlowShape, SpanRun } from '../record/flow.ts'
import { flowGraph, stepKey } from '../record/flow.ts'
import type { Claim, ClaimKind, Figure, Walkdown } from '../record/schema.ts'
import { CLAIM_KINDS } from '../record/vocabulary.ts'
import { flowOf, isLeaf, leafText, parseHunkRef } from '../record/walk.ts'
import type { ShownText } from './whitespace.ts'
import { showPair, showText } from './whitespace.ts'

/*
 * The view model: record → pages → rows. `read` prints it and the renderer draws it, so
 * what the crit reads is what a person clicks through. Nothing here knows what anything
 * looks like; it knows what opens from where, and in what order.
 *
 * One rule at every depth. A **claim page** — the top page, or a drawer — draws its
 * claim's heading, its body blocks in order, then the supporting claims that are not steps
 * of its flow as **rows**. A flow block draws its steps as rows inside the flow, where the
 * block sits. A row opens a drawer for its claim, which is a claim page one level down —
 * unless the claim is a **leaf**: at most one markdown block, no figure, no code and no
 * supporting claims. A leaf's row shows its markdown in place, and a leaf has no page.
 * The rule follows the claim's shape, so a hunk added to a leaf makes it open a drawer.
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

/** A claim's kind, or `plain` for a claim with none: what a row's evidence counts by. */
export type EvidenceKind = ClaimKind | 'plain'

/** How many claims of one kind sit anywhere beneath a claim. Only kinds present are listed. */
export interface KindCount {
  readonly kind: EvidenceKind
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

/** A claim drawn closed: what it says, what it carries, and what a click on it does. */
export interface Row {
  /** The claim's id, which is also its address. */
  readonly id: string
  /** Null for a plain claim. */
  readonly kind: ClaimKind | null
  readonly title: string
  readonly line: string
  /** Every claim beneath this one, in `CLAIM_KINDS` order and plain last. */
  readonly claims: readonly KindCount[]
  /** Distinct files the claim's code touches. */
  readonly files: number
  /** The drawer this row opens. Null for a leaf, which shows its markdown in place. */
  readonly opens: string | null
  /** A leaf's markdown, shown under its row. Null when the row opens a drawer, or has none. */
  readonly shows: string | null
}

/** A hop out of a step, as the step lists it. */
export interface StepHop {
  /** The target's key: its claim's id, or a label step's words. */
  readonly to: string
  /** The target's number in reading order. Null for a label step, which has none. */
  readonly n: number | null
  readonly label: string | null
  readonly back: boolean
}

/** A label step: words, not a claim, with the page it opens if it names a claim. */
export interface StepLabel {
  readonly text: string
  readonly where: string | null
  /** The supporting claim a click opens. Null when the label opens nothing. */
  readonly claim: string | null
  /** That claim's drawer. */
  readonly opens: string | null
}

/**
 * A step of a flow: a claim's row or a label, where it falls in reading order, and where
 * it goes next.
 */
export interface Step {
  /** What hops name the step by: its claim's id, or its label's words. */
  readonly id: string
  /** Null for a label step. */
  readonly row: Row | null
  /** Null for a claim step. */
  readonly label: StepLabel | null
  /** 1-based among the claim steps, in reading order: "Step n of N". Null for a label. */
  readonly n: number | null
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
  /** In reading order. A fan's are its start, then its readers in the order written. */
  readonly steps: readonly Step[]
  readonly hops: readonly FlowHop[]
  /** Drawn as Rail, Split or Fan; `FlowShape` says which shape is which. */
  readonly shape: FlowShape
  /** How many steps are claims: the N of "Step n of N". */
  readonly numbered: number
  /** The boxes drawn around runs of steps, outermost first. */
  readonly spans: readonly SpanRun[]
}

/**
 * A body block as a page draws it. Markdown and the figures other than a flow are the
 * record's own, passed through; a flow is resolved into its steps. A figure with
 * `whitespace: shown` carries its texts as drawn, so the page and `read` mark the same
 * characters.
 */
export type BodyBlock =
  | { readonly kind: 'markdown'; readonly text: string }
  | {
      readonly kind: 'figure'
      readonly figure: Exclude<Figure, { type: 'flow' }>
      /** An excerpt's one text, or a before-after's before then after. Null when not shown. */
      readonly shown: readonly ShownText[] | null
    }
  | { readonly kind: 'flow'; readonly flow: FlowView }

export interface Page {
  readonly id: string
  /** The claim's id. */
  readonly address: string
  readonly kind: PageKind
  /** The claim's own kind, drawn over its title. Null for a plain claim. */
  readonly claimKind: ClaimKind | null
  /** 0 on the top page and one more for each drawer opened over it. Unbounded. */
  readonly level: number
  /** The page this one opens from, for the stack beneath a drawer. */
  readonly parent: Link | null
  /** The row that opens this page, as drawn where it opens from. Null on the top page. */
  readonly row: Row | null
  readonly title: string
  readonly line: string
  readonly body: readonly BodyBlock[]
  /** The supporting claims that are not steps of the flow, in the order written. */
  readonly rows: readonly Row[]
  /** Whether the body has a flow, so `rows` are the ones outside it. */
  readonly flowed: boolean
  readonly files: readonly FileChange[]
  /** The neighbours in the parent page's reading order, leaves skipped: they have no page. */
  readonly prev: Link | null
  readonly next: Link | null
}

export interface View {
  readonly title: string
  readonly commit: string
  readonly questions: readonly string[]
  /** The top page first, then each page's drawers in its reading order, depth first. */
  readonly pages: readonly Page[]
  /**
   * The page a reference to each claim opens (`record/refs.ts`): its own, or for a leaf,
   * which has none, the page its row is on. A claim not here is one no reference opens.
   */
  readonly refs: ReadonlyMap<string, string>
}

export const TOP = 'top'
export const drawerId = (claim: string): string => `drawer:${claim}`

/** What every page needs to reach: the hunks, and the output. */
interface Build {
  /** `null` when no commit's hunks were given: files list their refs, unread. */
  readonly hunks: ReadonlyMap<string, Hunk> | null
  readonly pages: Page[]
}

/** The view of a checked record, with its hunk refs resolved against `hunks` when given. */
export function buildView(record: Walkdown, hunks: readonly Hunk[] | null): View {
  const build: Build = {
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
    refs: refTargets(record),
  }
}

/** Each claim's id, and the page a reference to it opens. */
function refTargets(record: Walkdown): Map<string, string> {
  const out = new Map([[record.id, TOP]])
  const visit = (claim: Claim, page: string): void => {
    for (const child of claim.claims ?? []) {
      const own = isLeaf(child) ? page : drawerId(child.id)
      out.set(child.id, own)
      visit(child, own)
    }
  }
  visit(record, TOP)
  return out
}

/** Every claim beneath this one, counted by kind. */
function kindCounts(claim: Claim): KindCount[] {
  const below: EvidenceKind[] = []
  const visit = (c: Claim): void => {
    for (const child of c.claims ?? []) {
      below.push(child.kind ?? 'plain')
      visit(child)
    }
  }
  visit(claim)
  return [...CLAIM_KINDS, 'plain' as const]
    .map((kind) => ({ kind, count: below.filter((k) => k === kind).length }))
    .filter((c) => c.count > 0)
}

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

function rowOf(claim: Claim): Row {
  const shows = leafText(claim)
  return {
    id: claim.id,
    kind: claim.kind ?? null,
    title: claim.title,
    line: claim.line,
    claims: kindCounts(claim),
    files: new Set((claim.code ?? []).map((r) => parseHunkRef(r).file)).size,
    opens: shows === undefined ? drawerId(claim.id) : null,
    shows: shows ?? null,
  }
}

/**
 * A claim's flow resolved against its supporting claims, or null without one. A step
 * that names no supporting claim is dropped, and so is a label's claim that is not one:
 * `check` refuses both, and the view is also built from records nothing checked.
 */
function flowView(claim: Claim): FlowView | null {
  const found = flowOf(claim)
  if (found === null) return null
  const byId = new Map((claim.claims ?? []).map((c) => [c.id, c]))
  const seen = new Set<string>()
  const known = found.flow.steps.filter((step) => {
    const key = stepKey(step)
    const keep = (typeof step !== 'string' || byId.has(step)) && !seen.has(key)
    seen.add(key)
    return keep
  })
  const byKey = new Map(known.map((step) => [stepKey(step), step]))
  const graph = flowGraph({ ...found.flow, steps: known })
  const claims = graph.order.filter((id) => typeof byKey.get(id) === 'string')
  const n = new Map(claims.map((id, i) => [id, i + 1]))
  const steps = graph.order.flatMap((id): Step[] => {
    const step = byKey.get(id)
    if (step === undefined) return []
    const c = typeof step === 'string' ? byId.get(step) : undefined
    const opens = typeof step === 'string' ? undefined : byId.get(step.claim ?? '')
    const into = graph.hops.filter((h) => h.to === id && !h.back)
    return [
      {
        id,
        row: c === undefined ? null : rowOf(c),
        label:
          typeof step === 'string'
            ? null
            : {
                text: step.label,
                where: step.where ?? null,
                claim: opens?.id ?? null,
                opens: opens === undefined || isLeaf(opens) ? null : drawerId(opens.id),
              },
        n: n.get(id) ?? null,
        rank: graph.rank.get(id) ?? 0,
        branch: into.length === 1 ? (into[0]?.label ?? null) : null,
        next: graph.hops
          .filter((h) => h.from === id)
          .map((h) => ({ to: h.to, n: n.get(h.to) ?? null, label: h.label, back: h.back })),
      },
    ]
  })
  return {
    steps,
    hops: graph.hops,
    shape: graph.shape,
    numbered: claims.length,
    spans: graph.spans,
  }
}

/** The claims a flow's steps and labels name, in reading order. */
const claimsIn = (flow: FlowView | null): string[] =>
  (flow?.steps ?? []).flatMap((s) => s.row?.id ?? s.label?.claim ?? [])

function shownOf(figure: Exclude<Figure, { type: 'flow' }>): readonly ShownText[] | null {
  if (figure.type === 'excerpt' && figure.whitespace === 'shown') return [showText(figure.text)]
  if (figure.type === 'before-after' && figure.whitespace === 'shown') {
    return showPair(figure.before.text, figure.after.text)
  }
  return null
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
  const flow = flowView(claim)
  const inFlow = new Set(claimsIn(flow))
  const outside = (claim.claims ?? []).filter((c) => !inFlow.has(c.id))
  const rows = outside.map((c) => rowOf(c))
  const body = (claim.body ?? []).map((block): BodyBlock => {
    if (typeof block === 'string') return { kind: 'markdown', text: block }
    if (block.type !== 'flow') return { kind: 'figure', figure: block, shown: shownOf(block) }
    // A second flow is refused by `check`; unchecked, every flow block draws the first.
    return {
      kind: 'flow',
      flow: flow ?? { steps: [], hops: [], shape: 'rail', numbered: 0, spans: [] },
    }
  })

  b.pages.push({
    ...at,
    address: claim.id,
    claimKind: claim.kind ?? null,
    title: claim.title,
    line: claim.line,
    body,
    rows,
    flowed: flow !== null,
    files: filesOf(b, claim),
  })

  const byId = new Map((claim.claims ?? []).map((c) => [c.id, c]))
  const reading = [...claimsIn(flow).flatMap((id) => byId.get(id) ?? []), ...outside].filter(
    (c) => !isLeaf(c),
  )
  const here: Link = { page: at.id, title: claim.title }
  const link = (c: Claim | undefined): Link | null =>
    c === undefined ? null : { page: drawerId(c.id), title: c.title }
  const rowFor = new Map(
    [...(flow?.steps.flatMap((s) => s.row ?? []) ?? []), ...rows].map((r) => [r.id, r]),
  )
  reading.forEach((child, i) =>
    buildPage(b, child, {
      id: drawerId(child.id),
      kind: 'drawer',
      level: at.level + 1,
      parent: here,
      row: rowFor.get(child.id) ?? rowOf(child),
      prev: link(reading[i - 1]),
      next: link(reading[i + 1]),
    }),
  )
}
