import type { FileFact, FileFacts, Hunk } from '../git/resolve.ts'
import { fileFacts, indexHunks, resolveRef } from '../git/resolve.ts'
import type { DataTable } from '../record/csv.ts'
import { isNumeric, placesOf } from '../record/csv.ts'
import type { DataFiles, Payloads, Tables } from '../record/embed.ts'
import { textKey } from '../record/embed.ts'
import type { FlowGraph, FlowShape, SpanRun } from '@tiniestfox/kit/flow/graph'
import { lightRoute } from '@tiniestfox/kit/flow/graph'
import { flowGraph, stageBases, stageHops, stepKey } from '../record/flow.ts'
import { termsOf } from '@tiniestfox/kit/glossary'
import { proseOf, usesOf } from '../record/glossary.ts'
import type {
  Claim,
  ClaimKind,
  Excerpt,
  Figure,
  Flow,
  Guide,
  Table,
  TextAnnotation,
  Walkdown,
  WalkTable,
  Walkthrough,
} from '../record/schema.ts'
import type { TextRow } from '../record/texts.ts'
import { plainRows } from '../record/texts.ts'
import { CHANGE_WORD, CLAIM_KINDS } from '../record/vocabulary.ts'
import {
  annotationSets,
  atlasClaims,
  everyClaim,
  figureClaims,
  excerptRows,
  flowOf,
  guideFiles,
  guideOf,
  hunkRefsOf,
  isLeaf,
  leafText,
  opensInPlace,
  parseHunkRef,
  parseRange,
  walkthroughOf,
} from '../record/walk.ts'
import { cellKey, cellsAt, cellsOf, exampleKey, walkGraph } from '../record/walkthrough.ts'
import { fileLetters } from './letters.ts'
import type { PayloadDiff } from './payload.ts'
import { diffPayload } from './payload.ts'
import type { ShownText } from './whitespace.ts'
import { showPair, showText } from './whitespace.ts'

/*
 * The view model: record → pages → rows. `read` prints it and the renderer draws it, so
 * what the crit reads is what a person clicks through. Nothing here knows what anything
 * looks like; it knows what opens from where, and in what order.
 *
 * One rule at every depth. A **claim page** — the top page, or the page of a claim under
 * it — draws its claim's heading, its body blocks in order, then the supporting claims
 * that are not steps of its flow as **rows**. A flow block draws its steps as rows inside
 * the flow, where the block sits. A row opens its claim's page, one level down the tree —
 * unless the claim is a **leaf**: at most one markdown block, no figure, no code and no
 * supporting claims. A leaf's row shows its markdown in place, and a leaf has no page.
 * The rule follows the claim's shape, so a hunk added to a leaf gives it a page.
 *
 * A row and a page are addressed by the claim's `id`, which the author wrote, is unique
 * and survives reordering. A page's id is its claim's, the top page's included, and it is
 * the address a built page puts after `#`, bar the top page's, which has none.
 *
 * The pages form the record's claim tree, less its leaves: a page's level is its depth in
 * it, its trail the pages above it, and its prev and next its neighbours under the same
 * parent. The outline draws that tree. None of it depends on how the reader got there.
 *
 * Reading order is a flow's steps by rank, then the rows outside it in the order written.
 * "Step n of N", prev and next on a page, the outline and `read` all follow it. The flow's order,
 * ranks and loops are worked out here so `read` prints what the page shows; where a
 * station sits on the map is the page's.
 */

export type PageKind = 'top' | 'claim'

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
  /** Where it is among the hunk's printed lines, from 1: what a slice and an annotation count. */
  readonly at: number
  readonly old: number | null
  readonly new: number | null
  /** Without its ` `, `+` or `-` prefix. */
  readonly text: string
}

/**
 * A hunk a record names, as far as it could be read: not at all without the commit's
 * hunks, a reason when the reference does not resolve, its lines when it does. A slice of
 * several ranges is several runs, and the page draws `⋯` between them.
 */
export type FoldedHunk =
  | { readonly state: 'unread'; readonly ref: string }
  | { readonly state: 'missing'; readonly ref: string; readonly reason: string }
  | {
      readonly state: 'read'
      readonly ref: string
      readonly header: string
      readonly runs: readonly (readonly HunkLine[])[]
      /**
       * For a source reference, the commit its file was read at and whether the reference
       * names the whole file; null for a hunk of the diff. A source block draws no diff.
       */
      readonly source: { readonly sha: string; readonly whole: boolean } | null
    }

/** Every line a hunk's runs keep, in order. */
export const linesOf = (h: FoldedHunk): readonly HunkLine[] =>
  h.state === 'read' ? h.runs.flat() : []

/**
 * `L60–63`: the new file's numbers over some lines, first to last, or the old file's,
 * `was L12`, over lines the change removed. Null for none.
 */
export function lineTag(lines: readonly HunkLine[]): string | null {
  const now = lines.flatMap((l) => l.new ?? [])
  if (now.length > 0) return span(now)
  const old = lines.flatMap((l) => l.old ?? [])
  return old.length > 0 ? `was ${span(old)}` : null
}

function span(ns: readonly number[]): string {
  const a = Math.min(...ns)
  const b = Math.max(...ns)
  return a === b ? `L${a}` : `L${a}–${b}`
}

/** How many lines a hunk's runs add and remove, which the `diff` switch counts. */
export function countsOf(hunks: readonly FoldedHunk[]): { added: number; removed: number } {
  const shown = hunks.flatMap(linesOf)
  return {
    added: shown.filter((l) => l.kind === 'added').length,
    removed: shown.filter((l) => l.kind === 'removed').length,
  }
}

/** A claim's code, gathered by file. */
export interface FileChange {
  readonly path: string
  /** Over the lines shown, so a slice counts only what it keeps. Undefined without hunks. */
  readonly counts: { readonly added: number; readonly removed: number } | undefined
  readonly hunks: readonly FoldedHunk[]
}

/**
 * What a reference opens, and what the page's preview of it says before it is opened: the
 * claim's kind, title and line. The page is the claim's own, or for a leaf, which has none,
 * the page its row is on.
 */
export interface RefTarget {
  readonly page: string
  /** Null for a plain claim. */
  readonly kind: ClaimKind | null
  readonly title: string
  /** Null for a claim whose title says all there is. */
  readonly line: string | null
}

/** A claim drawn closed: what it says, what it carries, and what a click on it does. */
export interface Row {
  /** The claim's id, which is also its address. */
  readonly id: string
  /** Null for a plain claim. */
  readonly kind: ClaimKind | null
  /** Where in the pipeline the claim runs, outside in; empty when the record says nothing. */
  readonly context: readonly string[]
  readonly title: string
  /** Null for a claim whose title says all there is. */
  readonly line: string | null
  /** Every claim beneath this one, in `CLAIM_KINDS` order and plain last. */
  readonly claims: readonly KindCount[]
  /** Distinct files the claim's code touches. */
  readonly files: number
  /** The page this row opens. Null for a leaf, which shows its markdown in place. */
  readonly opens: string | null
  /** A leaf's markdown, shown under its row. Null when the row opens a page, or has none. */
  readonly shows: string | null
  /**
   * For a concept of the top page's guide, its number: it has no page, and a click on its
   * row, as a flow step, scrolls to it. Null for every other claim.
   */
  readonly concept: number | null
  /** The page's figures drawn small, the lead first (`previewOrder`). Empty for a leaf. */
  readonly preview: readonly Preview[]
}

/** A file of a claim's code as a thumbnail draws it: its letters, and how much it changed. */
export interface CodeBar {
  readonly path: string
  /** Unique among the claim's files (`letters.ts`). */
  readonly letters: string
  /** Undefined without the commit's hunks, as on `FileChange`. */
  readonly counts: FileChange['counts']
}

/**
 * One of a page's figures as its row's preview draws it. A claim's code, drawn after its
 * body as `FILES`, is one figure, `code`, with a bar for each file.
 */
export type Preview =
  | { readonly type: 'flow'; readonly flow: FlowView }
  | { readonly type: 'atlas'; readonly atlas: AtlasView }
  | { readonly type: 'walkthrough'; readonly walk: WalkView }
  | { readonly type: 'code'; readonly files: readonly CodeBar[] }
  | {
      readonly type: 'figure'
      readonly figure: Picture
      readonly shown: readonly ShownText[] | null
    }

/**
 * A figure the page draws as the record holds it: not a flow, a walkthrough, an atlas, a
 * snippet or a guide, which are resolved.
 */
export type Picture = Exclude<
  Figure,
  { type: 'flow' | 'walkthrough' | 'atlas' | 'snippet' | 'guide' }
>

/**
 * A figure a body draws as the record holds it: cases, a sketch and a comparison are
 * resolved, as a snippet is.
 */
export type Drawn = Exclude<Picture, { type: 'cases' | 'sketch' | 'compare' }>

/** What a preview is called: its figure's type, `flow`, `atlas` or `code`. */
export const previewName = (p: Preview): string => (p.type === 'figure' ? p.figure.type : p.type)

/**
 * Which figure leads a row's preview: the first in this order, whatever the body's order,
 * because a flow says more at 144px than a table does. The claim-row round settled it.
 */
const LEAD_RANK: readonly string[] = [
  'flow',
  'walkthrough',
  'atlas',
  'sketch',
  'cases',
  'compare',
  'before-after',
  'shift',
  'code',
  'excerpt',
  'gallery',
  'image',
  'table',
]

/** The most telling figure first, then the rest in the order the page draws them. */
function previewOrder(figures: readonly Preview[]): Preview[] {
  const rank = (p: Preview): number => LEAD_RANK.indexOf(previewName(p))
  const lead = figures.reduce<Preview | undefined>(
    (best, p) => (best === undefined || rank(p) < rank(best) ? p : best),
    undefined,
  )
  return lead === undefined ? [] : [lead, ...figures.filter((p) => p !== lead)]
}

/** A preview holds three figures at most; from four, `+n` takes the third one's place. */
const PREVIEW_ROOM = 3

/**
 * What a row's preview draws at desk width: the lead, up to two tiles under it, and how
 * many figures a `+n` tile counts in place of the second. `read` prints the same.
 */
export function previewTiles(preview: readonly Preview[]): {
  readonly lead: Preview | null
  readonly tiles: readonly Preview[]
  readonly more: number
} {
  const [lead = null, ...rest] = preview
  const over = preview.length > PREVIEW_ROOM
  const tiles = rest.slice(0, over ? PREVIEW_ROOM - 2 : PREVIEW_ROOM - 1)
  return { lead, tiles, more: rest.length - tiles.length }
}

/** A label step: words, not a claim, with the page it opens if it names a claim. */
export interface StepLabel {
  readonly text: string
  readonly where: string | null
  /** The supporting claim a click opens. Null when the label opens nothing. */
  readonly claim: string | null
  /** That claim's page. Null for a leaf, which has none. */
  readonly opens: string | null
}

/** A step's code: all of it, drawn under its row, and the key lines its station draws. */
export interface StepCode {
  /** The key lines again when the flow names only those. */
  readonly lines: readonly FoldedHunk[]
  /** Empty when none were named: the station then draws no code. */
  readonly key: readonly FoldedHunk[]
}

/**
 * A step of a flow: a claim's row or a label, and where it falls in reading order. Where it
 * goes next is the map's: the steps carry no hops, so a step about a choice says it in its
 * own words.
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
  /** Null for a step the flow gives no code. */
  readonly code: StepCode | null
}

export interface FlowHop {
  readonly from: string
  readonly to: string
  readonly label: string | null
  readonly back: boolean
}

/** A payload's input, drawn under `START` at the head of its lens's column. */
export interface PayloadInput {
  readonly value: string | null
  readonly diff: PayloadDiff
}

/** The payload after one step: what the step did, the value it let go, and the data diffed. */
export interface Stage {
  /** The step's key. */
  readonly step: string
  /** The step's number, or null for a label step or a fan's reader, which go by address. */
  readonly n: number | null
  /** Which run of the lens it is in: 1, then 2 once the payload has come round a loop, and so on. */
  readonly pass: number
  readonly does: string | null
  readonly value: string | null
  /** The data against the payload the step received: the input's, or `from`'s. */
  readonly diff: PayloadDiff
  /** The payload as a table, in place of `diff`'s data. Null for a stage written as `data`. */
  readonly table: StageTable | null
  /** The stage the payload came from, by its index; `in` for the input. */
  readonly from: number | 'in'
}

/** A table cell: its text, and whether it differs from the table the step received. */
export interface StageCell {
  readonly text: string
  readonly changed: boolean
}

/** A stage drawn as a table: a row per candidate, its name first, and a column per score. */
export interface StageTable {
  /** Over the rows' names. */
  readonly heading: string
  /** `numeric` for a column of numbers, which the page sets flush right. */
  readonly columns: readonly { readonly name: string; readonly numeric: boolean }[]
  readonly rows: readonly { readonly name: string; readonly cells: readonly StageCell[] }[]
}

type StageTableFile = NonNullable<Payloads[string]['stages'][number]['table']>

/**
 * A stage's table, each cell against the same row and column of `before`, the last table
 * on the way the payload came. With none before, nothing is marked changed: a table with
 * nothing to compare to is drawn whole, as `data` is.
 */
function stageTable(table: StageTableFile, before: StageTableFile | undefined): StageTable {
  const [heading = '', ...columns] = table.columns
  const was = new Map((before?.rows ?? []).map((r) => [String(r[0] ?? ''), r]))
  const at = new Map((before?.columns ?? []).map((c, i) => [c, i]))
  return {
    heading,
    columns: columns.map((name, i) => ({
      name,
      numeric: table.rows.every((r) => typeof r[i + 1] === 'number'),
    })),
    rows: table.rows.map((r) => {
      const name = String(r[0] ?? '')
      const old = was.get(name)
      return {
        name,
        cells: columns.map((c, i) => {
          const text = String(r[i + 1] ?? '')
          const j = at.get(c)
          const prior = old === undefined || j === undefined ? undefined : old[j]
          return { text, changed: before !== undefined && String(prior ?? '') !== text }
        }),
      }
    }),
  }
}

/** Example data followed through a lens, stage by stage. */
export interface PayloadView {
  /** The file, relative to the record folder. */
  readonly file: string
  /** Null when the file gives none: the column then opens on the first step's stage. */
  readonly input: PayloadInput | null
  readonly stages: readonly Stage[]
  readonly outcome: string | null
}

/**
 * A lens: the steps a reader picks out of a flow, lit while the rest fade. A flow with no
 * lenses written has one, the whole flow, with no name and no button.
 */
export interface LensView {
  /** Null for the whole-flow lens of a flow with none written. */
  readonly name: string | null
  /** The lit steps' keys, in reading order. A fan's start is lit under every lens. */
  readonly steps: readonly string[]
  /**
   * The hops lit: those the lens lists, or its payload's stages take, or with neither
   * those with both ends in it. By `from\nto`, which is unique in a flow.
   */
  readonly hops: ReadonlySet<string>
  /** Where `START` sits: the first lit step in reading order. Null on a fan, which has none. */
  readonly start: string | null
  /** The lit steps with no lit hop out, each followed by `END`. Empty on a fan, whose one END ends its stem. */
  readonly ends: readonly string[]
  readonly payload: PayloadView | null
  /** What a step does differently when the payload comes round to it again, by its key. */
  readonly again: ReadonlyMap<string, string>
}

/**
 * Where a stage is, as its head under its row and `read` say it: `after step 2`. A label
 * step or a fan's reader goes by its address. No pass is named: passes stay internal.
 */
export function stageWhere(stage: Stage): string {
  return `after ${stage.n === null ? stage.step : `step ${stage.n}`}`
}

/**
 * A step as one run of a lens's column shows it, with its payload's stage there, if any.
 * `again` for a step an earlier run reached: it is a back-line, not the step in full.
 */
export interface PassStep {
  readonly step: Step
  readonly stage: Stage | null
  readonly again: boolean
}

/**
 * One run of a lens's column. A lens that never loops is one run of every lit step in
 * reading order. Round a loop, each run is the lit steps its payload reaches that time.
 */
export interface LensPass {
  readonly pass: number
  readonly steps: readonly PassStep[]
}

/**
 * A lens as its column reads it, run by run, one list with nothing between them. Worked out
 * here rather than in the page so `read` prints the same runs. A lens with no payload, or
 * one that never loops, is one run. Round a loop the first run is only the steps it reaches:
 * a step first reached on a later run waits for it, and is drawn in full there.
 */
export function lensPasses(flow: FlowView, lens: LensView): LensPass[] {
  const lit = flow.steps.filter((s) => lens.steps.includes(s.id))
  const stages = lens.payload?.stages ?? []
  const passes = Math.max(1, ...stages.map((st) => st.pass))
  const stageAt = (id: string, pass: number): Stage | null =>
    stages.find((st) => st.step === id && st.pass === pass) ?? null
  const seen = new Set<string>()
  return Array.from({ length: passes }, (_, i): LensPass => {
    const pass = i + 1
    const run = lit.map((step) => ({ step, stage: stageAt(step.id, pass) }))
    const steps = (passes === 1 ? run : run.filter((s) => s.stage !== null)).map(
      ({ step, stage }): PassStep => ({ step, stage, again: seen.has(step.id) }),
    )
    for (const s of steps) seen.add(s.step.id)
    return { pass, steps }
  })
}

/**
 * Where a reader switching from lens `from` to lens `to` is left, reading `at`: the step
 * of `to` where the two part, so the steps they share are not read again, or `at` itself
 * while the reader is still among those shared steps. Null when the lenses share no first
 * step, or the reader is on none, and the column starts over at the top.
 */
export function keptPlace(from: LensView, to: LensView, at: string | null): string | null {
  if (at === null) return null
  let shared = 0
  while (shared < from.steps.length && from.steps[shared] === to.steps[shared]) shared++
  if (shared === 0) return null
  if (to.steps.slice(0, shared).includes(at)) return at
  return to.steps[shared] ?? to.steps.at(-1) ?? null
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
  /**
   * At least one: the lenses written, the first picked when the page opens, or the whole
   * flow's. `named` says which.
   */
  readonly lenses: readonly LensView[]
  /** Whether the lenses were written, so the page draws a button for each. */
  readonly named: boolean
}

/** What a table cell or field shows before a pick pins it: its range, or what it holds in italics. */
export interface Placeholder {
  readonly kind: 'range' | 'holds'
  readonly text: string
}

/** A field of a walkthrough's table: one value on a line of its own, over or under the table. */
export interface WalkField {
  /** Its name, which is also its key. */
  readonly name: string
  readonly placeholder: Placeholder
}

/** A row of a walkthrough's table: a cell per column, null where the row has none. */
export interface WalkRow {
  readonly name: string
  readonly cells: readonly ({ readonly key: string; readonly placeholder: Placeholder } | null)[]
}

/** A walkthrough's table, as the page pins it beside the step. */
export interface WalkTableView {
  /** The file, relative to the record folder. */
  readonly file: string
  readonly input: readonly WalkField[]
  /** Over the rows' names; null for none. */
  readonly heading: string | null
  /** `ranged` for a column with a range, whose cells the page sets flush right, as numbers. */
  readonly columns: readonly {
    readonly name: string
    readonly head: string
    readonly ranged: boolean
  }[]
  readonly rows: readonly WalkRow[]
  readonly fields: readonly WalkField[]
}

/** What taking an option pins down in the table: a cell's or a field's key, and its text. */
export interface Narrowing {
  readonly key: string
  readonly text: string
}

/** One way out of a walkthrough step, as its card draws it. */
export interface WalkOption {
  /** The step it leads to, by key. */
  readonly to: string
  readonly label: string | null
  readonly rule: string | null
  readonly means: string | null
  /** In the order written, each address resolved to the cells it names. */
  readonly narrows: readonly Narrowing[]
}

/** One real case that reaches an outcome, drawn under it. */
export interface WalkExample {
  /** The step whose option it came by, for an example of one way in; null for the outcome's own. */
  readonly from: string | null
  readonly input: string
  readonly values: string | null
  readonly outcome: string | null
}

/** A walkthrough step: a question, a claim, or an outcome, which has no option out. */
export interface WalkStep {
  /** What options name the step by: its claim's id, or its label's words. */
  readonly id: string
  /** Null for a label step. */
  readonly row: Row | null
  /** Null for a claim step. */
  readonly label: StepLabel | null
  /** 1-based among the claim steps, in reading order: "step n of N". Null for a label. */
  readonly n: number | null
  /**
   * The line of its claim, or of the claim a label opens, drawn under its heading; null for
   * a step with neither, or a claim with no line.
   */
  readonly line: string | null
  /** The markdown of its claim's body, or of the claim a label opens, drawn under its heading. */
  readonly body: readonly string[]
  /** Its key lines; empty when it names none. */
  readonly code: readonly FoldedHunk[]
  /** In the order written. Empty for an outcome. */
  readonly options: readonly WalkOption[]
  /** An outcome's examples, in the order written: its own, and one for each way in. */
  readonly examples: readonly WalkExample[]
  /** The keys of the cells and fields it reads and writes, tinted while it is on screen. */
  readonly reads: readonly string[]
  readonly writes: readonly string[]
}

/** A walkthrough: a decision the reader walks one step at a time. */
export interface WalkView {
  /** In reading order: by rank from the start, ties in the order written. */
  readonly steps: readonly WalkStep[]
  /** How many steps are claims: the N of "step n of N". */
  readonly numbered: number
  readonly table: WalkTableView | null
}

/** A walkthrough step by its key. */
export const walkStep = (walk: WalkView, id: string): WalkStep | undefined =>
  walk.steps.find((s) => s.id === id)

/**
 * The first walk from the start to a step: at each step, the earliest option written that
 * still reaches it. Null for a step no walk reaches.
 */
export function walkTo(walk: WalkView, to: string): string[] | null {
  const find = (id: string, seen: ReadonlySet<string>): string[] | null => {
    if (id === to) return [id]
    for (const o of walkStep(walk, id)?.options ?? []) {
      if (seen.has(o.to)) continue
      const rest = find(o.to, new Set([...seen, o.to]))
      if (rest !== null) return [id, ...rest]
    }
    return null
  }
  const start = walk.steps[0]
  return start === undefined ? null : find(start.id, new Set([start.id]))
}

/** A walk to each outcome, in reading order: `walkdown audit` walks each to shoot it. */
export function outcomeWalks(walk: WalkView): { outcome: string; path: string[] }[] {
  return walk.steps
    .filter((s) => s.options.length === 0)
    .flatMap((s) => {
      const path = walkTo(walk, s.id)
      return path === null ? [] : [{ outcome: s.id, path }]
    })
}

/**
 * The example a walk ending at an outcome shows: the one for the option it came by, or else
 * the outcome's own.
 */
export function exampleOn(walk: WalkView, path: readonly string[]): WalkExample | null {
  const examples = walkStep(walk, path.at(-1) ?? '')?.examples ?? []
  const from = path.at(-2) ?? null
  return examples.find((e) => e.from === from) ?? examples.find((e) => e.from === null) ?? null
}

/**
 * What the picks on a walk have pinned down, by cell or field key: each pick's narrowing in
 * the order walked, so a later pick pinning the same cell wins.
 */
export function narrowedBy(walk: WalkView, path: readonly string[]): ReadonlyMap<string, string> {
  const out = new Map<string, string>()
  for (const [i, id] of path.slice(0, -1).entries()) {
    const option = walkStep(walk, id)?.options.find((o) => o.to === path[i + 1])
    for (const n of option?.narrows ?? []) out.set(n.key, n.text)
  }
  return out
}

/** An annotation: the lines it is about, and the claim drawn beside them. */
export interface Annotation {
  /** A hunk's printed lines, or a text's drawn lines, as the record names them. */
  readonly from: number
  readonly to: number
  /**
   * `L91–92`, over a snippet's lines as the file numbers them, or a text's as it is drawn.
   * Null before a snippet's hunk is read.
   */
  readonly tag: string | null
  readonly row: Row
}

/**
 * A quoted text as the page draws it: one text whole, or a before and an after as one diff,
 * with the keys its syntax colour is found by in a built page (`textKey`): a removed line's
 * under `before`, every other line's under `after`.
 */
export interface TextView {
  readonly rows: readonly TextRow[]
  readonly diff: boolean
  readonly before: string | null
  readonly after: string
}

/** An excerpt's, a case block's or a sketch's text, with its head and the claims beside it. */
export interface TextBlock {
  /** Null for a sketch, which is neither captured nor derived but written. */
  readonly src: 'captured' | 'derived' | null
  /** Where it came from, or what a sketch outlines: drawn in the head. */
  readonly where: string
  readonly text: TextView
  /** In the order of their lines. */
  readonly annotations: readonly Annotation[]
}

/** A column of a data table: its heading, and how its cells are set. */
export interface DataColumn {
  readonly name: string
  /** A column of numbers, set flush right with its decimal points lined up. */
  readonly numeric: boolean
}

/** A chart drawn into a data table, its series by column. */
export interface ChartView {
  readonly kind: 'bar' | 'line'
  /** Indexes into the table's columns, in the order written: the first blue, the second amber. */
  readonly series: readonly number[]
  readonly scale: 'linear' | 'log'
}

/** A table read from a data file: its rows as the page sets them, and the chart drawn into it. */
export interface DataView {
  /** The file, relative to the record folder. */
  readonly file: string
  readonly note: string
  readonly columns: readonly DataColumn[]
  /** Each cell as the page sets it: a number padded to its column's decimal places. */
  readonly rows: readonly (readonly string[])[]
  /** Each cell as a number, for a chart; null for a cell that is not one. */
  readonly values: readonly (readonly (number | null)[])[]
  readonly chart: ChartView | null
  readonly caption: string | null
}

/**
 * A body block as a page draws it. Markdown and most figures are the record's own, passed
 * through; a flow is resolved into its steps, and a snippet into its code, read from the
 * commit, and the rows of its annotations. A figure with `whitespace: shown` carries its texts as
 * drawn, so the page and `read` mark the same characters.
 */
export type BodyBlock =
  | { readonly kind: 'markdown'; readonly text: string }
  | {
      readonly kind: 'snippet'
      /** One block per hunk id, in the order written. */
      readonly code: readonly FoldedHunk[]
      /** In the order of their lines, not the order written. */
      readonly annotations: readonly Annotation[]
    }
  | {
      readonly kind: 'figure'
      readonly figure: Drawn
      /** An excerpt's one text, or a before-after's before then after. Null when not shown. */
      readonly shown: readonly ShownText[] | null
      /**
       * A before-after's sides' syntax keys (`textKey`), before then after, when it has a
       * `lang`; null when it is drawn in ink.
       */
      readonly colour: readonly [string, string] | null
    }
  | { readonly kind: 'flow'; readonly flow: FlowView }
  | { readonly kind: 'walkthrough'; readonly walk: WalkView }
  | {
      /** An excerpt with a language, annotations or a before and an after: the rest are figures. */
      readonly kind: 'excerpt'
      readonly block: TextBlock
      readonly how: string | null
    }
  | {
      readonly kind: 'cases'
      /** In the order written; the first is picked when the page opens. */
      readonly cases: readonly { readonly name: string; readonly blocks: readonly TextBlock[] }[]
      readonly how: string | null
    }
  | {
      readonly kind: 'sketch'
      readonly block: TextBlock
      /** Each annotation's claim's code, drawn under its row as links to its page. */
      readonly links: readonly (readonly string[])[]
    }
  | { readonly kind: 'data'; readonly data: DataView }
  | { readonly kind: 'compare'; readonly compare: CompareView }
  | { readonly kind: 'atlas'; readonly atlas: AtlasView }

/** An attribute of an atlas entry: its name, and the entry's value, null for none given. */
export interface AtlasValue {
  readonly name: string
  readonly value: string | null
}

/**
 * One entry of an atlas, as its card draws it: the supporting claim's row, which names it,
 * carries its line and evidence and says what its `Open` link opens; the group it is listed
 * under; its attributes; the paragraph of its body the card draws; its files; and the lines
 * of code the author picked to show it.
 */
export interface AtlasEntry {
  readonly row: Row
  /** Null in an atlas whose entries name no group. */
  readonly group: string | null
  /** One per attribute of the atlas, in its order. */
  readonly values: readonly AtlasValue[]
  /**
   * The first paragraph of the claim's body, when the body opens on markdown; a leaf's
   * markdown whole, since it has no page to read the rest on. Null for a body that opens on
   * a figure, or none.
   */
  readonly about: string | null
  /** The files the claim's `code` names, in the order first named. */
  readonly files: readonly string[]
  readonly excerpt: FoldedHunk | null
}

/**
 * An atlas as the page draws it: its entries in the rail's order, the first picked when the
 * page opens, each drawn on the card one at a time.
 */
export interface AtlasView {
  readonly heading: string | null
  readonly attributes: readonly string[]
  readonly entries: readonly AtlasEntry[]
}

/** One option's answer on one aspect of a comparison. */
export interface CompareAnswer {
  /** The option's name. */
  readonly option: string
  readonly verdict: string
  readonly mark: 'yes' | 'no' | 'mixed' | null
  readonly explanation: string | null
  /** Whether this is the aspect its option was set aside on, tinted red. */
  readonly fails: boolean
}

/** An aspect the options differ on: the left option's answer, and the others' in order. */
export interface CompareRow {
  readonly name: string
  readonly left: CompareAnswer
  readonly others: readonly CompareAnswer[]
}

/**
 * A comparison as the page draws it: one option on the left, and the rest facing it on the
 * right. In a decision the left is the chosen option; among peers, the first written.
 */
export interface CompareView {
  readonly heading: string | null
  readonly decision: boolean
  /** The left option's name. */
  readonly left: string
  /** The options facing it, in the order written, with why each was set aside, if it was. */
  readonly others: readonly { readonly name: string; readonly because: string | null }[]
  readonly rows: readonly CompareRow[]
  readonly shared: readonly { readonly name: string; readonly explanation: string }[]
  readonly cost: string | null
  /**
   * What the strip in the figure's bar picks to face the left: every other option at once,
   * the first and open when the page opens, then each alone. Empty when one option faces it.
   */
  readonly lenses: readonly string[]
}

/** A heading over some of a page's rows: drawn before the row `first`, and the rows after it. */
export interface SectionView {
  readonly heading: string
  /** The id of the first row under it. */
  readonly first: string
}

/** One run of an opened file's lines in a guide, and what was left out before it. */
export interface FilePart {
  /** The hunk its lines are from, by id, or a snapshot's file: its syntax colour is keyed by it. */
  readonly hunk: string
  readonly lines: readonly HunkLine[]
  /** How many lines are left out between the part before and this one; null for the first. */
  readonly gap: number | null
}

/** A file a concept lists: its row at rest, and the code it opens onto. */
export interface GuideFile {
  readonly path: string
  /** One sentence, drawn under its name. */
  readonly says: string
  /** Whether no lines were chosen from it, so it opens whole, in a frame that scrolls. */
  readonly whole: boolean
  /** What the diff did to it. Null for a snapshot, and where the diff was not read. */
  readonly status: FileFact['status'] | null
  /** The lines the whole diff adds to it and removes from it. Null as `status` is. */
  readonly counts: { readonly added: number; readonly removed: number } | null
  /** The references its code is read from: the lines chosen, or every hunk, or the file. */
  readonly refs: readonly string[]
  /** What it opens onto, in the file's order. Null without the commit's hunks. */
  readonly parts: readonly FilePart[] | null
  /** How many changed lines the parts show, or for a snapshot how many lines. Null unread. */
  readonly shown: number | null
  /** How many lines the diff changed in the file, or for a snapshot how long it is. */
  readonly total: number | null
}

/**
 * The foot of an opened file: `22 of 125 changed lines shown`, or `all 16 changed lines
 * shown` when nothing was left out; a snapshot counts the file's lines, not its changes.
 * Null for a file that was not read.
 */
export function fileFoot(f: GuideFile, diff: boolean): string | null {
  if (f.shown === null) return null
  const one = (f.total ?? f.shown) === 1
  const noun = `${diff ? 'changed ' : ''}${one ? 'line' : 'lines'}`
  const shown = f.shown.toLocaleString('en-US')
  if (f.total === null) return `${shown} ${noun} shown`
  return f.shown === f.total
    ? `all ${shown} ${noun} shown`
    : `${shown} of ${f.total.toLocaleString('en-US')} ${noun} shown`
}

/** A claim as a guide lists it, in a concept, in the whole-change block or among the ideas. */
export interface GuideRow {
  readonly row: Row
  /**
   * What its frame holds when it opens in place, under its line: its body, its code folded
   * by file, and its first figure in a word for the tag on its row. Null for a claim that
   * opens its page instead, which is drawn as a full row.
   */
  readonly opened: {
    readonly body: readonly BodyBlock[]
    readonly files: readonly FileChange[]
    readonly figure: string | null
  } | null
  /** The claims its frame draws, by id: an address naming one opens this row's frame. */
  readonly inside: readonly string[]
}

/** Whether a row that opens in place has anything to open onto: a bare title has not. */
export const opensFrame = (g: GuideRow): boolean =>
  g.opened !== null &&
  (g.row.line !== null || g.opened.body.length > 0 || g.opened.files.length > 0)

/** A claim in the guide's list by kind, with the concept it is under: null for the whole change. */
export interface GuideIdea extends GuideRow {
  readonly concept: number | null
}

/** One numbered section of a guide: a supporting claim's title and line over its claims and files. */
export interface GuideConcept {
  /** The claim's id: the concept's address, which scrolls to it. */
  readonly id: string
  /** From 1, in the order written: drawn `01`. */
  readonly n: number
  readonly title: string
  readonly line: string | null
  /** Its number as a step of the top page's flow, drawn `flow 3`; null when it is not one. */
  readonly step: number | null
  /** Its supporting claims, in the order written. */
  readonly rows: readonly GuideRow[]
  /** Its files in the order written, and as the tree the page draws. */
  readonly files: readonly GuideFile[]
  readonly tree: FileDir<GuideFile>
  /** Its files' counts, added up. Null where none is known. */
  readonly counts: { readonly added: number; readonly removed: number } | null
}

/** The guide's weight, said once at the right of its tabs. */
export type GuideTotals =
  | {
      readonly kind: 'change'
      /** Every file the diff changes, or the files listed where the diff was not read. */
      readonly files: number
      readonly added: number | null
      readonly removed: number | null
    }
  | {
      readonly kind: 'snapshot'
      /** The files the guide lists. */
      readonly files: number
      /** The lines chosen, of the lines those files hold. Null where they were not read. */
      readonly chosen: number | null
      readonly total: number | null
    }

const plural = (n: number, noun: string): string =>
  `${n.toLocaleString('en-US')} ${noun}${n === 1 ? '' : 's'}`

/** The totals as the page and `read` both write them: `35 files · +525 −106`. */
export function totalsWords(t: GuideTotals): string {
  if (t.kind === 'change') {
    return t.added === null || t.removed === null
      ? plural(t.files, 'file')
      : `${plural(t.files, 'file')} · +${t.added.toLocaleString('en-US')} −${t.removed.toLocaleString('en-US')}`
  }
  return t.chosen === null || t.total === null
    ? `${plural(t.files, 'file')} chosen`
    : `${plural(t.files, 'file')} chosen · ${t.chosen.toLocaleString('en-US')} of ${plural(t.total, 'line')}`
}

/**
 * The top page's guide: the claims about the whole change, then its concepts, and every
 * claim again by kind. Nothing in it is a page: a claim or a file opens in place, one at a
 * time, and a claim that cannot (`GuideRow.opened`) leaves for its page.
 */
export interface GuideView {
  /** Whether the record is of a change: a snapshot's guide has no statuses, counts or tally. */
  readonly diff: boolean
  /** The central claim's supporting claims that are neither concepts nor drawn by its figures. */
  readonly whole: readonly GuideRow[]
  readonly concepts: readonly GuideConcept[]
  /** How many files the concepts list between them. */
  readonly listed: number
  readonly totals: GuideTotals
  /** The listed files by what the diff did to them. Null for a snapshot, and unread. */
  readonly tally: {
    readonly added: number
    readonly modified: number
    readonly deleted: number
  } | null
  /** Every claim under the central claim that is not a concept, in the guide's order. */
  readonly ideas: readonly GuideIdea[]
}

/** What a guide calls its parts: a change's, or a snapshot's, which has no change to speak of. */
export const guideWords = (g: GuideView): { readonly tab: string; readonly whole: string } =>
  g.diff ? { tab: 'Changes', whole: 'Whole change' } : { tab: 'Code', whole: 'Whole guide' }

/** What a file's status is called in the tally and on its row. */
export const STATUS_WORD: Readonly<Record<FileFact['status'], string>> = {
  added: 'new',
  modified: 'changed',
  deleted: 'deleted',
}

/** The ideas tab's groups, in its order: plain claims first, as `Ideas`. */
export const IDEA_KINDS: readonly { readonly kind: EvidenceKind; readonly heading: string }[] = [
  { kind: 'plain', heading: 'Ideas' },
  { kind: 'tradeoff', heading: 'Tradeoffs' },
  { kind: 'risk', heading: 'Risks' },
  { kind: 'breaking', heading: 'Breaking changes' },
  { kind: 'open', heading: 'Open questions' },
  { kind: 'measured', heading: 'Measured' },
]

/** The guide's ideas under each kind that has any, in the tab's order. */
export const ideasByKind = (
  g: GuideView,
): { readonly heading: string; readonly ideas: readonly GuideIdea[] }[] =>
  IDEA_KINDS.map(({ kind, heading }) => ({
    heading,
    ideas: g.ideas.filter((i) => (i.row.kind ?? 'plain') === kind),
  })).filter((group) => group.ideas.length > 0)

export interface Page {
  /** The claim's id: what `#` names in the address bar, and what a reference opens. */
  readonly id: string
  /** The claim's id. */
  readonly address: string
  readonly kind: PageKind
  /** The claim's own kind, drawn over its title. Null for a plain claim. */
  readonly claimKind: ClaimKind | null
  /** Where in the pipeline the claim runs, over its title; empty when the record says nothing. */
  readonly context: readonly string[]
  /** 0 on the top page and one more for each level down the claim tree. Unbounded. */
  readonly level: number
  /** The pages above this one in the claim tree, the top page first. Empty on the top page. */
  readonly trail: readonly Link[]
  /** The row that opens this page, as drawn on its parent. Null on the top page. */
  readonly row: Row | null
  readonly title: string
  /** Null for a claim whose title says all there is. */
  readonly line: string | null
  readonly body: readonly BodyBlock[]
  /** The supporting claims that are not steps of the flow or annotations, in the order written. */
  readonly rows: readonly Row[]
  /** The headings among `rows`, in order. Rows before the first have none. */
  readonly sections: readonly SectionView[]
  /** Whether the body has a flow, so `rows` are the ones outside it. */
  readonly flowed: boolean
  /** Whether the body has a walkthrough, so `rows` are the ones outside it. */
  readonly walked: boolean
  /** Whether the body has an atlas, so `rows` are the ones outside it. */
  readonly atlased: boolean
  readonly files: readonly FileChange[]
  /**
   * The top page's guide, drawn under its body: it draws the claims that would be `rows`,
   * which are then empty. Null on every other page, and on a top page without one.
   */
  readonly guide: GuideView | null
  /** The neighbours in the parent page's reading order, leaves skipped: they have no page. */
  readonly prev: Link | null
  readonly next: Link | null
}

/** What the rows outside a flow or a walkthrough are headed: `read` and the page both say it. */
export const rowsHeading = (p: Page): string =>
  p.walked
    ? 'Not in the walkthrough'
    : p.flowed
      ? 'Not in the flow'
      : p.atlased
        ? 'Not in the atlas'
        : 'Claims'

/** A commit as the header writes it: cut to 7 characters, a link where a pull request's host gives one. */
export interface CommitLink {
  readonly sha: string
  readonly short: string
  readonly url: string | null
}

/**
 * The top page's header: the record's slug, a row of facts — a diff or a snapshot, the kind
 * of change, the commits, the pull requests — and why, with a diff's before and after.
 */
export interface Header {
  readonly slug: string
  /** `diff` for a record with a `base`, `snapshot` for one commit's code. */
  readonly kind: 'diff' | 'snapshot'
  /** The change's kind in words, `bug fix`. Null when the record gives none. */
  readonly change: string | null
  /** Null for a snapshot. */
  readonly base: CommitLink | null
  readonly head: CommitLink
  /** Each pull request, and what the header writes for it: `#5043`, or the link itself. */
  readonly prs: readonly { readonly url: string; readonly label: string }[]
  readonly motivation: string
  /** Both null for a snapshot, which changed nothing. */
  readonly before: string | null
  readonly after: string | null
}

/**
 * A page in the outline: the claim tree of the pages, leaves left out, in reading order.
 * The top page's section headings sit among its children as labels.
 */
export interface OutlineNode {
  readonly page: string
  readonly title: string
  /** The top page's section heading drawn before this child; null elsewhere, or none. */
  readonly section: string | null
  /**
   * Whether this is a concept of the top page's guide rather than a page: its entry scrolls
   * the top page to it and is never the lit one. Under it, the claims it lists that have pages.
   */
  readonly concept: boolean
  readonly children: readonly OutlineNode[]
}

/** A term of the record's glossary, as its page lists it. */
export interface TermView {
  readonly term: string
  readonly aliases: readonly string[]
  readonly definition: string
  /** The claims whose prose uses it, in the record's order: a reference opens each. */
  readonly usedIn: readonly Link[]
}

/** A file the diff changed or a source reference names, and the claims whose code shows it. */
export interface ChangedFile {
  readonly path: string
  /** Claim ids, in the record's order; empty for a file no claim shows. */
  readonly claims: readonly string[]
}

/** The files page: every file the diff changed, and every one a source reference names, by path. */
export interface FilesView {
  /**
   * Whether these are all the diff's files. Without the repository, as `read` without
   * `--repo` is, they are only the files the record's hunk ids name.
   */
  readonly complete: boolean
  readonly files: readonly ChangedFile[]
}

/** A directory of the files page's tree: `tree`'s shape, a lone directory folded into its parent. */
export interface FileDir<F = ChangedFile> {
  /** `src/`'s `src`, or `app/controllers` for a folded run; `.` for the root. */
  readonly name: string
  readonly dirs: readonly FileDir<F>[]
  readonly files: readonly { readonly name: string; readonly file: F }[]
}

/**
 * Files as a tree by directory, directories before files, each by name: the files page's, and
 * each concept's in a guide. A directory
 * that holds one directory and nothing else is folded into it, `app/controllers/`, as
 * `tree` folds it, so a deep path does not cost a line per level.
 */
export function fileTree<F extends { readonly path: string }>(files: readonly F[]): FileDir<F> {
  const root: OpenDir<F> = { name: '.', dirs: [], files: [] }
  for (const file of files) {
    const parts = file.path.split('/')
    let dir = root
    for (const part of parts.slice(0, -1)) {
      let next = dir.dirs.find((d) => d.name === part)
      if (next === undefined) {
        next = { name: part, dirs: [], files: [] }
        dir.dirs.push(next)
      }
      dir = next
    }
    dir.files.push({ name: parts.at(-1) ?? file.path, file })
  }
  return foldDir(root, true)
}

interface OpenDir<F> {
  name: string
  dirs: OpenDir<F>[]
  files: { name: string; file: F }[]
}

const byName = (a: { name: string }, b: { name: string }): number => (a.name < b.name ? -1 : 1)

function foldDir<F>(d: OpenDir<F>, top: boolean): FileDir<F> {
  const dirs = d.dirs.toSorted(byName).map((x) => foldDir(x, false))
  const only = dirs[0]
  if (!top && only !== undefined && dirs.length === 1 && d.files.length === 0) {
    return { ...only, name: `${d.name}/${only.name}` }
  }
  return { name: d.name, dirs, files: d.files.toSorted(byName) }
}

export interface View {
  readonly title: string
  /** The commit the record describes: where its diff ends, or a snapshot's. */
  readonly head: string
  /** Null for a page built before records had a header: it still opens, without one. */
  readonly header: Header | null
  readonly questions: readonly string[]
  /** The top page first, then each page's children in its reading order, depth first. */
  readonly pages: readonly Page[]
  /** The top page, and the tree of pages under it. */
  readonly outline: OutlineNode
  /**
   * Whether the outline stands in its column beside the page at desk width. A record with
   * no more than `FEW_PAGES` claim pages under the top page draws none there: the top page's
   * rows already list them, and the tree stays in the `INDEX` menu. A guide of two concepts
   * or more always has it standing: the concepts are one long page, and the outline is the
   * way between them.
   */
  readonly outlineStands: boolean
  /**
   * What a reference to each claim opens (`record/refs.ts`), by the claim's id. A claim not
   * here is one no reference opens.
   */
  readonly refs: ReadonlyMap<string, RefTarget>
  /** The record's terms, in the order `glossary.yaml` lists them; empty without one. */
  readonly glossary: readonly TermView[]
  readonly files: FilesView
}

/** What every page needs to reach: the hunks, and the output. */
interface Build {
  /** `null` when no commit's hunks were given: files list their refs, unread. */
  readonly hunks: ReadonlyMap<string, Hunk> | null
  /** The payload files the flows name, by path. */
  readonly payloads: Payloads
  /** The table files the walkthroughs name, by path. */
  readonly tables: Tables
  /** The data files the tables name, by path. */
  readonly data: DataFiles
  readonly pages: Page[]
  /**
   * Each claim's row and flow, worked out once: a row's preview draws its claim's flow,
   * whose steps are rows with previews of their own, and the page draws the same flow.
   */
  readonly rows: WeakMap<Claim, Row>
  readonly flows: WeakMap<Claim, FlowView | null>
  readonly walks: WeakMap<Claim, WalkView | null>
  /** Whether the record has a `base`, so its guide is of a change and not of a snapshot. */
  readonly diff: boolean
  /** What the diff did to each file; null when it is not known, and for a snapshot. */
  readonly facts: FileFacts | null
  /** The guide's concepts, by claim id, each with its number from 1. Empty without a guide. */
  readonly concepts: ReadonlyMap<string, number>
  /** The claims the guide lists that open in place, by id: none of them has a page. */
  readonly framed: ReadonlySet<string>
  readonly guideRows: WeakMap<Claim, GuideRow>
}

/** The files beside a record the view reads: walkthroughs' tables, and tables' data. */
export interface Attached {
  readonly tables?: Tables | undefined
  readonly data?: DataFiles | undefined
  /** What the diff did to each file, for a caller whose `hunks` are only those named. */
  readonly facts?: FileFacts | undefined
}

/**
 * The view of a checked record, with its hunk refs resolved against `hunks` when given,
 * its flows' payload files read from `payloads`, and its walkthroughs' table files from
 * `tables`, and its tables' data files from `data`. `changed` is every file the diff changed, for a caller whose `hunks` are only
 * those the record names, as a built page's are; left out, the files are the ones `hunks`
 * of the diff touch, a source file being one no diff changed.
 */
export function buildView(
  record: Walkdown,
  hunks: readonly Hunk[] | null,
  payloads: Payloads,
  changed?: readonly string[],
  { tables = {}, data = {}, facts }: Attached = {},
): View {
  const placed = guidePlaces(record)
  const build: Build = {
    diff: record.base !== undefined,
    // Without `changed`, the hunks given are the whole diff, so its files can be counted here.
    facts:
      facts ??
      (hunks !== null && changed === undefined && record.base !== undefined
        ? fileFacts(hunks)
        : null),
    concepts: placed.concepts,
    framed: placed.framed,
    guideRows: new WeakMap(),
    hunks: hunks === null ? null : indexHunks(hunks),
    payloads,
    tables,
    data,
    pages: [],
    rows: new WeakMap(),
    flows: new WeakMap(),
    walks: new WeakMap(),
  }
  buildPage(build, record, {
    kind: 'top',
    level: 0,
    trail: [],
    row: null,
    prev: null,
    next: null,
  })
  return {
    title: record.title,
    head: record.head,
    header: headerOf(record),
    questions: record.questions ?? [],
    pages: build.pages,
    outline: outlineOf(build.pages),
    outlineStands: build.pages.length - 1 > FEW_PAGES || placed.concepts.size > 1,
    refs: refTargets(record, placed),
    glossary: glossaryOf(record, payloads),
    files: filesView(
      record,
      changed ?? hunks?.filter((h) => h.at === undefined).map((h) => h.file),
    ),
  }
}

/*
 * The page reads records it did not check (`embed.ts`), so a record from before the
 * glossary has none, and a term with no aliases may have lost the field.
 */
function glossaryOf(record: Walkdown, payloads: Payloads): TermView[] {
  const entries = record.glossary ?? []
  if (entries.length === 0) return []
  const titles = new Map(everyClaim(record).map(({ claim }) => [claim.id, claim.title]))
  const uses = usesOf(termsOf(entries), proseOf(record, payloads))
  return entries.map((e, i) => ({
    term: e.term,
    aliases: e.aliases ?? [],
    definition: e.definition,
    usedIn: (uses[i] ?? []).map((id) => ({ page: id, title: titles.get(id) ?? id })),
  }))
}

/** Every file changed, or those the record names when `changed` is not known. */
function filesView(record: Walkdown, changed: readonly string[] | undefined): FilesView {
  // A file the guide lists is shown by its concept, whichever lines the guide chose from it.
  const claims = new Map<string, string[]>(
    guideFiles(record).map((g) => [g.file.path, [g.concept]]),
  )
  for (const { claim } of everyClaim(record)) {
    for (const { fields, raw } of hunkRefsOf(claim)) {
      if (fields[2] === 'concepts') continue
      const file = parseHunkRef(raw).file
      const list = claims.get(file) ?? []
      if (!list.includes(claim.id)) list.push(claim.id)
      claims.set(file, list)
    }
  }
  const paths = new Set([...(changed ?? []), ...claims.keys()])
  return {
    complete: changed !== undefined,
    files: [...paths].toSorted().map((path) => ({ path, claims: claims.get(path) ?? [] })),
  }
}

const PR_NUMBER = /\/(?:pull|pulls|merge_requests)\/(\d+)(?:[/?#]|$)/

/** The pull request's number, from its link, or null for a link that carries none. */
export const prNumberOf = (pr: string): string | null => PR_NUMBER.exec(pr)?.[1] ?? null
const GITHUB_PR = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/pull\/\d+/

/*
 * The page reads records it did not check (`embed.ts`), so one built before the header
 * lacks its fields, whatever `Walkdown` says: typed as optional here so the check stays.
 */
type HeaderFields = Pick<Walkdown, 'change' | 'base' | 'prs' | 'before' | 'after'> &
  Partial<Pick<Walkdown, 'slug' | 'head' | 'motivation'>>

/*
 * Built from the prose, with the pull requests an extra: a record written before its pull
 * request has none and still has its why, before and after.
 */
function headerOf(record: HeaderFields): Header | null {
  const { slug, head, motivation, base, before, after } = record
  if (slug === undefined || head === undefined || motivation === undefined) return null
  const prs = record.prs ?? []
  // The commits link to the first GitHub repository a pull request names; nothing else says where they live.
  const repo = prs.map((pr) => GITHUB_PR.exec(pr)?.[1]).find((r) => r !== undefined)
  const link = (sha: string): CommitLink => ({
    sha,
    short: sha.slice(0, 7),
    url: repo === undefined ? null : `https://github.com/${repo}/commit/${sha}`,
  })
  const diff = base !== undefined
  return {
    slug,
    kind: diff ? 'diff' : 'snapshot',
    change: !diff || record.change === undefined ? null : CHANGE_WORD[record.change],
    base: diff ? link(base) : null,
    head: link(head),
    prs: prs.map((url) => {
      const number = prNumberOf(url)
      return { url, label: number === null ? url.replace(/^https?:\/\//, '') : `#${number}` }
    }),
    motivation,
    before: diff ? (before ?? null) : null,
    after: diff ? (after ?? null) : null,
  }
}

const refTarget = (claim: Claim, page: string): RefTarget => ({
  page,
  kind: claim.kind ?? null,
  title: claim.title,
  line: claim.line ?? null,
})

/** Each claim's id, and what a reference to it opens. */
function refTargets(record: Walkdown, placed: GuidePlaces): Map<string, RefTarget> {
  const out = new Map([[record.id, refTarget(record, record.id)]])
  // A concept and a claim the guide opens in place have no page, as a leaf has none: each
  // opens the top page, where it is scrolled to or opened.
  const pageless = (c: Claim): boolean =>
    isLeaf(c) || placed.concepts.has(c.id) || placed.framed.has(c.id)
  const visit = (claim: Claim, page: string): void => {
    for (const child of claim.claims ?? []) {
      const own = pageless(child) ? page : child.id
      out.set(child.id, refTarget(child, own))
      visit(child, own)
    }
  }
  visit(record, record.id)
  return out
}

/**
 * The most claim pages, under the top page, a record may have and still draw no outline
 * beside its pages. #4864's eight, under three sections, read as a list the top page
 * already is; #78's nineteen, three levels deep, need the tree.
 */
export const FEW_PAGES = 10

/**
 * The pages as a tree, from each page's trail. The pages come parent first, each page's
 * children in its reading order, so a child is appended to its parent in that order. A
 * top-page section labels the first child under it; a section none of whose rows has a
 * page labels nothing, since the outline would show a heading over nothing.
 */
function outlineOf(pages: readonly Page[]): OutlineNode {
  const kids = new Map<string, Page[]>()
  for (const p of pages) {
    const parent = p.trail.at(-1)?.page
    if (parent !== undefined) kids.set(parent, [...(kids.get(parent) ?? []), p])
  }
  const nodeOf = (p: Page, section: string | null): OutlineNode => ({
    page: p.id,
    title: p.title,
    section,
    concept: false,
    children: (kids.get(p.id) ?? []).map((c) => nodeOf(c, null)),
  })
  const top = pages[0]
  if (top === undefined) {
    return { page: '', title: '', section: null, concept: false, children: [] }
  }
  const headed = new Map<string, string>()
  let heading: string | null = null
  for (const r of top.rows) {
    heading = top.sections.find((s) => s.first === r.id)?.heading ?? heading
    if (r.opens !== null && heading !== null) {
      headed.set(r.opens, heading)
      heading = null
    }
  }
  // A guide's concepts follow the whole-change claims that have pages, each holding the
  // pages of the claims it lists: those pages' trails name the concept as their parent.
  const concepts = (top.guide?.concepts ?? []).map(
    (c): OutlineNode => ({
      page: c.id,
      title: c.title,
      section: null,
      concept: true,
      children: (kids.get(c.id) ?? []).map((p) => nodeOf(p, null)),
    }),
  )
  return {
    ...nodeOf(top, null),
    children: [
      ...(kids.get(top.id) ?? []).map((c) => nodeOf(c, headed.get(c.id) ?? null)),
      ...concepts,
    ],
  }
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
  return lines.map((raw, i): HunkLine => {
    const text = raw.slice(1)
    const at = from + i
    if (raw.startsWith('+')) return { kind: 'added', at, old: null, new: now++, text }
    if (raw.startsWith('-')) return { kind: 'removed', at, old: old++, new: null, text }
    return { kind: 'context', at, old: old++, new: now++, text }
  })
}

function fold(b: Build, raw: string): FoldedHunk {
  if (b.hunks === null) return { state: 'unread', ref: raw }
  const ref = parseHunkRef(raw)
  const found = resolveRef(b.hunks, ref.id, ref.ranges)
  if (!found.ok) return { state: 'missing', ref: raw, reason: found.reason }
  const { hunk, runs } = found.extract
  return {
    state: 'read',
    ref: raw,
    header: hunk.header,
    runs: runs.map((r) => numbered(hunk, r.from, r.lines)),
    source: hunk.at === undefined ? null : { sha: hunk.at, whole: ref.ranges === null },
  }
}

/** Hunk references, by file in the order first named. */
function filesOf(b: Build, refs: readonly string[]): FileChange[] {
  const byPath = new Map<string, FoldedHunk[]>()
  for (const raw of refs) {
    const path = parseHunkRef(raw).file
    byPath.set(path, [...(byPath.get(path) ?? []), fold(b, raw)])
  }
  return [...byPath].map(([path, hunks]) => ({
    path,
    counts: b.hunks === null ? undefined : countsOf(hunks),
    hunks,
  }))
}

/** Files as a `code` preview draws them: a bar each, with its letters. */
function codePreview(files: readonly FileChange[]): Preview[] {
  if (files.length === 0) return []
  const letters = fileLetters(files.map((f) => f.path))
  return [
    {
      type: 'code',
      files: files.map((f) => ({
        path: f.path,
        letters: letters.get(f.path) ?? '',
        counts: f.counts,
      })),
    },
  ]
}

/**
 * A claim's figures and its code, drawn small, in the order its row's preview draws them.
 * A snippet is code too, so it is drawn as the claim's code is: a bar for each file.
 */
function previewOf(b: Build, claim: Claim): Preview[] {
  const figures = (claim.body ?? []).flatMap((block): Preview[] => {
    if (typeof block === 'string') return []
    if (block.type === 'snippet') return codePreview(filesOf(b, block.code))
    if (block.type === 'walkthrough') {
      const walk = walkView(b, claim)
      return walk === null ? [] : [{ type: 'walkthrough', walk }]
    }
    if (block.type === 'table') return [{ type: 'figure', figure: tableOf(b, block), shown: null }]
    if (block.type === 'atlas') return [{ type: 'atlas', atlas: atlasView(b, claim, block) }]
    // Only the central claim has one, and it has no row.
    if (block.type === 'guide') return []
    if (block.type !== 'flow') return [{ type: 'figure', figure: block, shown: shownOf(block) }]
    const flow = flowView(b, claim)
    return flow === null ? [] : [{ type: 'flow', flow }]
  })
  return previewOrder([...figures, ...codePreview(filesOf(b, claim.code ?? []))])
}

function rowOf(b: Build, claim: Claim): Row {
  const known = b.rows.get(claim)
  if (known !== undefined) return known
  const shows = leafText(claim)
  const concept = b.concepts.get(claim.id) ?? null
  // A concept and a claim the guide opens in place have no page, and so no preview of one.
  const pageless = shows !== undefined || concept !== null || b.framed.has(claim.id)
  const row: Row = {
    id: claim.id,
    kind: claim.kind ?? null,
    context: claim.context ?? [],
    title: claim.title,
    line: claim.line ?? null,
    claims: kindCounts(claim),
    files: new Set((claim.code ?? []).map((r) => parseHunkRef(r).file)).size,
    opens: pageless ? null : claim.id,
    shows: concept === null ? (shows ?? null) : null,
    concept,
    // A leaf has no figure and no code, so nothing to preview.
    preview: pageless ? [] : previewOf(b, claim),
  }
  b.rows.set(claim, row)
  return row
}

/**
 * A claim's flow resolved against its supporting claims, or null without one. A step
 * that names no supporting claim is dropped, and so is a label's claim that is not one:
 * `check` refuses both, and the view is also built from records nothing checked.
 */
function flowView(b: Build, claim: Claim): FlowView | null {
  const known = b.flows.get(claim)
  if (known !== undefined) return known
  const flow = resolveFlow(b, claim)
  b.flows.set(claim, flow)
  return flow
}

function resolveFlow(b: Build, claim: Claim): FlowView | null {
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
    const code = found.flow.code?.[id]
    return [
      {
        id,
        row: c === undefined ? null : rowOf(b, c),
        label:
          typeof step === 'string'
            ? null
            : {
                text: step.label,
                where: step.where ?? null,
                claim: opens?.id ?? null,
                opens: opens === undefined || isLeaf(opens) ? null : opens.id,
              },
        n: n.get(id) ?? null,
        rank: graph.rank.get(id) ?? 0,
        code:
          code === undefined
            ? null
            : {
                // Key lines alone are the whole code, drawn wherever `lines` would be.
                lines: (code.lines ?? code.key ?? []).map((r) => fold(b, r)),
                key: (code.key ?? []).map((r) => fold(b, r)),
              },
      },
    ]
  })
  const lenses = lensViews(b, found.flow, graph, steps)
  return {
    steps,
    hops: graph.hops,
    shape: graph.shape,
    numbered: claims.length,
    spans: graph.spans,
    lenses,
    named: found.flow.lenses !== undefined,
  }
}

/**
 * The flow's lenses, or its one whole-flow lens. Steps a lens names that are not steps are
 * dropped, for a record nothing checked.
 */
function lensViews(b: Build, flow: Flow, graph: FlowGraph, steps: readonly Step[]): LensView[] {
  const order = steps.map((s) => s.id)
  const start = order[0]
  const fan = graph.shape === 'fan'
  const written = flow.lenses ?? [
    { name: null, steps: order, hops: undefined, payload: flow.payload, again: undefined },
  ]
  return written.map((lens): LensView => {
    const named = [...lens.steps, ...(fan && start !== undefined ? [start] : [])]
    const file = lens.payload
    const payload = file === undefined ? undefined : b.payloads[file]
    /*
     * The hops it lists, or with none listed the hops its payload's stages take, or with
     * neither every hop whose two ends it lights. Both ends lit is not enough where a fork
     * rejoins: it lights the side the case never took. The whole flow's lens lights every
     * hop, whatever its payload takes.
     */
    const taken =
      lens.hops ??
      (payload === undefined || flow.lenses === undefined
        ? undefined
        : stageHops(
            payload.stages.map((st) => st.step),
            graph,
            start,
          ).flatMap((h) => h ?? []))
    const lit = lightRoute(graph, order, named, taken)
    return {
      name: lens.name,
      steps: lit.steps,
      hops: lit.hops,
      start: fan ? null : (lit.steps[0] ?? null),
      ends: fan ? [] : lit.ends,
      payload:
        file === undefined || payload === undefined
          ? null
          : payloadView(file, payload, graph, steps),
      again: new Map(Object.entries(lens.again ?? {})),
    }
  })
}

/** A payload file as its column draws it, each stage diffed against the one it came from. */
function payloadView(
  file: string,
  payload: Payloads[string],
  graph: FlowGraph,
  steps: readonly Step[],
): PayloadView {
  const ids = payload.stages.map((st) => st.step)
  const bases = stageBases(ids, graph, steps[0]?.id)
  const input = payload.input?.data
  // A stage that leaves `data` out changed nothing: it carries what it received.
  const data: unknown[] = []
  // The last table on the way to each stage, which a table stage's cells are against.
  const tables: (StageTableFile | undefined)[] = []
  /*
   * A pass is a run of the lens: it goes up by one each time the payload comes round a
   * loop's hop back. Counting a step's own visits instead would put a step first reached
   * after the loop in pass 1, and the column would show its stage before the loop's.
   */
  const passes: number[] = []
  const stages = payload.stages.map((st, k): Stage => {
    const from = bases[k] ?? 'in'
    const before = from === 'in' ? input : data[from]
    data.push(st.data === undefined ? before : st.data)
    const was = from === 'in' ? undefined : tables[from]
    tables.push(st.table ?? was)
    const back =
      from !== 'in' && graph.hops.some((h) => h.back && h.from === ids[from] && h.to === st.step)
    const pass = (from === 'in' ? 1 : (passes[from] ?? 1)) + (back ? 1 : 0)
    passes.push(pass)
    return {
      step: st.step,
      // A fan's readers are unnumbered on the page, so they go by address here too.
      n: graph.shape === 'fan' ? null : (steps.find((s) => s.id === st.step)?.n ?? null),
      pass,
      does: st.does ?? null,
      value: st.value ?? null,
      // A table is the stage's payload, so there is no data beside it to diff or call unchanged.
      diff: st.table === undefined ? diffPayload(before, st.data) : { kind: 'none' },
      table: st.table === undefined ? null : stageTable(st.table, was),
      from,
    }
  })
  return {
    file,
    input:
      payload.input === undefined
        ? null
        : { value: payload.input.value ?? null, diff: diffPayload(undefined, input) },
    stages,
    outcome: payload.outcome ?? null,
  }
}

/** The claims a flow's or a walkthrough's steps and labels name, in reading order. */
const claimsIn = (steps: readonly { row: Row | null; label: StepLabel | null }[]): string[] =>
  steps.flatMap((s) => s.row?.id ?? s.label?.claim ?? [])

function walkView(b: Build, claim: Claim): WalkView | null {
  const known = b.walks.get(claim)
  if (known !== undefined) return known
  const walk = resolveWalk(b, claim)
  b.walks.set(claim, walk)
  return walk
}

/** A claim body's markdown blocks: what a walkthrough step draws under its heading. */
const markdownIn = (claim: Claim | undefined): string[] =>
  (claim?.body ?? []).filter((block) => typeof block === 'string')

/**
 * A claim's walkthrough resolved against its supporting claims and its table, or null without
 * one. Steps, options and addresses that name nothing are dropped: `check` refuses them, and
 * the view is also built from records nothing checked.
 */
function resolveWalk(b: Build, claim: Claim): WalkView | null {
  const found = walkthroughOf(claim)
  if (found === null) return null
  const byId = new Map((claim.claims ?? []).map((c) => [c.id, c]))
  const seen = new Set<string>()
  const known = found.walk.steps.filter((step) => {
    const key = stepKey(step)
    const keep = (typeof step !== 'string' || byId.has(step)) && !seen.has(key)
    seen.add(key)
    return keep
  })
  const walk: Walkthrough = { ...found.walk, steps: known }
  const byKey = new Map(known.map((step) => [stepKey(step), step]))
  const graph = walkGraph(walk)
  const file = walk.table
  const table = file === undefined ? undefined : b.tables[file]
  const keysAt = (address: string): string[] => {
    const at = table === undefined ? null : cellsAt(table, address)
    return at?.ok === true ? at.keys : []
  }
  const claims = graph.order.filter((id) => typeof byKey.get(id) === 'string')
  const n = new Map(claims.map((id, i) => [id, i + 1]))
  const steps = graph.order.flatMap((id): WalkStep[] => {
    const step = byKey.get(id)
    if (step === undefined) return []
    const c = typeof step === 'string' ? byId.get(step) : undefined
    const opens = typeof step === 'string' ? undefined : byId.get(step.claim ?? '')
    // Loops are refused by `check`; unchecked, an option back is not a way forward.
    const options = walk.hops
      .filter((h) => h.from === id && byKey.has(h.to))
      .filter((h) => !graph.hops.some((g) => g.back && g.from === h.from && g.to === h.to))
    const marks = table?.steps?.[id]
    const examples = Object.entries(options.length === 0 ? (table?.examples ?? {}) : {}).flatMap(
      ([key, e]): WalkExample[] => {
        const { from, outcome } = exampleKey(key)
        if (outcome !== id) return []
        return [{ from, input: e.input, values: e.values ?? null, outcome: e.outcome ?? null }]
      },
    )
    return [
      {
        id,
        row: c === undefined ? null : rowOf(b, c),
        label:
          typeof step === 'string'
            ? null
            : {
                text: step.label,
                where: step.where ?? null,
                claim: opens?.id ?? null,
                opens: opens === undefined || isLeaf(opens) ? null : opens.id,
              },
        n: n.get(id) ?? null,
        line: (c ?? opens)?.line ?? null,
        body: markdownIn(c ?? opens),
        code: (walk.code?.[id]?.key ?? []).map((r) => fold(b, r)),
        options: options.map((h) => ({
          to: h.to,
          label: h.label ?? null,
          rule: h.rule ?? null,
          means: h.means ?? null,
          narrows: Object.entries(h.narrows ?? {}).flatMap(([address, text]) =>
            keysAt(address).map((key) => ({ key, text })),
          ),
        })),
        examples,
        reads: (marks?.reads ?? []).flatMap(keysAt),
        writes: (marks?.writes ?? []).flatMap(keysAt),
      },
    ]
  })
  return {
    steps,
    numbered: claims.length,
    table: file === undefined || table === undefined ? null : tableView(file, table),
  }
}

const placeholderOf = (f: { holds: string; range?: string | undefined }): Placeholder =>
  f.range === undefined ? { kind: 'holds', text: f.holds } : { kind: 'range', text: f.range }

function tableView(file: string, table: WalkTable): WalkTableView {
  const field = (f: WalkTable['columns'][number]): WalkField => ({
    name: f.name,
    placeholder: placeholderOf(f),
  })
  return {
    file,
    input: (table.input ?? []).map(field),
    heading: table.heading ?? null,
    columns: table.columns.map((c) => ({
      name: c.name,
      head: c.head ?? c.name,
      ranged: c.range !== undefined,
    })),
    rows: table.rows.map((r) => {
      const has = cellsOf(table, r)
      return {
        name: r.name,
        cells: table.columns.map((c) =>
          has.includes(c.name)
            ? { key: cellKey(r.name, c.name), placeholder: placeholderOf(c) }
            : null,
        ),
      }
    }),
    fields: (table.fields ?? []).map(field),
  }
}

/**
 * Annotations in the order of their lines, whatever order they were written in: a reader
 * goes down the lines, so rows drawn out of that order point up and down them. The sort is
 * stable, so annotations on the same lines keep the order written, and one whose lines do not
 * parse, which nothing draws, goes last rather than moving the reading order of the rest.
 */
function inLineOrder<A extends { readonly lines: number | string }>(written: readonly A[]): A[] {
  const keyed = written.map((n) => ({ n, range: parseRange(String(n.lines)) }))
  keyed.sort((a, b) =>
    a.range === null || b.range === null
      ? Number(a.range === null) - Number(b.range === null)
      : a.range.from - b.range.from || a.range.to - b.range.to,
  )
  return keyed.map((k) => k.n)
}

/**
 * The claims a claim's figures annotate, figure by figure and each in the order of its lines:
 * drawn beside the lines, so not again as rows. Every case's claims count, picked or not.
 * Annotations naming no supporting claim are dropped, for a record nothing checked.
 */
function annotatedIn(claim: Claim): string[] {
  const own = new Set((claim.claims ?? []).map((c) => c.id))
  return annotationSets(claim).flatMap((set) =>
    inLineOrder(set.annotations).flatMap((n) => (own.has(n.claim) ? [n.claim] : [])),
  )
}

/** Annotations as rows beside their lines, tagged by `tagOf`, those naming nothing dropped. */
function annotationsOf(
  b: Build,
  claim: Claim,
  written: readonly { readonly lines: number | string; readonly claim: string }[],
  tagOf: (from: number, to: number) => string | null,
): Annotation[] {
  const byId = new Map((claim.claims ?? []).map((c) => [c.id, c]))
  return inLineOrder(written).flatMap((annotation): Annotation[] => {
    const c = byId.get(annotation.claim)
    const range = parseRange(String(annotation.lines))
    if (c === undefined || range === null) return []
    return [{ ...range, tag: tagOf(range.from, range.to), row: rowOf(b, c) }]
  })
}

function snippetBlock(
  b: Build,
  claim: Claim,
  snippet: Extract<Figure, { type: 'snippet' }>,
): BodyBlock {
  const code = snippet.code.map((r) => fold(b, r))
  const lines = code.length === 1 ? linesOf(code[0] ?? { state: 'unread', ref: '' }) : []
  const annotations = annotationsOf(b, claim, snippet.annotations ?? [], (from, to) =>
    lineTag(lines.filter((l) => l.at >= from && l.at <= to)),
  )
  return { kind: 'snippet', code, annotations }
}

/** A text's tag: the lines as the text draws them, `L3–5`. */
const textTag = (from: number, to: number): string => (from === to ? `L${from}` : `L${from}–${to}`)

/** A quoted text, where it sits and what it is drawn from, before its claims are resolved. */
interface Quoted {
  readonly src: TextBlock['src']
  readonly where: string
  readonly rows: readonly TextRow[]
  /** Its colour's key within the figure, for one text: `text`, or a case block's `cases.1.0`. */
  readonly part: string
  readonly annotations: readonly TextAnnotation[] | undefined
}

/** A quoted text and the claims beside it. `at` is its figure's place in the body. */
function textBlock(b: Build, claim: Claim, at: number, q: Quoted): TextBlock {
  const diff = q.rows.some((r) => r.kind !== 'context')
  return {
    src: q.src,
    where: q.where,
    text: {
      rows: q.rows,
      diff,
      before: diff ? textKey(claim.id, at, 'before') : null,
      after: textKey(claim.id, at, diff ? 'after' : q.part),
    },
    annotations: annotationsOf(b, claim, q.annotations ?? [], textTag),
  }
}

/**
 * An excerpt the page draws as an annotated text: one with a language, annotations, or a
 * before and an after. A plain one, or one with its whitespace shown, stays a figure, drawn
 * as it always was. Null for one that stays a figure.
 */
function excerptBlock(b: Build, claim: Claim, at: number, e: Excerpt): BodyBlock | null {
  const pair = e.text === undefined
  if (e.whitespace === 'shown' || (!pair && e.lang === undefined && e.annotations === undefined)) {
    return null
  }
  return {
    kind: 'excerpt',
    block: textBlock(b, claim, at, {
      src: e.src,
      where: e.where,
      rows: excerptRows(e),
      part: 'text',
      annotations: e.annotations,
    }),
    how: e.how ?? null,
  }
}

function casesBlock(
  b: Build,
  claim: Claim,
  at: number,
  f: Extract<Figure, { type: 'cases' }>,
): BodyBlock {
  return {
    kind: 'cases',
    cases: f.cases.map((c, i) => ({
      name: c.name,
      blocks: c.blocks.map((t, k) =>
        textBlock(b, claim, at, {
          src: t.src,
          where: t.where,
          rows: plainRows(t.text),
          part: `cases.${i}.${k}`,
          annotations: t.annotations,
        }),
      ),
    })),
    how: f.how ?? null,
  }
}

const NUMBER_WORDS = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']

/** `all three`: the lens that faces every other option at once, counted as a reader would. */
const allOf = (n: number): string => (n === 2 ? 'both' : `all ${NUMBER_WORDS[n] ?? String(n)}`)

/** What a shared row says in place of a verdict, as the page and `read` both write it. */
export const sameWords = (c: CompareView): string =>
  c.others.length > 1 ? 'same for every option' : 'same on both sides'

export function compareView(f: Extract<Figure, { type: 'compare' }>): CompareView {
  const decision = f.options.some((o) => o.chosen === true)
  const at = Math.max(
    0,
    f.options.findIndex((o) => o.chosen === true),
  )
  const left = f.options[at]
  const others = f.options.filter((_, i) => i !== at)
  const answer = (a: (typeof f.aspects)[number], i: number): CompareAnswer => {
    const option = f.options[i]
    const cell = a.cells[i]
    return {
      option: option?.name ?? '',
      verdict: cell?.verdict ?? '',
      mark: cell?.mark ?? null,
      explanation: cell?.explanation ?? null,
      fails: decision && option?.fails === a.name,
    }
  }
  return {
    heading: f.heading ?? null,
    decision,
    left: left?.name ?? '',
    others: others.map((o) => ({ name: o.name, because: decision ? (o.because ?? null) : null })),
    rows: f.aspects.map((a) => ({
      name: a.name,
      left: answer(a, at),
      others: f.options.flatMap((_, i) => (i === at ? [] : [answer(a, i)])),
    })),
    shared: f.shared ?? [],
    cost: decision ? (f.cost ?? null) : null,
    lenses: others.length > 1 ? [allOf(others.length), ...others.map((o) => o.name)] : [],
  }
}

/**
 * The first paragraph of a markdown block: up to its first blank line outside a fence. A
 * paragraph is what the card has room for, and the page holds the rest.
 */
function firstParagraph(markdown: string): string {
  const lines = markdown.trim().split('\n')
  const end = lines.findIndex((l) => l.trim() === '')
  return (end < 0 ? lines : lines.slice(0, end)).join('\n')
}

/**
 * An atlas with its entries resolved against the claim's supporting claims. An entry naming
 * none is dropped, and so is a second naming the same claim: `check` refuses both, and the
 * view is also built from records nothing checked.
 */
function atlasView(b: Build, claim: Claim, f: Extract<Figure, { type: 'atlas' }>): AtlasView {
  const byId = new Map((claim.claims ?? []).map((c) => [c.id, c]))
  const attributes = f.attributes ?? []
  const seen = new Set<string>()
  const entries = f.entries.flatMap((entry): AtlasEntry[] => {
    const c = byId.get(entry.claim)
    if (c === undefined || seen.has(entry.claim)) return []
    seen.add(entry.claim)
    const leaf = leafText(c)
    const opening = c.body?.[0]
    return [
      {
        row: rowOf(b, c),
        group: entry.group ?? null,
        values: attributes.map((name) => ({ name, value: entry.values?.[name] ?? null })),
        about:
          leaf !== undefined ? leaf : typeof opening === 'string' ? firstParagraph(opening) : null,
        files: [...new Set((c.code ?? []).map((r) => parseHunkRef(r).file))],
        excerpt: entry.excerpt === undefined ? null : fold(b, entry.excerpt),
      },
    ]
  })
  return { heading: f.heading ?? null, attributes, entries }
}

function sketchBlock(
  b: Build,
  claim: Claim,
  at: number,
  f: Extract<Figure, { type: 'sketch' }>,
): BodyBlock {
  const block = textBlock(b, claim, at, {
    src: null,
    where: f.outlines,
    rows: plainRows(f.text),
    part: 'text',
    annotations: f.annotations,
  })
  const byId = new Map((claim.claims ?? []).map((c) => [c.id, c]))
  return {
    kind: 'sketch',
    block,
    links: block.annotations.map((n) => byId.get(n.row.id)?.code ?? []),
  }
}

/** A table, with a data file's headings and rows read into it, as its thumbnail draws it. */
function tableOf(b: Build, table: Table): Table {
  const data = table.data === undefined ? undefined : b.data[table.data]
  return data === undefined
    ? table
    : { ...table, columns: Array.from(data.columns), rows: data.rows.map((r) => Array.from(r)) }
}

/** A number written to `places` decimals, so a column's points line up; anything else as written. */
export function setCell(cell: string, numeric: boolean, places: number): string {
  const n = Number(cell)
  return numeric && cell.trim() !== '' && Number.isFinite(n) && !/[eE]/.test(cell)
    ? n.toFixed(places)
    : cell
}

/** A table read from its data file, or null for one written out, or whose file is not here. */
function dataView(b: Build, table: Table): DataView | null {
  const file = table.data
  const data: DataTable | undefined = file === undefined ? undefined : b.data[file]
  if (file === undefined || data === undefined) return null
  const columns = data.columns.map((name, i) => ({ name, numeric: isNumeric(data, i) }))
  const places = columns.map((_, i) => placesOf(data, i))
  const chart = table.chart
  const series = (chart?.series ?? [])
    .map((name) => data.columns.indexOf(name))
    .filter((i) => i >= 0)
  return {
    file,
    note: table.note ?? '',
    columns,
    rows: data.rows.map((r) =>
      columns.map((c, i) => setCell(r[i] ?? '', c.numeric, places[i] ?? 0)),
    ),
    values: data.rows.map((r) =>
      columns.map((_, i) => {
        const cell = (r[i] ?? '').trim()
        const n = Number(cell)
        return cell === '' || !Number.isFinite(n) ? null : n
      }),
    ),
    chart:
      chart === undefined || series.length === 0
        ? null
        : { kind: chart.kind, series, scale: chart.scale ?? 'linear' },
    caption: table.caption ?? null,
  }
}

function shownOf(figure: Picture | Drawn): readonly ShownText[] | null {
  if (figure.type === 'excerpt' && figure.whitespace === 'shown') {
    return [showText(figure.text ?? '')]
  }
  if (figure.type === 'before-after' && figure.whitespace === 'shown') {
    return showPair(figure.before.text, figure.after.text)
  }
  return null
}

const link = (c: Claim | undefined): Link | null =>
  c === undefined ? null : { page: c.id, title: c.title }

/** Where a page sits: what it is, how deep, and what is above it. */
interface At {
  readonly kind: PageKind
  readonly level: number
  readonly trail: readonly Link[]
  readonly row: Row | null
  readonly prev: Link | null
  readonly next: Link | null
}

/** What a claim's page draws that is its own: its flow and walkthrough, body, rows and files. */
interface Content {
  readonly flow: FlowView | null
  readonly walk: WalkView | null
  /** The claims its figures draw, once each, in the order the page draws them. */
  readonly drawn: readonly string[]
  readonly body: readonly BodyBlock[]
}

/** A claim's body as a page draws it. A guide is not a body block: the page draws it last. */
function contentOf(b: Build, claim: Claim): Content {
  const own = new Set((claim.claims ?? []).map((c) => c.id))
  const flow = flowView(b, claim)
  const walk = walkView(b, claim)
  // Once each: a claim `check` would refuse for being drawn twice still has one page.
  const drawn = [
    ...new Set([
      ...claimsIn(flow?.steps ?? []),
      ...claimsIn(walk?.steps ?? []),
      ...annotatedIn(claim),
      ...atlasClaims(claim).filter((id) => own.has(id)),
    ]),
  ]
  const body = (claim.body ?? []).flatMap((block, n): BodyBlock[] => {
    if (typeof block === 'string') return [{ kind: 'markdown', text: block }]
    if (block.type === 'guide') return []
    if (block.type === 'snippet') return [snippetBlock(b, claim, block)]
    if (block.type === 'cases') return [casesBlock(b, claim, n, block)]
    if (block.type === 'sketch') return [sketchBlock(b, claim, n, block)]
    if (block.type === 'compare') return [{ kind: 'compare', compare: compareView(block) }]
    if (block.type === 'atlas') return [{ kind: 'atlas', atlas: atlasView(b, claim, block) }]
    if (block.type === 'excerpt') {
      const text = excerptBlock(b, claim, n, block)
      if (text !== null) return [text]
    }
    if (block.type === 'table') {
      const data = dataView(b, block)
      if (data !== null) return [{ kind: 'data', data }]
    }
    // A second one is refused by `check`; unchecked, every walkthrough block draws the first.
    if (block.type === 'walkthrough') {
      return [{ kind: 'walkthrough', walk: walk ?? { steps: [], numbered: 0, table: null } }]
    }
    if (block.type !== 'flow') {
      const colour: readonly [string, string] | null =
        block.type === 'before-after' && block.lang !== undefined
          ? [textKey(claim.id, n, 'before'), textKey(claim.id, n, 'after')]
          : null
      return [{ kind: 'figure', figure: block, shown: shownOf(block), colour }]
    }
    // A second flow is refused by `check`; unchecked, every flow block draws the first.
    return [
      {
        kind: 'flow',
        flow: flow ?? {
          steps: [],
          hops: [],
          shape: 'rail',
          numbered: 0,
          spans: [],
          lenses: [],
          named: false,
        },
      },
    ]
  })
  return { flow, walk, drawn, body }
}

function buildPage(b: Build, claim: Claim, at: At): void {
  const { flow, walk, drawn, body } = contentOf(b, claim)
  // A guide is the top page's alone: its concepts are not rows, and it draws the rest itself.
  const found = at.kind === 'top' ? guideOf(claim) : null
  const outside = (claim.claims ?? []).filter(
    (c) => !drawn.includes(c.id) && !(found !== null && b.concepts.has(c.id)),
  )
  const guide = found === null ? null : guideView(b, claim, found.guide, flow, outside)
  const rows = guide === null ? outside.map((c) => rowOf(b, c)) : []

  b.pages.push({
    ...at,
    id: claim.id,
    address: claim.id,
    claimKind: claim.kind ?? null,
    context: claim.context ?? [],
    title: claim.title,
    line: claim.line ?? null,
    body,
    rows,
    sections: sectionsOf(claim, rows),
    flowed: flow !== null,
    walked: walk !== null,
    atlased: atlasClaims(claim).length > 0,
    files: filesOf(b, claim.code ?? []),
    guide,
  })

  const byId = new Map((claim.claims ?? []).map((c) => [c.id, c]))
  const paged = (c: Claim): boolean => !isLeaf(c) && !b.concepts.has(c.id) && !b.framed.has(c.id)
  // The flow's or walkthrough's steps, then the annotations' claims, then the atlases'
  // entries, then the rows: the order the page draws them.
  const reading = [...drawn.flatMap((id) => byId.get(id) ?? []), ...outside].filter(paged)
  const trail = [...at.trail, { page: claim.id, title: claim.title }]
  const under = (children: readonly Claim[], level: number, above: readonly Link[]): void =>
    children.forEach((child, i) =>
      buildPage(b, child, {
        kind: 'claim',
        level,
        trail: above,
        row: rowOf(b, child),
        prev: link(children[i - 1]),
        next: link(children[i + 1]),
      }),
    )
  under(reading, at.level + 1, trail)
  // Then each concept's claims that have pages, a level down: the concept is in their trail,
  // where it leads back to the top page scrolled to it, though it has no page of its own.
  for (const concept of guide?.concepts ?? []) {
    const c = byId.get(concept.id)
    under((c?.claims ?? []).filter(paged), at.level + 2, [
      ...trail,
      { page: concept.id, title: concept.title },
    ])
  }
}

/** Which claims the guide gives no page: its concepts, numbered, and the claims it opens in place. */
interface GuidePlaces {
  readonly concepts: ReadonlyMap<string, number>
  readonly framed: ReadonlySet<string>
}

/**
 * Worked out before any row is built, since a row says whether it opens a page. A concept
 * is one of the central claim's supporting claims, counted once; the claims the guide lists
 * are those under a concept and those of the central claim that no figure of its draws.
 */
function guidePlaces(record: Walkdown): GuidePlaces {
  const found = guideOf(record)
  if (found === null) return { concepts: new Map(), framed: new Set() }
  const own = new Map(record.claims.map((c) => [c.id, c]))
  const concepts = new Map<string, number>()
  for (const { claim } of found.guide.concepts) {
    if (own.has(claim) && !concepts.has(claim)) concepts.set(claim, concepts.size + 1)
  }
  const drawn = new Set(figureClaims(record))
  const listed = record.claims.flatMap((c) =>
    concepts.has(c.id) ? (c.claims ?? []) : drawn.has(c.id) ? [] : [c],
  )
  return { concepts, framed: new Set(listed.filter(opensInPlace).map((c) => c.id)) }
}

/** What a claim's frame is tagged with on its row: its first figure, in a word or two. */
function figureWord(body: readonly BodyBlock[]): string | null {
  const first = body.find((x) => x.kind !== 'markdown')
  if (first === undefined) return null
  if (first.kind === 'snippet') return first.annotations.length > 0 ? 'annotated code' : 'code'
  if (first.kind === 'figure')
    return first.figure.type === 'shift' ? 'before → after' : first.figure.type
  return first.kind === 'data' ? 'table' : first.kind
}

/** A claim as the guide lists it: its row, and what its frame holds if it opens in place. */
function guideRow(b: Build, claim: Claim): GuideRow {
  const known = b.guideRows.get(claim)
  if (known !== undefined) return known
  const body = opensInPlace(claim) ? contentOf(b, claim).body : null
  const row: GuideRow = {
    row: rowOf(b, claim),
    opened:
      body === null
        ? null
        : { body, files: filesOf(b, claim.code ?? []), figure: figureWord(body) },
    inside: body === null ? [] : (claim.claims ?? []).map((c) => c.id),
  }
  b.guideRows.set(claim, row)
  return row
}

/** A hunk's lines the new file keeps: what the file is as long as, past the hunk's start. */
const newLines = (h: Hunk): number => h.lines.filter((l) => !l.startsWith('-')).length

/**
 * The chosen lines of a guide's file as the runs an opened file draws, each with the lines
 * left out before it. Within a hunk those are printed lines; between two hunks they are the
 * rest of the first, the file's lines the diff never touched, counted in the new file's
 * numbers, and the start of the second. A reference that does not resolve is left out:
 * `check` refuses it, and the view is also built from records nothing checked.
 */
function fileParts(hunks: ReadonlyMap<string, Hunk>, refs: readonly string[]): FilePart[] {
  const runs = refs.flatMap((raw) => {
    const ref = parseHunkRef(raw)
    const found = resolveRef(hunks, ref.id, ref.ranges)
    if (!found.ok) return []
    const { hunk } = found.extract
    return found.extract.runs.flatMap((r) =>
      r.lines.length === 0 ? [] : [{ hunk, lines: numbered(hunk, r.from, r.lines) }],
    )
  })
  return runs.map((run, i) => {
    const before = runs[i - 1]
    const from = (run.lines[0]?.at ?? 1) - 1
    if (before === undefined) return { hunk: run.hunk.id, lines: run.lines, gap: null }
    const kept = before.lines.at(-1)?.at ?? 0
    const gap =
      before.hunk === run.hunk
        ? from - kept
        : before.hunk.lines.length -
          kept +
          Math.max(0, run.hunk.newStart - (before.hunk.newStart + newLines(before.hunk))) +
          from
    return { hunk: run.hunk.id, lines: run.lines, gap }
  })
}

function guideFile(b: Build, file: Guide['concepts'][number]['files'][number]): GuideFile {
  const whole = file.lines === undefined
  const fact = b.diff ? (b.facts?.[file.path] ?? null) : null
  const base = { path: file.path, says: file.says, whole, status: fact?.status ?? null }
  const counts = fact === null ? null : { added: fact.added, removed: fact.removed }
  if (b.hunks === null) {
    return { ...base, counts, refs: file.lines ?? [], parts: null, shown: null, total: null }
  }
  // With no lines chosen: every hunk of the file in the diff's order, or a snapshot's file.
  const every = b.diff
    ? [...b.hunks.values()]
        .filter((h) => h.file === file.path && h.at === undefined)
        .toSorted((x, y) => x.index - y.index)
        .map((h) => h.id)
    : [file.path]
  const refs = file.lines ?? every
  const parts = fileParts(b.hunks, refs)
  const lines = parts.flatMap((p) => p.lines)
  return {
    ...base,
    counts,
    refs,
    parts,
    shown: b.diff ? lines.filter((l) => l.kind !== 'context').length : lines.length,
    total: b.diff
      ? counts === null
        ? null
        : counts.added + counts.removed
      : (b.hunks.get(file.path)?.lines.length ?? null),
  }
}

const sum = (ns: readonly number[]): number => ns.reduce((a, n) => a + n, 0)

function guideView(
  b: Build,
  claim: Claim,
  guide: Guide,
  flow: FlowView | null,
  outside: readonly Claim[],
): GuideView {
  const byId = new Map((claim.claims ?? []).map((c) => [c.id, c]))
  // A fan's readers are unnumbered on the page, so a concept among them carries no number.
  const steps = new Map(
    flow === null || flow.shape === 'fan'
      ? []
      : flow.steps.flatMap((s) => (s.row === null || s.n === null ? [] : [[s.row.id, s.n]])),
  )
  const listed = new Set<string>()
  const concepts = guide.concepts.flatMap((written): GuideConcept[] => {
    const c = byId.get(written.claim)
    const n = b.concepts.get(written.claim)
    if (c === undefined || n === undefined || listed.has(c.id)) return []
    listed.add(c.id)
    const files = written.files.map((f) => guideFile(b, f))
    const counted = files.flatMap((f) => f.counts ?? [])
    return [
      {
        id: c.id,
        n,
        title: c.title,
        line: c.line ?? null,
        step: steps.get(c.id) ?? null,
        rows: (c.claims ?? []).map((x) => guideRow(b, x)),
        files,
        tree: fileTree(files),
        counts:
          counted.length === 0
            ? null
            : {
                added: sum(counted.map((x) => x.added)),
                removed: sum(counted.map((x) => x.removed)),
              },
      },
    ]
  })
  const files = concepts.flatMap((c) => c.files)
  const read = files.every((f) => f.shown !== null && f.total !== null)
  const facts = b.diff && b.facts !== null ? Object.values(b.facts) : null
  const totals: GuideTotals = b.diff
    ? {
        kind: 'change',
        files: facts?.length ?? files.length,
        added: facts === null ? null : sum(facts.map((f) => f.added)),
        removed: facts === null ? null : sum(facts.map((f) => f.removed)),
      }
    : {
        kind: 'snapshot',
        files: files.length,
        chosen: read ? sum(files.map((f) => f.shown ?? 0)) : null,
        total: read ? sum(files.map((f) => f.total ?? 0)) : null,
      }
  const statuses = files.flatMap((f) => f.status ?? [])
  const count = (status: FileFact['status']): number => statuses.filter((x) => x === status).length
  // Every claim under the central claim but the concepts themselves: the whole-change
  // claims and what is under them, then each concept's, in the order the guide draws them.
  const ideas: GuideIdea[] = []
  const gather = (c: Claim, concept: number | null): void => {
    ideas.push({ ...guideRow(b, c), concept })
    for (const child of c.claims ?? []) gather(child, concept)
  }
  for (const c of claim.claims ?? []) if (!b.concepts.has(c.id)) gather(c, null)
  for (const concept of concepts) {
    for (const c of byId.get(concept.id)?.claims ?? []) gather(c, concept.n)
  }
  return {
    diff: b.diff,
    whole: outside.map((c) => guideRow(b, c)),
    concepts,
    listed: files.length,
    totals,
    tally:
      statuses.length === 0
        ? null
        : { added: count('added'), modified: count('modified'), deleted: count('deleted') },
    ideas,
  }
}

/**
 * Each section marker as the heading over the first row it holds: a marker holds the claims
 * listed from it to the next, and those drawn in the body are not rows. One holding no row
 * is refused by `check`, and dropped here for a record nothing checked.
 */
function sectionsOf(claim: Claim, rows: readonly Row[]): SectionView[] {
  const claims = claim.claims ?? []
  const marks = claim.sections ?? []
  const isRow = new Set(rows.map((r) => r.id))
  return marks.flatMap((mark, k) => {
    const first = claims
      .slice(mark.at, marks[k + 1]?.at ?? claims.length)
      .find((c) => isRow.has(c.id))
    return first === undefined ? [] : [{ heading: mark.heading, first: first.id }]
  })
}
