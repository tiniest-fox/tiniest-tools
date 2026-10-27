// # The reading rule
//
// The reading rule, shared by every language read by the convention. A language's reader
// finds its comments and its top-level statements; this decides what each becomes:
//
// | what the reader found | what it becomes |
// |---|---|
// | a top-level comment with `#` or `##` | the title, or a region and its intro |
// | any other top-level comment, not touching the statement below it | prose |
// | a comment directly above a statement | that statement's doc |
// | a section-kind statement | a section, its doc the heading and prose |
// | a constant | a block of constants, its doc a note beside it |
// | imports, other statements, uncommented rules | code, run together |
// | a whole-line comment inside a statement | a margin note over what follows it |
// | an end-of-line comment | a margin note on its line |
//
// Only top-level statements become sections, as the person chose: a nested doc comment, on a
// class's method say, is a margin note like any other comment in a body.

import type { Runs } from '@tiniestfox/kit/ui/syntax'
import type { Code, Doc, Line, Note, Part, Span } from './model.ts'
import { hasHeading, headed, idMaker, lineTable, splitDoc } from './text.ts'

// ## What a language's reader finds
//
// The comments and top-level statements a language's reader hands the rule, and the warnings
// the rule hands back.

/** A comment as a language's reader found it: offsets into the text, and its markdown. */
export interface RawComment {
  readonly start: number
  readonly end: number
  readonly md: string
  /** A `//` comment, which runs into the next on the line below. */
  readonly line: boolean
}

/** How a top-level statement reads. */
export type Group = 'section' | 'constants' | 'imports' | 'statements'

/** A top-level statement as a language's reader found it: its offsets, and how it reads. */
export interface Statement {
  readonly start: number
  readonly end: number
  readonly group: Group
  readonly name: string
  readonly kind: string
  /** The lines a comment inside it is about: what follows it, as the language sees it. */
  readonly cover: (commentEnd: number) => Span | null
}

/** A convention break, for `check`. */
export interface Warning {
  readonly line: number
  readonly message: string
}

// ## Comments
//
// Where each comment sits on its lines, and which run together to read as one.

/** Comments that read as one: a run of `//` lines, or one block. */
interface CommentGroup {
  readonly start: number
  readonly end: number
  readonly from: number
  readonly to: number
  readonly md: string
  /** Code before it on its first line: an end-of-line comment. */
  readonly eol: boolean
}

/** The file being read: its lines, their colour, and the line an offset falls on. */
interface Context {
  readonly lines: readonly string[]
  readonly runs: readonly Runs[] | null
  readonly lineAt: (offset: number) => number
}

/** Where on its lines a comment sits: alone, at a line's end, or inside code. */
function placeOf(ctx: Context, c: RawComment): 'alone' | 'eol' | 'inline' {
  const from = ctx.lineAt(c.start)
  const to = ctx.lineAt(c.end)
  const first = ctx.lines[from - 1] ?? ''
  const last = ctx.lines[to - 1] ?? ''
  const startCol = c.start - lineStart(ctx, from)
  const endCol = c.end - lineStart(ctx, to)
  const before = first.slice(0, startCol).trim()
  const after = last.slice(endCol).trim()
  if (after !== '') return 'inline'
  return before === '' ? 'alone' : 'eol'
}

/** Each file's line offsets, built once on the first lookup. */
const starts = new WeakMap<Context, number[]>()

/** The offset line `n` starts at, counting lines from 1. */
function lineStart(ctx: Context, n: number): number {
  let table = starts.get(ctx)
  if (table === undefined) {
    table = [0]
    for (const l of ctx.lines) table.push((table.at(-1) ?? 0) + l.length + 1)
    starts.set(ctx, table)
  }
  return table[n - 1] ?? 0
}

/** Comments into groups: consecutive whole-line `//` comments run together. */
function groupsOf(ctx: Context, comments: readonly RawComment[]): CommentGroup[] {
  const out: CommentGroup[] = []
  let run: { c: RawComment; from: number; to: number }[] = []
  const flush = () => {
    const first = run[0]
    const last = run.at(-1)
    if (first === undefined || last === undefined) return
    const md = run.length === 1 ? first.c.md : run.map((r) => r.c.md).join('\n')
    out.push({
      start: first.c.start,
      end: last.c.end,
      from: first.from,
      to: last.to,
      md,
      eol: false,
    })
    run = []
  }
  for (const c of [...comments].toSorted((a, b) => a.start - b.start)) {
    const place = placeOf(ctx, c)
    if (place === 'inline') continue
    const from = ctx.lineAt(c.start)
    const to = ctx.lineAt(c.end)
    if (place === 'eol') {
      flush()
      out.push({ start: c.start, end: c.end, from, to, md: c.md, eol: true })
      continue
    }
    const last = run.at(-1)
    if (last !== undefined && !(c.line && last.c.line && from === last.to + 1)) flush()
    run.push({ c, from, to })
  }
  flush()
  return out
}

// ## The document
//
// The parts of a document, built in file order, and the notes each block of code carries.

/** The parts of a document as they are found, merging runs of code of one group. */
class Builder {
  readonly parts: Part[] = []
  readonly warnings: Warning[] = []
  title: string | null = null
  private readonly id = idMaker()
  private readonly lifted = new Set<number>()
  private readonly eol = new Map<number, number>()
  private readonly drawn = new Set<number>()
  private lastGroup: Group | null = null
  private readonly ctx: Context

  constructor(ctx: Context) {
    this.ctx = ctx
  }

  lift(from: number, to: number): void {
    for (let n = from; n <= to; n += 1) this.lifted.add(n)
  }

  /** An end-of-line comment starting at this column is cut off the line it is on. */
  cut(line: number, col: number): void {
    this.eol.set(line, col)
  }

  private line(n: number): Line {
    const raw = this.ctx.lines[n - 1] ?? ''
    const col = this.eol.get(n)
    return {
      n,
      text: col === undefined ? raw : raw.slice(0, col).trimEnd(),
      runs: this.ctx.runs?.[n - 1] ?? null,
    }
  }

  private linesIn(from: number, to: number): Line[] {
    const out: Line[] = []
    for (let n = from; n <= to; n += 1) {
      if (this.lifted.has(n) || this.drawn.has(n)) continue
      this.drawn.add(n)
      out.push(this.line(n))
    }
    return out
  }

  /** A top-level comment that is not a doc: its headings, and prose. */
  prose(md: string, span: Span): void {
    this.lastGroup = null
    for (const h of headed(md)) {
      if (h.level === null) {
        this.parts.push({ t: 'prose', md: h.body, span })
        continue
      }
      if (h.level === 1 && this.title === null) {
        this.title = h.text
        if (h.body !== '') this.parts.push({ t: 'prose', md: h.body, span })
        continue
      }
      if (h.level === 1)
        this.warnings.push({
          line: span.from,
          message: `a second title, "${h.text}", is read as a region`,
        })
      this.parts.push({ t: 'region', id: this.id(h.text), text: h.text, intro: h.body, span })
    }
  }

  section(s: Statement, doc: string | null, span: Span, notes: Note[]): void {
    this.lastGroup = null
    const { head, rest } = doc === null ? { head: null, rest: '' } : splitDoc(doc)
    const lines = this.linesIn(this.ctx.lineAt(s.start), this.ctx.lineAt(s.end))
    this.parts.push({
      t: 'section',
      id: this.id(s.name),
      name: s.name,
      kind: s.kind,
      head,
      doc: rest,
      code: codeOf(lines, notes),
      span,
    })
  }

  code(group: Group, from: number, to: number, notes: Note[], span: Span): void {
    const prev = this.parts.at(-1)
    if (prev?.t === 'code' && this.lastGroup === group) {
      // Blank lines between two statements of a run are kept, so the run reads as written.
      const lines = [...prev.code.lines, ...this.linesIn(prev.span.to + 1, to)]
      const merged = codeOf(lines, [...prev.code.notes, ...notes])
      this.parts[this.parts.length - 1] = {
        ...prev,
        code: merged,
        span: { from: prev.span.from, to: span.to },
      }
      return
    }
    this.lastGroup = group
    const lines = this.linesIn(from, to)
    if (lines.length === 0 && notes.length === 0) return
    this.parts.push({
      t: 'code',
      code: codeOf(lines, notes),
      constants: group === 'constants',
      span,
    })
  }
}

/**
 * A code block: its lines, and its notes in line order with any two starting on one line
 * joined, since the margin holds one note per first line.
 */
function codeOf(lines: readonly Line[], notes: readonly Note[]): Code {
  const byFrom = new Map<number, Note>()
  for (const n of [...notes].toSorted((a, b) => a.from - b.from)) {
    const was = byFrom.get(n.from)
    byFrom.set(
      n.from,
      was === undefined ? n : { ...was, to: Math.max(was.to, n.to), md: `${was.md}\n\n${n.md}` },
    )
  }
  return { lines, notes: [...byFrom.values()] }
}

/** The statement a comment group belongs to: inside it, or at the end of its last line. */
function ownerOf(ctx: Context, g: CommentGroup, stmts: readonly Statement[]): Statement | null {
  for (const s of stmts) {
    if (s.start < g.start && g.start < s.end) return s
    if (g.eol && s.end <= g.start && ctx.lineAt(s.end) === g.from) return s
  }
  return null
}

/** The notes a statement's own comments make, lifting or cutting their lines. */
function notesOf(b: Builder, ctx: Context, s: Statement, own: readonly CommentGroup[]): Note[] {
  return own.map((g): Note => {
    if (g.eol) {
      b.cut(g.from, g.start - lineStart(ctx, g.from))
      return { from: g.from, to: g.from, md: g.md, kind: 'line' }
    }
    b.lift(g.from, g.to)
    const cover = s.cover(g.end) ?? { from: g.to + 1, to: g.to + 1 }
    return { from: cover.from, to: cover.to, md: g.md, kind: 'block' }
  })
}

// ## Reading a file
//
// The rule applied to a whole file: each comment given to its owner or left at the top level,
// and each statement drawn as what it reads as.

/** A file read by the convention: its document, and where it breaks the convention. */
export interface Read {
  readonly doc: Doc
  readonly warnings: readonly Warning[]
}

/**
 * A file read by the convention, from what its language's reader found. `runs` is each
 * line's colour, or null to draw it in ink.
 */
export function readConvention(
  path: string,
  text: string,
  found: { comments: readonly RawComment[]; statements: readonly Statement[] },
  runs: readonly Runs[] | null,
  options: { uncommented: 'section' | 'statements' } = { uncommented: 'section' },
): Read {
  const ctx: Context = { lines: text.split('\n'), runs, lineAt: lineTable(text) }
  const stmts = [...found.statements].toSorted((a, b) => a.start - b.start)
  const b = new Builder(ctx)
  const groups = groupsOf(ctx, found.comments)
  const owned = new Map<Statement, CommentGroup[]>()
  const top: CommentGroup[] = []
  for (const g of groups) {
    const s = ownerOf(ctx, g, stmts)
    if (s === null) top.push(g)
    else owned.set(s, [...(owned.get(s) ?? []), g])
  }
  // A top-level comment touching the statement below it is that statement's doc.
  const docs = new Map<Statement, CommentGroup>()
  const isDoc = new Set<CommentGroup>()
  for (const g of top) {
    const next = stmts.find((s) => s.start > g.end)
    if (g.eol || next === undefined || hasHeading(g.md)) continue
    if (ctx.lineAt(next.start) === g.to + 1) {
      docs.set(next, g)
      isDoc.add(g)
    } else if (next.group === 'section' && ctx.lineAt(next.start) === g.to + 2)
      b.warnings.push({
        line: g.from,
        message: `the comment above ${next.name} is a blank line away, so it reads as prose, not as its doc`,
      })
  }
  const events = [
    ...top.filter((g) => !isDoc.has(g)).map((g) => ({ at: g.start, g, s: null })),
    ...stmts.map((s) => ({ at: s.start, g: null, s })),
  ].toSorted((x, y) => x.at - y.at)
  for (const e of events) {
    if (e.g !== null) {
      if (e.g.eol) continue
      b.lift(e.g.from, e.g.to)
      b.prose(e.g.md, { from: e.g.from, to: e.g.to })
      continue
    }
    statement(b, ctx, e.s, {
      doc: docs.get(e.s) ?? null,
      own: owned.get(e.s) ?? [],
      uncommented: options.uncommented,
    })
  }
  // An end-of-line comment at the top level that no statement took is left in its line.
  return {
    doc: { kind: 'convention', path, title: b.title, parts: b.parts, fences: {} },
    warnings: b.warnings,
  }
}

/**
 * One top-level statement drawn: a section when it is a section-kind with a doc, otherwise
 * code, its doc a note beside it.
 */
function statement(
  b: Builder,
  ctx: Context,
  s: Statement,
  {
    doc,
    own,
    uncommented,
  }: {
    doc: CommentGroup | null
    own: readonly CommentGroup[]
    uncommented: 'section' | 'statements'
  },
): void {
  const from = ctx.lineAt(s.start)
  const to = ctx.lineAt(s.end)
  const span = { from: doc?.from ?? from, to }
  if (doc !== null) b.lift(doc.from, doc.to)
  const notes = notesOf(b, ctx, s, own)
  // An uncommented CSS rule is not a section: it runs together with the rules around it.
  const group = s.group === 'section' && doc === null ? uncommented : s.group
  if (group === 'section') {
    b.section(s, doc?.md ?? null, span, notes)
    return
  }
  const docNote: Note[] =
    doc === null ? [] : [{ from, to, md: doc.md, kind: group === 'constants' ? 'doc' : 'block' }]
  b.code(group, from, to, [...docNote, ...notes], span)
}
