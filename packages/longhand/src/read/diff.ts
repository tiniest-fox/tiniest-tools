import { diffArrays } from 'diff'
import type { Runs } from '@tiniestfox/kit/ui/syntax'
import { textOf } from './chunks.ts'
import { colourOf, readFile } from './file.ts'
import type { Change, Doc, DocDiff, Part, Row, Span, Text } from './model.ts'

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
 * Each new part's part in the base: a section by its name first, then any part by the lines
 * the two share. A part with neither is new.
 */
function matchParts(
  was: readonly Part[],
  now: readonly Part[],
  entries: readonly Entry[],
): Map<Part, Part> {
  const oldOf = new Map<number, number>()
  for (const e of entries) if (e.o !== null && e.n !== null) oldOf.set(e.n, e.o)
  const used = new Set<Part>()
  const out = new Map<Part, Part>()
  for (const p of now) {
    if (p.t !== 'section') continue
    const q = was.find((w) => w.t === 'section' && w.name === p.name && !used.has(w))
    if (q === undefined) continue
    used.add(q)
    out.set(p, q)
  }
  for (const p of now) {
    if (out.has(p)) continue
    const counts = new Map<Part, number>()
    for (let n = p.span.from; n <= p.span.to; n += 1) {
      const o = oldOf.get(n)
      const q =
        o === undefined
          ? undefined
          : was.find((w) => w.t === p.t && within(o, w.span) && !used.has(w))
      if (q !== undefined) counts.set(q, (counts.get(q) ?? 0) + 1)
    }
    const best = [...counts].toSorted((a, b) => b[1] - a[1])[0]?.[0]
    if (best === undefined) continue
    used.add(best)
    out.set(p, best)
  }
  return out
}

/** What a changed part draws, or null when nothing of it changed. */
function changeOf(
  p: Part,
  q: Part | undefined,
  entries: readonly Entry[],
  sides: [Side, Side],
): Change | null {
  if (p.t === 'prose') {
    const md = textOf(p.md, q?.t === 'prose' ? q.md : '')
    return md.pieces === null ? null : { t: 'prose', md }
  }
  if (p.t === 'region') return null
  const rows = rowsIn(entries, codeSpan(p), q === undefined ? null : codeSpan(q), sides)
  if (p.t === 'code') return touched(rows) ? { t: 'code', rows } : null
  if (q?.t !== 'section') {
    // New: every line is, so the code reads with its notes, as the document draws it.
    const fresh = p.code.lines.map(
      (l): Row => ({ n: l.n, was: null, tone: 'add', text: l.text, runs: l.runs }),
    )
    return {
      ...sectionOf(
        p,
        'new',
        { now: p.head ?? p.name, pieces: null },
        { now: p.doc, pieces: null },
        fresh,
      ),
      notes: p.code.notes,
    }
  }
  const head = textOf(p.head ?? p.name, q.head ?? q.name)
  const doc = textOf(p.doc, q.doc)
  if (!touched(rows) && head.pieces === null && doc.pieces === null) return null
  return sectionOf(p, 'changed', head, doc, rows)
}

function sectionOf(
  p: Extract<Part, { t: 'section' }>,
  status: 'new' | 'changed' | 'removed',
  head: Text,
  doc: Text,
  rows: readonly Row[],
): Extract<Change, { t: 'section' }> {
  return { t: 'section', id: p.id, name: p.name, status, head, doc, rows, notes: [] }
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
    { now: q.doc, pieces: null },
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
  matched: ReadonlyMap<Part, Part>,
  placed: readonly { at: number; change: Change | null; region: Part | null }[],
): Change[] {
  const out: Change[] = []
  let shown: Part | null = null
  const regionAt = (at: number) =>
    now.findLast((p) => p.t === 'region' && p.span.from <= at) ?? null
  for (const { at, change, region } of placed.toSorted((a, b) => a.at - b.at)) {
    if (change === null && region === null) continue
    const r = region ?? regionAt(at)
    if (r?.t === 'region' && r !== shown) {
      const q = matched.get(r)
      const head = textOf(r.text, q?.t === 'region' ? q.text : null)
      const intro = textOf(r.intro, q?.t === 'region' ? q.intro : null)
      const own = region !== null
      if (!own || head.pieces !== null || intro.pieces !== null) {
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
  const matched = matchParts(before.parts, after.parts, entries)
  const placed = after.parts.map((p) => ({
    at: p.span.from,
    change: changeOf(p, matched.get(p), entries, sides),
    region: p.t === 'region' ? p : null,
  }))
  const kept = new Set(matched.values())
  for (const q of before.parts) {
    if (kept.has(q)) continue
    placed.push({
      at: anchorOf(q, entries) - 0.5,
      change: removedOf(q, entries, sides),
      region: null,
    })
  }
  return { path: file, title, changes: regioned(after.parts, matched, placed), rows: [] }
}
