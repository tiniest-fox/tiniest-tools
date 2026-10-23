import { diffArrays } from 'diff'
import type { Runs } from '@tiniestfox/kit/ui/syntax'
import { proseOf, textOf } from './chunks.ts'
import { colourOf, readFile } from './file.ts'
import type { Change, Doc, DocDiff, Part, Prose, Row, Span, Text } from './model.ts'

/*
 * A file's change as a document: the working text against a base, as the diff round chose
 * (`.atelier/2026-10/doc-view/2026-10-22-final/diff-v4.tsx`). Only what changed is drawn, in
 * file order, each under its region heading and its section heading with the prose under
 * both.
 *
 * A line diff of the whole file decides what changed, so no change is missed, a rename
 * included. Each part of the working text is then matched with the part it was in the base —
 * a section by its name, anything else by the lines the two share — and a matched part's
 * heading and prose are cut into chunks against the old ones.
 *
 * Code is drawn as an ordinary diff of the lines as written, comments among them, so a
 * changed body comment shows where it is. A run of constants is never a section of its own:
 * it is a code diff under its region. A section whose code changed and prose did not carries
 * no mark saying so; the person declined that.
 */

/** One line of the whole file's diff: in both texts, only the old, or only the new. */
interface Entry {
  readonly o: number | null
  readonly n: number | null
}

function entriesOf(was: readonly string[], now: readonly string[]): Entry[] {
  const out: Entry[] = []
  let o = 1
  let n = 1
  for (const part of diffArrays([...was], [...now])) {
    for (let i = 0; i < part.value.length; i += 1) {
      if (part.added) out.push({ o: null, n: n++ })
      else if (part.removed) out.push({ o: o++, n: null })
      else out.push({ o: o++, n: n++ })
    }
  }
  return out
}

interface Side {
  readonly lines: readonly string[]
  readonly runs: readonly Runs[] | null
}

const sideOf = (file: string, text: string): Side => ({
  lines: text.split('\n'),
  runs: colourOf(file, text),
})

function rowOf(e: Entry, was: Side, now: Side): Row {
  const tone = e.o === null ? 'add' : e.n === null ? 'del' : null
  const side = e.n === null ? was : now
  const at = (e.n ?? e.o ?? 1) - 1
  return { n: e.n, was: e.o, tone, text: side.lines[at] ?? '', runs: side.runs?.[at] ?? null }
}

const within = (line: number | null, span: Span | null): boolean =>
  line !== null && span !== null && line >= span.from && line <= span.to

/** The rows of the whole diff in a new span, with the old span's removed lines. */
function rowsIn(
  entries: readonly Entry[],
  now: Span | null,
  was: Span | null,
  sides: [Side, Side],
): Row[] {
  return entries
    .filter((e) => within(e.n, now) || (e.n === null && within(e.o, was)))
    .map((e) => rowOf(e, ...sides))
}

const touched = (rows: readonly Row[]): boolean => rows.some((r) => r.tone !== null)

/** The lines a part's code sits on, its doc comment left out. */
function codeSpan(p: Part): Span {
  if (p.t !== 'section') return p.span
  return { from: p.code.lines[0]?.n ?? p.span.from, to: p.span.to }
}

/**
 * Which parts can stand for each other across the change. A CSS rule is a section with a
 * comment above it and code without one, so a rule that gains or loses its comment changes
 * between the two: they are one family.
 */
const familyOf = (p: Part): 'code' | 'prose' | 'region' =>
  p.t === 'section' || p.t === 'code' ? 'code' : p.t

/** How the two texts' parts line up, read off the whole file's line diff. */
interface Lineup {
  readonly entries: readonly Entry[]
  readonly sides: [Side, Side]
  /** Each base part's part in the working text, or null when it is gone. */
  readonly owner: ReadonlyMap<Part, Part | null>
  /** Each working part's part in the base, whose prose its own is read against. */
  readonly source: ReadonlyMap<Part, Part>
  readonly oldOf: ReadonlyMap<number, number>
  readonly was: readonly Part[]
}

/** The part of one family holding the most of `lines`, mapped through `map`. */
function mostOf(
  parts: readonly Part[],
  family: string,
  lines: Span,
  map: ReadonlyMap<number, number>,
): Part | null {
  const counts = new Map<Part, number>()
  for (let l = lines.from; l <= lines.to; l += 1) {
    const at = map.get(l)
    const p = at === undefined ? undefined : parts.find((x) => within(at, x.span))
    if (p !== undefined && familyOf(p) === family) counts.set(p, (counts.get(p) ?? 0) + 1)
  }
  return [...counts].toSorted((a, b) => b[1] - a[1])[0]?.[0] ?? null
}

/**
 * Lines up the parts: a section with the section of its name, any other part with the part
 * of its family that shares most of its lines. The line diff, not the part, decides: a part
 * whose lines survive is the same part, whatever it reads as now.
 */
function lineUp(
  was: readonly Part[],
  now: readonly Part[],
  entries: readonly Entry[],
  sides: [Side, Side],
): Lineup {
  const oldOf = new Map<number, number>()
  const newOf = new Map<number, number>()
  for (const e of entries)
    if (e.o !== null && e.n !== null) {
      oldOf.set(e.n, e.o)
      newOf.set(e.o, e.n)
    }
  const named = new Map<Part, Part>()
  for (const p of now) {
    if (p.t !== 'section') continue
    const q = was.find((w) => w.t === 'section' && w.name === p.name && !named.has(w))
    if (q !== undefined) named.set(q, p)
  }
  const owner = new Map<Part, Part | null>()
  for (const q of was) owner.set(q, named.get(q) ?? mostOf(now, familyOf(q), codeSpan(q), newOf))
  const source = new Map<Part, Part>()
  for (const [q, p] of named) source.set(p, q)
  for (const p of now) {
    if (source.has(p)) continue
    const q = mostOf(was, familyOf(p), codeSpan(p), oldOf)
    if (q !== null) source.set(p, q)
  }
  return { entries, sides, owner, source, oldOf, was }
}

/** The base part a base line sits in. */
const oldPartAt = (l: Lineup, o: number): Part | undefined => l.was.find((q) => within(o, q.span))

/**
 * A working part's rows: its own code lines, and the removed code lines of the base parts it
 * stands for. A base section's doc is its prose, not its code, so its removed doc lines are
 * not rows; `skip` leaves out base parts drawn as changes of their own.
 */
function rowsOf(l: Lineup, p: Part, skip: ReadonlySet<Part> = new Set()): Row[] {
  const span = codeSpan(p)
  return l.entries
    .filter((e) => {
      if (e.n !== null) {
        const o = l.oldOf.get(e.n)
        const from = o === undefined ? undefined : oldPartAt(l, o)
        return within(e.n, span) && (from === undefined || !skip.has(from))
      }
      const q = e.o === null ? undefined : oldPartAt(l, e.o)
      return q !== undefined && !skip.has(q) && l.owner.get(q) === p && within(e.o, codeSpan(q))
    })
    .map((e) => rowOf(e, ...l.sides))
}

/**
 * A section's heading in a change. Without a doc it is headed by its name, so a doc gained
 * reads as its heading added, and a doc lost as the name with the old heading removed.
 */
function headOf(now: string | null, name: string, was: string | null): Text {
  if ((now ?? '').trim() === (was ?? '').trim()) return { now: now ?? name, pieces: null }
  if (now === null)
    return {
      now: name,
      pieces: [
        { k: 'same', s: name },
        { k: 'del', was: was ?? '' },
      ],
    }
  return textOf(now, was ?? '')
}

function sectionOf(
  p: Extract<Part, { t: 'section' }>,
  status: 'new' | 'changed' | 'removed',
  head: Text,
  doc: Prose,
  rows: readonly Row[],
): Extract<Change, { t: 'section' }> {
  return { t: 'section', id: p.id, name: p.name, status, head, doc, rows, notes: [] }
}

/**
 * A working section's change. It is new only when the base has no section of its name and
 * none of its code lines: a CSS rule that gained a comment is the same rule, its prose added.
 */
function sectionChange(l: Lineup, p: Extract<Part, { t: 'section' }>): Change | null {
  const q = l.source.get(p)
  const span = codeSpan(p)
  const survives = p.code.lines.some((x) => within(x.n, span) && l.oldOf.has(x.n))
  if (q?.t !== 'section' && !survives) {
    // New: every line is, so the code reads with its notes, as the document draws it.
    const fresh = p.code.lines.map(
      (x): Row => ({ n: x.n, was: null, tone: 'add', text: x.text, runs: x.runs }),
    )
    const change = sectionOf(
      p,
      'new',
      headOf(p.head, p.name, p.head),
      { now: p.doc, blocks: null },
      fresh,
    )
    return { ...change, notes: p.code.notes }
  }
  const old = q?.t === 'section' ? q : null
  const head = headOf(p.head, p.name, old?.head ?? null)
  const doc = proseOf(p.doc, old?.doc ?? '')
  const rows = rowsOf(l, p)
  if (!touched(rows) && head.pieces === null && doc.blocks === null) return null
  return sectionOf(p, 'changed', head, doc, rows)
}

/** A change, and where in the working text it is drawn. */
interface Placed {
  readonly at: number
  readonly change: Change | null
  readonly region: Part | null
}

/**
 * A working code run's changes: its own lines as an ordinary code diff, and each base
 * section whose code now runs in it — a CSS rule that lost its comment — as that section
 * with its prose removed.
 */
function codeChanges(l: Lineup, p: Extract<Part, { t: 'code' }>): Placed[] {
  const lost = l.was.filter(
    (q): q is Extract<Part, { t: 'section' }> => q.t === 'section' && l.owner.get(q) === p,
  )
  const out: Placed[] = lost.map((q) => {
    const rows = rowsOf(l, p, new Set(l.was.filter((w) => w !== q))).filter((r) =>
      r.n === null ? within(r.was, codeSpan(q)) : within(l.oldOf.get(r.n) ?? null, codeSpan(q)),
    )
    const head = headOf(null, q.name, q.head)
    const change = sectionOf(q, 'changed', head, proseOf('', q.doc), rows)
    return { at: rows.find((r) => r.n !== null)?.n ?? p.span.from, change, region: null }
  })
  const rows = rowsOf(l, p, new Set(lost))
  if (touched(rows)) out.unshift({ at: p.span.from, change: { t: 'code', rows }, region: null })
  return out
}

/** What a working part draws, placed where it sits. */
function changesOf(l: Lineup, p: Part): Placed[] {
  if (p.t === 'region') return [{ at: p.span.from, change: null, region: p }]
  if (p.t === 'code') return codeChanges(l, p)
  if (p.t === 'section') return [{ at: p.span.from, change: sectionChange(l, p), region: null }]
  const q = l.source.get(p)
  const md = proseOf(p.md, q?.t === 'prose' ? q.md : '')
  return [{ at: p.span.from, change: md.blocks === null ? null : { t: 'prose', md }, region: null }]
}

/** A base part with no part in the working text: removed, its lines all gone. */
function removedOf(q: Part, entries: readonly Entry[], sides: [Side, Side]): Change | null {
  if (q.t === 'prose' || q.t === 'region') return null
  const rows = rowsIn(entries, null, codeSpan(q), sides)
  if (rows.length === 0) return null
  if (q.t === 'code') return { t: 'code', rows }
  return sectionOf(
    q,
    'removed',
    { now: q.head ?? q.name, pieces: null },
    { now: q.doc, blocks: null },
    rows,
  )
}

/** Where a removed part sat in the working text: the new line after its last old one. */
function anchorOf(q: Part, entries: readonly Entry[]): number {
  const i = entries.findIndex((e) => e.o !== null && e.o >= q.span.to)
  const after = entries.slice(Math.max(i, 0)).find((e) => e.n !== null)
  return after?.n ?? Number.POSITIVE_INFINITY
}

/** The changes in file order, each run of them under its region, drawn once per run. */
function regioned(
  now: readonly Part[],
  source: ReadonlyMap<Part, Part>,
  placed: readonly Placed[],
): Change[] {
  const out: Change[] = []
  let shown: Part | null = null
  const regionAt = (at: number) =>
    now.findLast((p) => p.t === 'region' && p.span.from <= at) ?? null
  for (const { at, change, region } of placed.toSorted((a, b) => a.at - b.at)) {
    if (change === null && region === null) continue
    const r = region ?? regionAt(at)
    if (r?.t === 'region' && r !== shown) {
      const q = source.get(r)
      const head = textOf(r.text, q?.t === 'region' ? q.text : null)
      const intro = proseOf(r.intro, q?.t === 'region' ? q.intro : null)
      const own = region !== null
      if (!own || head.pieces !== null || intro.blocks !== null) {
        out.push({ t: 'region', id: r.id, head, intro })
        shown = r
      }
    }
    if (change !== null) out.push(change)
  }
  return out
}

/** A change drawn as code: the whole file's line diff. */
function asCode(file: string, was: Side, now: Side, title: Text | null): DocDiff {
  const entries = entriesOf(was.lines, now.lines)
  return { path: file, title, changes: null, rows: entries.map((e) => rowOf(e, was, now)) }
}

/**
 * A file's change from `was` to `now`. Null on either side is a file that is not there: a
 * new file, or one removed.
 */
export function diffDoc(file: string, was: string | null, now: string | null): DocDiff {
  const sides: [Side, Side] = [sideOf(file, was ?? ''), sideOf(file, now ?? '')]
  const before: Doc = readFile(file, was ?? '')
  const after: Doc = readFile(file, now ?? '')
  const title =
    after.title === null ? null : textOf(after.title, was === null ? null : before.title)
  if (now === null || before.kind !== 'convention' || after.kind !== 'convention')
    return asCode(file, ...sides, title)
  const entries = entriesOf(sides[0].lines, sides[1].lines)
  const l = lineUp(before.parts, after.parts, entries, sides)
  const placed = after.parts.flatMap((p) => changesOf(l, p))
  for (const q of before.parts) {
    if (l.owner.get(q) !== null) continue
    placed.push({
      at: anchorOf(q, entries) - 0.5,
      change: removedOf(q, entries, sides),
      region: null,
    })
  }
  return { path: file, title, changes: regioned(after.parts, l.source, placed), rows: [] }
}
