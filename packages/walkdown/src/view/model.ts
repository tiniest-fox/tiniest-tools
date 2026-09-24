import type { Block, Headline, Item, Note, NoteKind, Walkdown } from '../record/schema.ts'
import { NOTE_KINDS } from '../record/schema.ts'
import type { HunkRef } from '../record/walk.ts'
import { descendants, hasGrandchildren, hunkRefsOf, parseHunkRef } from '../record/walk.ts'

/*
 * The view model: record → screens → rows. `read` prints it and the renderer draws it,
 * so the levels the crit reads are the levels a person clicks through. Nothing here
 * knows what anything looks like; it knows what opens from where.
 *
 * One rule places every element, and it is the same at every depth. The children of an
 * element are treated alike: they are all **cards** when any of them has grandchildren,
 * and all **stages** otherwise.
 *
 *   - a card opens a **page** of its own — a change inside a bundle, a walkthrough beside
 *     two changes, a hop that holds a sub-flow;
 *   - a stage is drawn in place on its parent's page, with its children as one-line
 *     **rows**; a stage with no children has no rows, and its detail is drawn in place;
 *   - a row opens a **popout** over the page: the element's detail, its notes and its
 *     folded hunks, with previous and next through every row on that page.
 *
 * Alike rather than each by its own depth, because a bundle usually mixes depths — a
 * two-level flow beside a flat list — and drawing one child inline between two cards
 * would make the shallow change read as part of the deep one.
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

export interface Row {
  readonly id: string
  readonly title: string
  readonly line: string | null
  readonly here: string | null
  readonly notes: number
  readonly warning: boolean
  readonly files: number
  readonly opens: string
}

export interface Stage {
  readonly id: string
  readonly title: string
  readonly line: string | null
  readonly here: string | null
  readonly blocks: readonly Block[]
  readonly hunks: readonly HunkRef[]
  readonly notes: readonly Note[]
  readonly rows: readonly Row[]
}

export interface Card {
  readonly id: string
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
  readonly kind: ScreenKind
  readonly level: number
  readonly parent: string | null
  readonly title: string
  readonly line: string | null
  readonly here: string | null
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
  | 'here'
> = {
  line: null,
  here: null,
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
  buildScreen(build, record, { id: TOP, kind: 'top', level: 0, parent: null })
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

function cardOf(b: Build, child: Item): Card {
  const inside = [child, ...descendants(child)]
  const within = b.notes.filter((n) => n.on.some((on) => inside.some((i) => i.id === on)))
  return {
    id: child.id,
    title: child.title,
    line: child.line ?? null,
    files: filesOf(inside),
    stages: child.items?.length ?? 0,
    notes: within.length,
    warnings: within.filter((n) => n.kind === 'warning').length,
    opens: pageId(child.id),
  }
}

function rowOf(b: Build, g: Item): Row {
  const on = anchored(b, g.id)
  return {
    id: g.id,
    title: g.title,
    line: g.line ?? null,
    here: g.here ?? null,
    notes: on.length,
    warning: on.some((n) => n.kind === 'warning'),
    files: filesOf([g]),
    opens: popoutId(g.id),
  }
}

function stageOf(b: Build, child: Item): Stage {
  return {
    id: child.id,
    title: child.title,
    line: child.line ?? null,
    here: child.here ?? null,
    blocks: child.detail ?? [],
    hunks: hunkRefsOf(child).map(parseHunkRef),
    notes: anchored(b, child.id),
    rows: (child.items ?? []).map((g) => rowOf(b, g)),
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
  readonly kind: ScreenKind
  readonly level: number
  readonly parent: string | null
}

function buildScreen(b: Build, item: Item, at: At): void {
  const { id, kind, level } = at
  const children = item.items ?? []
  const cards = asCards(item) ? children.map((c) => cardOf(b, c)) : []
  const stages = asCards(item) ? [] : children.map((c) => stageOf(b, c))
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
    here: item.here ?? null,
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
  const rows = stages.flatMap((s) => s.rows)
  leaves.forEach((leaf, i) => {
    const before = rows[i - 1]
    const after = rows[i + 1]
    b.screens.push({
      ...EMPTY,
      id: popoutId(leaf.id),
      kind: 'popout',
      level: level + 1,
      parent: id,
      title: leaf.title,
      line: leaf.line ?? null,
      here: leaf.here ?? null,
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
      buildScreen(b, child, { id: card.opens, kind: 'page', level: level + 1, parent: id })
  }
}
