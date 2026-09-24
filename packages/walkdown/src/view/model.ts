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
import type { HunkRef } from '../record/walk.ts'
import { descendants, hasGrandchildren, hunkRefsOf, parseHunkRef } from '../record/walk.ts'

/*
 * The view model: record → screens → claims. `read` prints it and the renderer draws it,
 * so the levels the crit reads are the levels a person clicks through. Nothing here
 * knows what anything looks like; it knows what opens from where.
 *
 * One rule places every element, and it is the same at every depth. The children of an
 * element are treated alike: they are all **cards** when any of them has grandchildren,
 * and all **stages** otherwise.
 *
 *   - a card opens a **page** of its own — a change inside a bundle, a walkthrough beside
 *     two changes, a hop that holds a sub-flow;
 *   - a stage is drawn in place on its parent's page — its title, its line, its figure —
 *     with its children as **claims**; a stage with no children has no claims, and its
 *     detail is drawn in place;
 *   - a claim opens a **popout** over the page: the element's detail, its notes and its
 *     folded hunks, with previous and next through every claim on that page.
 *
 * Alike rather than each by its own depth, because a bundle usually mixes depths — a
 * two-level flow beside a flat list — and drawing one child inline between two cards
 * would make the shallow change read as part of the deep one.
 *
 * Every card, stage and claim has an address worked out from where it sits, never
 * written by the author: `C<n>` for a card, `S<n>` for a stage, a letter for a claim,
 * joined by dots from the top — `C1.S2.a`. Reordering the record moves them, which is
 * the price of there being nothing to author and nothing for `check` to police.
 *
 * A page also opens its own `pages:` and one notes page per kind that has a note anchored
 * inside it. A note anchored inside a card's subtree belongs to that card's page.
 */

export type ScreenKind = 'top' | 'page' | 'popout' | 'own' | 'notes'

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

export interface Claim {
  readonly id: string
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
  readonly address: string
  /** 1-based position among its siblings, and how many there are: "stage 2 of 2". */
  readonly n: number
  readonly of: number
  readonly title: string
  readonly line: string | null
  readonly figure: Figure | null
  readonly blocks: readonly Block[]
  readonly hunks: readonly HunkRef[]
  readonly notes: readonly Note[]
  readonly claims: readonly Claim[]
}

export interface Card {
  readonly id: string
  readonly address: string
  readonly title: string
  readonly line: string | null
  readonly files: number
  readonly stages: number
  readonly notes: number
  readonly warnings: number
  readonly opens: string
}

export interface Screen {
  readonly id: string
  /** A page's is its card's, a popout's its claim's; own and notes pages take their parent's. */
  readonly address: string
  readonly kind: ScreenKind
  readonly level: number
  readonly parent: string | null
  readonly title: string
  readonly line: string | null
  readonly figure: Figure | null
  readonly headline: Headline | null
  readonly exposes: readonly ExposesLink[]
  /** The element's own detail: the lead of a page, the body of a popout or own page. */
  readonly blocks: readonly Block[]
  readonly cards: readonly Card[]
  readonly stages: readonly Stage[]
  readonly hunks: readonly HunkRef[]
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
  /** The top page first, then every screen in reading order: a page, its popouts, its pages. */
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
export const popoutId = (item: string): string => `popout:${item}`
export const pageId = (item: string): string => `page:${item}`
export const ownId = (item: string, page: string): string => `own:${item}:${page}`
export const notesId = (item: string, kind: NoteKind): string => `notes:${item}:${kind}`

const EMPTY: Pick<
  Screen,
  | 'headline'
  | 'exposes'
  | 'cards'
  | 'stages'
  | 'hunks'
  | 'notes'
  | 'pages'
  | 'prev'
  | 'next'
  | 'line'
  | 'figure'
> = {
  line: null,
  figure: null,
  headline: null,
  exposes: [],
  cards: [],
  stages: [],
  hunks: [],
  notes: [],
  pages: [],
  prev: null,
  next: null,
}

const filesOf = (items: readonly Item[]): number =>
  new Set(items.flatMap(hunkRefsOf).map((r) => parseHunkRef(r).file)).size

const asCards = (item: Item): boolean => (item.items ?? []).some(hasGrandchildren)

/** What every screen needs to reach: the notes, where each element opens, and the output. */
interface Build {
  readonly notes: readonly Note[]
  readonly screenOf: ReadonlyMap<string, string>
  readonly titleOf: ReadonlyMap<string, string>
  readonly screens: Screen[]
}

/**
 * Where each element is reached, worked out before any screen is built, because an
 * `exposes` row on the top page may open a popout three screens down.
 */
function place(item: Item, screen: string, into: Map<string, string>): void {
  const cards = asCards(item)
  for (const child of item.items ?? []) {
    if (cards) {
      into.set(child.id, pageId(child.id))
      place(child, pageId(child.id), into)
    } else {
      into.set(child.id, screen)
      for (const g of child.items ?? []) into.set(g.id, popoutId(g.id))
    }
  }
}

export function buildView(record: Walkdown): View {
  const screenOf = new Map<string, string>([[record.id, TOP]])
  place(record, TOP, screenOf)
  const build: Build = {
    notes: record.notes ?? [],
    screenOf,
    titleOf: new Map([record, ...descendants(record)].map((i) => [i.id, i.title])),
    screens: [],
  }
  buildScreen(build, record, { id: TOP, address: '', kind: 'top', level: 0, parent: null })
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

/** `C1` under the top page, `C1.S2` under a card: each part joined from the top. */
const join = (prefix: string, part: string): string => (prefix === '' ? part : `${prefix}.${part}`)

/** a, b, … z, then aa, ab — a claim's part of its address. */
function letter(i: number): string {
  const rest = Math.floor(i / 26)
  return `${rest === 0 ? '' : letter(rest - 1)}${String.fromCodePoint(97 + (i % 26))}`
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

function cardOf(b: Build, child: Item, address: string): Card {
  const inside = [child, ...descendants(child)]
  const within = b.notes.filter((n) => n.on.some((on) => inside.some((i) => i.id === on)))
  return {
    id: child.id,
    address,
    title: child.title,
    line: child.line ?? null,
    files: filesOf(inside),
    stages: child.items?.length ?? 0,
    notes: within.length,
    warnings: within.filter((n) => n.kind === 'warning').length,
    opens: pageId(child.id),
  }
}

function claimOf(b: Build, g: Item, address: string): Claim {
  const on = anchored(b, g.id)
  return {
    id: g.id,
    address,
    title: g.title,
    line: g.line ?? null,
    notes: NOTE_KINDS.map((kind) => ({
      kind,
      count: on.filter((n) => n.kind === kind).length,
    })).filter((c) => c.count > 0),
    files: filesOf([g]),
    opens: popoutId(g.id),
  }
}

function stageOf(b: Build, child: Item, address: string, at: { n: number; of: number }): Stage {
  return {
    id: child.id,
    address,
    ...at,
    title: child.title,
    line: child.line ?? null,
    figure: figureOf(child.figure),
    blocks: child.detail ?? [],
    hunks: hunkRefsOf(child).map(parseHunkRef),
    notes: anchored(b, child.id),
    claims: (child.items ?? []).map((g, i) => claimOf(b, g, join(address, letter(i)))),
  }
}

/**
 * The notes a page collects: anchored to the element itself or to anything under it that
 * does not sit inside a card, plus record-wide notes (`on: []`) at the top.
 */
function collected(b: Build, item: Item, cards: readonly Card[], top: boolean): Note[] {
  const inCards = new Set(
    (item.items ?? [])
      .filter((c) => cards.some((card) => card.id === c.id))
      .flatMap((c) => [c, ...descendants(c)].map((x) => x.id)),
  )
  const own = new Set([item, ...descendants(item)].map((i) => i.id).filter((i) => !inCards.has(i)))
  return b.notes.filter((n) => n.on.some((on) => own.has(on)) || (top && n.on.length === 0))
}

/** Where a screen sits: its id, what it is, how deep, and what it opens from. */
interface At {
  readonly id: string
  /** The screen's own address, which its cards and stages extend: `''` at the top. */
  readonly address: string
  readonly kind: ScreenKind
  readonly level: number
  readonly parent: string | null
}

function buildScreen(b: Build, item: Item, at: At): void {
  const { id, address, kind, level } = at
  const children = item.items ?? []
  const of = children.length
  const cards = asCards(item)
    ? children.map((c, i) => cardOf(b, c, join(address, `C${i + 1}`)))
    : []
  const stages = asCards(item)
    ? []
    : children.map((c, i) => stageOf(b, c, join(address, `S${i + 1}`), { n: i + 1, of }))
  const top = kind === 'top'

  const notes = collected(b, item, cards, top)
  const kindsHere = NOTE_KINDS.filter((k) => notes.some((n) => n.kind === k))
  const pages: Link[] = [
    ...(item.pages ?? []).map((p) => ({ screen: ownId(item.id, p.id), title: p.title })),
    ...kindsHere.map((k) => ({ screen: notesId(item.id, k), title: KIND_TITLE[k] })),
  ]

  b.screens.push({
    ...EMPTY,
    ...at,
    title: item.title,
    line: item.line ?? null,
    figure: figureOf(item.figure),
    headline: item.headline ?? null,
    exposes: exposesOf(b, item),
    blocks: item.detail ?? [],
    cards,
    stages,
    hunks: hunkRefsOf(item).map(parseHunkRef),
    notes: [...anchored(b, item.id), ...(top ? b.notes.filter((n) => n.on.length === 0) : [])],
    pages,
  })

  const leaves = stages.flatMap((_, i) => children[i]?.items ?? [])
  const claims = stages.flatMap((s) => s.claims)
  leaves.forEach((leaf, i) => {
    const before = claims[i - 1]
    const after = claims[i + 1]
    b.screens.push({
      ...EMPTY,
      id: popoutId(leaf.id),
      address: claims[i]?.address ?? address,
      kind: 'popout',
      level: level + 1,
      parent: id,
      title: leaf.title,
      line: leaf.line ?? null,
      figure: figureOf(leaf.figure),
      blocks: leaf.detail ?? [],
      hunks: hunkRefsOf(leaf).map(parseHunkRef),
      notes: anchored(b, leaf.id),
      prev: before === undefined ? null : { screen: before.opens, title: before.title },
      next: after === undefined ? null : { screen: after.opens, title: after.title },
    })
  })

  for (const page of item.pages ?? []) {
    b.screens.push({
      ...EMPTY,
      id: ownId(item.id, page.id),
      address,
      kind: 'own',
      level: level + 1,
      parent: id,
      title: page.title,
      blocks: page.blocks,
    })
  }
  for (const k of kindsHere) {
    b.screens.push({
      ...EMPTY,
      id: notesId(item.id, k),
      address,
      kind: 'notes',
      level: level + 1,
      parent: id,
      title: KIND_TITLE[k],
      blocks: [],
      notes: notes.filter((n) => n.kind === k),
    })
  }
  for (const card of cards) {
    const child = children.find((c) => c.id === card.id)
    if (child !== undefined)
      buildScreen(b, child, {
        id: card.opens,
        address: card.address,
        kind: 'page',
        level: level + 1,
        parent: id,
      })
  }
}
