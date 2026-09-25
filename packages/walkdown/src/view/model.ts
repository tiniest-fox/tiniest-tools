import type { Hunk } from '../git/resolve.ts'
import { indexHunks, resolveRef } from '../git/resolve.ts'
import type {
  Block,
  Figure as FigureBlock,
  Item,
  Note,
  NoteKind,
  Walkdown,
} from '../record/schema.ts'
import { NOTE_KINDS } from '../record/vocabulary.ts'
import { hunkRefsOf, parseHunkRef } from '../record/walk.ts'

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
 * The top page and drawers are the only screens. Pages of an element's own and a notes
 * page per kind were screens `read` printed and the page never drew; a note is drawn
 * where it is anchored, and nothing collects them.
 */

export type ScreenKind = 'top' | 'drawer'

export interface Link {
  readonly screen: string
  readonly title: string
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

/**
 * A figure as it is drawn: text on one side or two, or a table. `read` and the page both
 * branch on `kind`, so a table is never forced into sides.
 */
export type Figure =
  | { readonly kind: 'text'; readonly sides: readonly FigureSide[] }
  | {
      readonly kind: 'table'
      readonly columns: readonly string[]
      readonly rows: readonly (readonly string[])[]
      readonly caption: string | null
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
  readonly blocks: readonly Block[]
  readonly files: readonly FileChange[]
  readonly notes: readonly Note[]
  readonly claims: readonly Claim[]
}

export interface Screen {
  readonly id: string
  /** The element's id; `''` on the top page. */
  readonly address: string
  readonly kind: ScreenKind
  /** 0 on the top page and one more for each drawer opened over it. Unbounded. */
  readonly level: number
  /** What the back action returns to: the surface this one opens from. */
  readonly parent: Link | null
  readonly title: string
  readonly line: string | null
  readonly figure: Figure | null
  /** The element's own detail: the body of a drawer, or prose on the top page. */
  readonly blocks: readonly Block[]
  readonly stages: readonly Stage[]
  readonly files: readonly FileChange[]
  readonly notes: readonly Note[]
  readonly prev: Link | null
  readonly next: Link | null
}

export interface View {
  readonly title: string
  readonly commit: string
  readonly questions: readonly string[]
  /** The top page first, then each surface's drawers, depth first. */
  readonly screens: readonly Screen[]
}

export const TOP = 'top'
export const drawerId = (item: string): string => `drawer:${item}`

/** What every screen needs to reach: the notes, the hunks, and the output. */
interface Build {
  readonly notes: readonly Note[]
  /** `null` when no commit's hunks were given: files list their refs, unread. */
  readonly hunks: ReadonlyMap<string, Hunk> | null
  readonly screens: Screen[]
}

/** The view of a checked record, with its hunk refs resolved against `hunks` when given. */
export function buildView(record: Walkdown, hunks: readonly Hunk[] | null): View {
  const build: Build = {
    notes: record.notes ?? [],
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

/*
 * A figure holding `image` or `hunks` is refused by `check` (`unsupported.ts`), so it
 * never reaches here from a record that checks. Null rather than a throw because the
 * view model is also built from records nothing checked — a specimen, a test.
 */
function figureOf(block: FigureBlock | undefined): Figure | null {
  if (block?.type === 'before-after') {
    return {
      kind: 'text',
      sides: [
        { label: 'before', where: block.before.where, text: block.before.text },
        { label: 'after', where: block.after.where, text: block.after.text },
      ],
    }
  }
  if (block?.type === 'excerpt') {
    return { kind: 'text', sides: [{ label: 'as written', where: block.where, text: block.text }] }
  }
  if (block?.type === 'table') {
    return {
      kind: 'table',
      columns: block.columns,
      rows: block.rows,
      caption: block.caption ?? null,
    }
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
    blocks: item.detail ?? [],
    files: filesOf(b, item),
    notes: anchored(b, item.id),
    claims: (item.items ?? []).map((c) => claimOf(b, c)),
  }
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
  const top = at.kind === 'top'
  const here: Link = { screen: at.id, title: item.title }

  b.screens.push({
    ...at,
    title: item.title,
    line: item.line ?? null,
    figure: figureOf(item.figure),
    blocks: item.detail ?? [],
    stages: children.map((c, i) => stageOf(b, c, { n: i + 1, of: children.length })),
    files: filesOf(b, item),
    notes: [...anchored(b, item.id), ...(top ? b.notes.filter((n) => n.on.length === 0) : [])],
  })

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
