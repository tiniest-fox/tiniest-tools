import type { Hunk } from '../git/resolve.ts'
import { indexHunks, resolveRef } from '../git/resolve.ts'
import type {
  Block,
  Figure as FigureBlock,
  Headline,
  Item,
  Note,
  NoteKind,
  Walkdown,
} from '../record/schema.ts'
import { NOTE_KINDS } from '../record/schema.ts'
import { descendants, hasChildren, hunkRefsOf, parseHunkRef } from '../record/walk.ts'

/*
 * The view model: record → screens → stages → claims. `read` prints it and the renderer
 * draws it, so the levels the crit reads are the levels a person clicks through. Nothing
 * here knows what anything looks like; it knows what opens from where.
 *
 * One rule lays out every level, at any depth. A **surface** — the top page, or a
 * drawer — draws its element's children in place as **stages**: title, line, figure.
 * Each stage lists its own children as **claims**, and a claim opens a **drawer** for
 * its element, which is a surface one level down and does the same again. A drawer
 * whose element has no children is only its own detail, notes and files.
 *
 * The rule used to depend on depth: siblings became cards opening pages of their own
 * when any of them had grandchildren. That made a shallow change beside a deep one read
 * differently from the same change alone, and gave `read` and the page two kinds of
 * opened screen that differed only in name. One rule has neither problem.
 *
 * A stage or claim is addressed by its element's `id`, which the author wrote, is
 * unique, and survives reordering. A drawer is `drawer:<id>` and carries a link to the
 * surface it opens from, for the back action.
 *
 * A surface whose element has children also opens one notes page per kind, collecting
 * the notes anchored anywhere under it except under a claim with children of its own:
 * that claim's drawer collects those. Every element's `pages:` open over the surface it
 * is drawn on.
 */

export type ScreenKind = 'top' | 'drawer' | 'own' | 'notes'

export interface Link {
  readonly screen: string
  readonly title: string
}

export interface ExposesLink {
  readonly group: string
  readonly where: string | null
  readonly what: string
  readonly none: boolean
  readonly opens: Link | null
}

/**
 * One side of a figure, drawn as the record holds it. An excerpt is a figure with one
 * side, labelled `as written`.
 */
export interface FigureSide {
  readonly label: 'before' | 'after' | 'as written'
  /** Where the text came from, drawn under the label. */
  readonly where: string
  readonly text: string
}

export interface Figure {
  readonly sides: readonly FigureSide[]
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

/** The hunks an element folds at its foot, gathered by file. */
export interface FileChange {
  readonly path: string
  /** Over the lines shown, so a slice counts only what it keeps. Undefined without hunks. */
  readonly counts: { readonly added: number; readonly removed: number } | undefined
  readonly hunks: readonly FoldedHunk[]
}

export interface Claim {
  readonly id: string
  /** The element's id. */
  readonly address: string
  readonly title: string
  readonly line: string | null
  /** In `NOTE_KINDS` order, so a claim's evidence line always reads the same way round. */
  readonly notes: readonly NoteCount[]
  /** Distinct files the claim's hunks touch. */
  readonly files: number
  readonly opens: string
}

export interface Stage {
  readonly id: string
  /** The element's id. */
  readonly address: string
  /** 1-based position among its siblings, and how many there are: "stage 2 of 2". */
  readonly n: number
  readonly of: number
  readonly title: string
  readonly line: string | null
  readonly figure: Figure | null
  readonly headline: Headline | null
  readonly exposes: readonly ExposesLink[]
  readonly blocks: readonly Block[]
  readonly files: readonly FileChange[]
  readonly notes: readonly Note[]
  readonly claims: readonly Claim[]
  /** The element's own pages, opened over the surface it is drawn on. */
  readonly pages: readonly Link[]
}

export interface Screen {
  readonly id: string
  /** The element's id; `''` on the top page. Own and notes pages take their element's. */
  readonly address: string
  readonly kind: ScreenKind
  /** 0 on the top page and one more for each drawer or page opened over it. Unbounded. */
  readonly level: number
  /** What the back action returns to: the surface this one opens from. */
  readonly parent: Link | null
  readonly title: string
  readonly line: string | null
  readonly figure: Figure | null
  readonly headline: Headline | null
  readonly exposes: readonly ExposesLink[]
  /** The element's own detail: the body of a drawer or an own page. */
  readonly blocks: readonly Block[]
  readonly stages: readonly Stage[]
  readonly files: readonly FileChange[]
  readonly notes: readonly Note[]
  /** Own pages and notes pages, opened over this one. */
  readonly pages: readonly Link[]
  readonly prev: Link | null
  readonly next: Link | null
}

export interface View {
  readonly title: string
  readonly commit: string
  readonly questions: readonly string[]
  /** The top page first, then each surface's pages and then its drawers, depth first. */
  readonly screens: readonly Screen[]
}

export const KIND_TITLE: Readonly<Record<NoteKind, string>> = {
  decision: 'What was chosen, and what it gives up',
  drift: 'Where it moved from the plan',
  open: 'What is left unfinished',
  warning: 'What to look out for',
  info: 'Worth knowing',
}

export const TOP = 'top'
export const drawerId = (item: string): string => `drawer:${item}`
export const ownId = (item: string, page: string): string => `own:${item}:${page}`
export const notesId = (item: string, kind: NoteKind): string => `notes:${item}:${kind}`

const EMPTY: Pick<
  Screen,
  | 'line'
  | 'figure'
  | 'headline'
  | 'exposes'
  | 'stages'
  | 'files'
  | 'notes'
  | 'pages'
  | 'prev'
  | 'next'
> = {
  line: null,
  figure: null,
  headline: null,
  exposes: [],
  stages: [],
  files: [],
  notes: [],
  pages: [],
  prev: null,
  next: null,
}

/** What every screen needs to reach: the notes, where each element opens, and the output. */
interface Build {
  readonly notes: readonly Note[]
  readonly screenOf: ReadonlyMap<string, string>
  readonly titleOf: ReadonlyMap<string, string>
  /** `null` when no commit's hunks were given: files list their refs, unread. */
  readonly hunks: ReadonlyMap<string, Hunk> | null
  readonly screens: Screen[]
}

/**
 * Where each element is reached, worked out before any screen is built, because an
 * `exposes` row on the top page may open a drawer several levels down. A stage is
 * reached on the surface that draws it, a claim in its own drawer.
 */
function place(item: Item, screen: string, into: Map<string, string>): void {
  for (const stage of item.items ?? []) {
    into.set(stage.id, screen)
    for (const claim of stage.items ?? []) {
      into.set(claim.id, drawerId(claim.id))
      place(claim, drawerId(claim.id), into)
    }
  }
}

/** The view of a checked record, with its hunk refs resolved against `hunks` when given. */
export function buildView(record: Walkdown, hunks: readonly Hunk[] | null): View {
  const screenOf = new Map<string, string>([[record.id, TOP]])
  place(record, TOP, screenOf)
  const build: Build = {
    notes: record.notes ?? [],
    screenOf,
    titleOf: new Map([record, ...descendants(record)].map((i) => [i.id, i.title])),
    hunks: hunks === null ? null : indexHunks(hunks),
    screens: [],
  }
  buildSurface(build, record, {
    id: TOP,
    address: '',
    kind: 'top',
    level: 0,
    parent: null,
    prev: null,
    next: null,
  })
  return {
    title: record.title,
    commit: record.commit,
    questions: record.questions ?? [],
    screens: build.screens,
  }
}

const anchored = (b: Build, id: string): Note[] => b.notes.filter((n) => n.on.includes(id))

function exposesOf(b: Build, item: Item): ExposesLink[] {
  return (item.exposes ?? []).map((row) => ({
    group: row.group,
    where: row.where ?? null,
    what: row.what,
    none: row.none ?? false,
    opens:
      row.opens === undefined
        ? null
        : {
            screen: b.screenOf.get(row.opens) ?? TOP,
            title: b.titleOf.get(row.opens) ?? row.opens,
          },
  }))
}

/*
 * A figure holding `image` or `hunks` is refused by `check` (`unsupported.ts`), so it
 * never reaches here from a record that checks. Null rather than a throw because the
 * view model is also built from records nothing checked — a specimen, a test.
 */
function figureOf(block: FigureBlock | undefined): Figure | null {
  if (block?.type === 'before-after') {
    return {
      sides: [
        { label: 'before', where: block.before.where, text: block.before.text },
        { label: 'after', where: block.after.where, text: block.after.text },
      ],
    }
  }
  if (block?.type === 'excerpt') {
    return { sides: [{ label: 'as written', where: block.where, text: block.text }] }
  }
  return null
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

/**
 * The hunks folded at an element's foot, by file in the order first named. Hunks named
 * inside `detail` are drawn where they sit, not folded again here.
 */
function filesOf(b: Build, item: Item): FileChange[] {
  const byPath = new Map<string, FoldedHunk[]>()
  for (const raw of item.hunks ?? []) {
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

const fileCount = (item: Item): number =>
  new Set(hunkRefsOf(item).map((r) => parseHunkRef(r).file)).size

const pagesOf = (item: Item): Link[] =>
  (item.pages ?? []).map((p) => ({ screen: ownId(item.id, p.id), title: p.title }))

function claimOf(b: Build, item: Item): Claim {
  const on = anchored(b, item.id)
  return {
    id: item.id,
    address: item.id,
    title: item.title,
    line: item.line ?? null,
    notes: NOTE_KINDS.map((kind) => ({
      kind,
      count: on.filter((n) => n.kind === kind).length,
    })).filter((c) => c.count > 0),
    files: fileCount(item),
    opens: drawerId(item.id),
  }
}

function stageOf(b: Build, item: Item, at: { n: number; of: number }): Stage {
  return {
    id: item.id,
    address: item.id,
    ...at,
    title: item.title,
    line: item.line ?? null,
    figure: figureOf(item.figure),
    headline: item.headline ?? null,
    exposes: exposesOf(b, item),
    blocks: item.detail ?? [],
    files: filesOf(b, item),
    notes: anchored(b, item.id),
    claims: (item.items ?? []).map((c) => claimOf(b, c)),
    pages: pagesOf(item),
  }
}

/**
 * The notes a surface collects: anchored to its element or to anything under it that
 * is not under a claim with children, plus record-wide notes (`on: []`) at the top.
 */
function collected(b: Build, item: Item, top: boolean): Note[] {
  const deeper = new Set(
    (item.items ?? [])
      .flatMap((stage) => stage.items ?? [])
      .filter(hasChildren)
      .flatMap((claim) => [claim, ...descendants(claim)].map((x) => x.id)),
  )
  const own = new Set([item, ...descendants(item)].map((i) => i.id).filter((i) => !deeper.has(i)))
  return b.notes.filter((n) => n.on.some((on) => own.has(on)) || (top && n.on.length === 0))
}

/** Where a surface sits: its id, what it is, how deep, and what it opens from. */
interface At {
  readonly id: string
  readonly address: string
  readonly kind: 'top' | 'drawer'
  readonly level: number
  readonly parent: Link | null
  readonly prev: Link | null
  readonly next: Link | null
}

function buildSurface(b: Build, item: Item, at: At): void {
  const children = item.items ?? []
  const stages = children.map((c, i) => stageOf(b, c, { n: i + 1, of: children.length }))
  const top = at.kind === 'top'
  const here: Link = { screen: at.id, title: item.title }

  // A drawer with no children holds only its own notes, drawn in it; a notes page would
  // repeat them.
  const notes = hasChildren(item) ? collected(b, item, top) : []
  const kindsHere = NOTE_KINDS.filter((k) => notes.some((n) => n.kind === k))
  const owners = [item, ...children]

  b.screens.push({
    ...EMPTY,
    ...at,
    title: item.title,
    line: item.line ?? null,
    figure: figureOf(item.figure),
    headline: item.headline ?? null,
    exposes: exposesOf(b, item),
    blocks: item.detail ?? [],
    stages,
    files: filesOf(b, item),
    notes: [...anchored(b, item.id), ...(top ? b.notes.filter((n) => n.on.length === 0) : [])],
    pages: [
      ...pagesOf(item),
      ...kindsHere.map((k) => ({ screen: notesId(item.id, k), title: KIND_TITLE[k] })),
    ],
  })

  for (const owner of owners) {
    for (const page of owner.pages ?? []) {
      b.screens.push({
        ...EMPTY,
        id: ownId(owner.id, page.id),
        address: owner.id,
        kind: 'own',
        level: at.level + 1,
        parent: here,
        title: page.title,
        blocks: page.blocks,
      })
    }
  }
  for (const k of kindsHere) {
    b.screens.push({
      ...EMPTY,
      id: notesId(item.id, k),
      address: at.address,
      kind: 'notes',
      level: at.level + 1,
      parent: here,
      title: KIND_TITLE[k],
      blocks: [],
      notes: notes.filter((n) => n.kind === k),
    })
  }

  // Previous and next run through every claim on this surface, across its stages.
  const claims = children.flatMap((stage) => stage.items ?? [])
  const link = (c: Item | undefined): Link | null =>
    c === undefined ? null : { screen: drawerId(c.id), title: c.title }
  claims.forEach((claim, i) =>
    buildSurface(b, claim, {
      id: drawerId(claim.id),
      address: claim.id,
      kind: 'drawer',
      level: at.level + 1,
      parent: here,
      prev: link(claims[i - 1]),
      next: link(claims[i + 1]),
    }),
  )
}
