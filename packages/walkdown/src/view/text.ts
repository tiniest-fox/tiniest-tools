import { replaceRefs } from '../record/refs.ts'
import type { ClaimKind, Figure } from '../record/schema.ts'
import type { BodyBlock, FileChange, FlowView, FoldedHunk, Page, Row, Step, View } from './model.ts'
import { previewName, previewTiles } from './model.ts'
import type { ShownText } from './whitespace.ts'

/*
 * The view as text, page by page, for `walkdown read`. This is what the crit reads, so it
 * says what is on each page, in the order the page draws it, and what opens from where —
 * nothing about how it looks. A page's header names its level and the page it opens
 * from, so a reader can tell a row on the top page from one three drawers down.
 */

const GLYPH: Readonly<Record<ClaimKind, string>> = {
  tradeoff: '⇄',
  open: '○',
  risk: '▲',
  breaking: '✕',
  measured: '≡',
}

const KIND_LABEL: Readonly<Record<Page['kind'], string>> = {
  top: 'TOP PAGE',
  drawer: 'DRAWER',
}

/**
 * Markdown with each reference written as what a click on it does: its words, then the
 * page it opens, `the size guard [→ drawer:guard.size]`. A reference naming no claim is
 * its words alone, as the page draws it.
 */
type Refs = (markdown: string) => string

export function renderText(view: View): string {
  const md: Refs = (text) =>
    replaceRefs(text, (ref) => {
      const to = view.refs.get(ref.id)
      return to === undefined ? ref.words : `${ref.words} [→ ${to}]`
    })
  const out: string[] = [`WALKDOWN  ${view.title}`, `commit ${view.commit}`]
  if (view.questions.length > 0) {
    out.push('', 'The questions this record promised to answer (never on the page):')
    view.questions.forEach((q, i) => out.push(`  ${i + 1}. ${q}`))
  }
  for (const page of view.pages) out.push('', ...renderPage(page, md))
  return `${out.join('\n')}\n`
}

const count = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? '' : 's'}`

const indent = (text: string, by = '    '): string[] =>
  text.split('\n').map((l) => (l === '' ? '' : `${by}${l}`))

const nested = (lines: readonly string[], by = '  '): string[] =>
  lines.map((l) => (l === '' ? '' : `${by}${l}`))

/**
 * Markdown after a lead-in, as its source: a line, a caption or a `how` may hold a list, so
 * its later lines hang under its first rather than back at the margin.
 */
function hung(lead: string, text: string): string[] {
  const [first = '', ...rest] = text.trimEnd().split('\n')
  return [`${lead}${first}`, ...rest.map((l) => (l === '' ? '' : `${' '.repeat(lead.length)}${l}`))]
}

function renderPage(p: Page, md: Refs): string[] {
  const from = p.parent === null ? '' : ` · opens from [${p.parent.page}]`
  const nav = [
    p.prev === null ? null : `← previous [${p.prev.page}]`,
    p.next === null ? null : `next → [${p.next.page}]`,
  ]
    .filter((x) => x !== null)
    .join(' · ')
  const out: string[] = [
    `════ ${KIND_LABEL[p.kind]}  ${p.address}  [${p.id}]  level ${p.level}${from}${nav === '' ? '' : ` · ${nav}`}`,
  ]
  if (p.parent !== null) out.push(`↩ back to: ${p.parent.title}`)
  if (p.claimKind !== null) out.push(`${GLYPH[p.claimKind]} ${p.claimKind.toUpperCase()}`)
  out.push(p.title, md(p.line).trimEnd())
  for (const block of p.body) out.push('', ...renderBlock(block, md))
  if (p.rows.length > 0) {
    out.push('', `${p.flowed ? 'Not in the flow' : 'Claims'} · ${p.rows.length}`)
    out.push(...p.rows.flatMap((r) => nested(rowLines(r, '· ', md))))
  }
  if (p.files.length > 0) out.push('', ...renderFiles(p.files))
  return out
}

/**
 * A row as the page draws it: its kind, address, title and line, the evidence its icons
 * carry, and what a click does. A leaf's markdown follows it, indented, because the page
 * shows it in place under the row rather than on a page of its own.
 */
function rowLines(r: Row, lead: string, md: Refs): string[] {
  const evidence = [
    ...r.claims.map((n) =>
      n.kind === 'plain'
        ? count(n.count, 'plain claim')
        : `${GLYPH[n.kind]} ${count(n.count, n.kind)}`,
    ),
    r.files > 0 ? count(r.files, 'file') : null,
  ]
    .filter((x) => x !== null)
    .join(' · ')
  const kind = r.kind === null ? '' : `${GLYPH[r.kind]} ${r.kind.toUpperCase()} · `
  const does =
    r.opens !== null ? `→ opens [${r.opens}]` : r.shows !== null ? '⌄ shows in place' : ''
  const tail = `${evidence === '' ? '' : `  (${evidence})`}${does === '' ? '' : `  ${does}`}`
  // A line that is one line of text stays on the row's own; one holding a list hangs under it.
  const line = md(r.line).trimEnd()
  const head = line.includes('\n')
    ? [`${lead}${kind}${r.id}  ${r.title}${tail}`, ...hung('  — ', line)]
    : [`${lead}${kind}${r.id}  ${r.title} — ${line}${tail}`]
  return [
    ...head,
    ...previewLine(r),
    ...(r.shows === null ? [] : indent(md(r.shows).trimEnd(), '      ')),
  ]
}

/**
 * The figures a row's preview draws at desk width, lead first: `preview: flow · table · +2`.
 * A phone draws every one as a tile, but `read` prints the desk's, `+n` and all.
 */
function previewLine(r: Row): string[] {
  const { lead, tiles, more } = previewTiles(r.preview)
  if (lead === null) return []
  const names = [lead, ...tiles].map(previewName)
  return [`  preview: ${[...names, ...(more > 0 ? [`+${more}`] : [])].join(' · ')}`]
}

function renderBlock(b: BodyBlock, md: Refs): string[] {
  if (b.kind === 'markdown') return [md(b.text).trim()]
  if (b.kind === 'flow') return renderFlow(b.flow, md)
  return renderFigure(b.figure, b.shown, md)
}

/**
 * A flow's steps in reading order, each with its number, the branch it is reached by and
 * where it goes next. Rail, Split or Fan is said once, at the top, because the page draws
 * one of them from the same steps. A fan is its start, then its readers, unnumbered as
 * the page draws them; its hops all leave the start, so they are not listed. A fan with
 * spans is drawn as Split, so a fan here has none.
 */
function renderFlow(f: FlowView, md: Refs): string[] {
  const labels = f.steps.length - f.numbered
  if (f.shape === 'fan') {
    const [start, ...readers] = f.steps
    return [
      `Flow · a fan from one step to ${count(readers.length, 'reader')}, drawn as Fan`,
      ...nested([
        ...(start === undefined ? [] : stepLines(start, 'From  ', '', md)),
        ...readers.flatMap((s) => stepLines(s, '· ', 'Label  ', md)),
      ]),
    ]
  }
  const shape = f.shape === 'rail' ? 'a straight line, drawn as Rail' : 'branching, drawn as Split'
  const spans = f.spans.length > 0 ? ` · ${count(f.spans.length, 'span')}` : ''
  const out = [
    `Flow · ${count(f.numbered, 'step')}${labels > 0 ? ` · ${count(labels, 'label')}` : ''}${spans} · ${shape}`,
  ]
  /*
   * A span is drawn as a box around its steps, so here it opens with `┌`, closes with `└`,
   * and every line inside it carries a `│`: a step three boxes in reads three bars in.
   */
  let depth = 0
  const bars = (): string => '│ '.repeat(depth)
  for (const s of f.steps) {
    for (const sp of f.spans.filter((x) => x.steps[0] === s.id)) {
      out.push(`  ${bars()}┌ span ${sp.name}${sp.line === null ? '' : ` · ${sp.line}`}`)
      depth += 1
    }
    for (const l of renderStep(s, f.numbered, md)) {
      out.push(l === '' ? `  ${bars()}`.trimEnd() : `  ${bars()}${l}`)
    }
    for (const sp of f.spans.filter((x) => x.steps.at(-1) === s.id).toReversed()) {
      depth -= 1
      out.push(`  ${bars()}└ end of ${sp.name}`)
    }
  }
  return out
}

/** A label step: its words, where they are from, and the page it opens, if any. */
function labelLine(s: Step, lead: string): string[] {
  const l = s.label
  if (l === null) return []
  const where = l.where === null ? '' : ` · ${l.where}`
  return [`${lead}${l.text}${where}${l.opens === null ? '' : `  → opens [${l.opens}]`}`]
}

/** A fan's start or reader: its row, or its label. */
const stepLines = (s: Step, lead: string, tag: string, md: Refs): string[] =>
  s.row === null ? labelLine(s, `${lead}${tag}`) : rowLines(s.row, lead, md)

function renderStep(s: Step, of: number, md: Refs): string[] {
  const via = s.branch === null ? '' : `  via ${s.branch}`
  const out =
    s.row === null
      ? labelLine(s, `Label${via}  `)
      : rowLines(s.row, `Step ${s.n} of ${of}${via}  `, md)
  for (const h of s.next) {
    const label = h.label === null ? '' : `  (${h.label})`
    const to = h.n === null ? 'label' : `step ${h.n}`
    out.push(`  ${h.back ? `↺ back to ${to}` : `→ ${to}`}  ${h.to}${label}`)
  }
  return out
}

/** `Files · n`, then each file with its counts and its hunks, numbered old and new. */
function renderFiles(files: readonly FileChange[]): string[] {
  const out = [`Files · ${files.length}, folded`]
  for (const f of files) {
    out.push(
      `  ${f.path}${f.counts === undefined ? '' : `  +${f.counts.added} −${f.counts.removed}`}`,
    )
    for (const h of f.hunks) out.push(...nested(renderHunk(h), '    '))
  }
  return out
}

function renderHunk(h: FoldedHunk): string[] {
  if (h.state === 'unread') return [h.ref]
  if (h.state === 'missing') return [`${h.ref}  (${h.reason})`]
  const width = Math.max(
    1,
    ...h.lines.flatMap((l) => [l.old ?? 0, l.new ?? 0]).map((n) => String(n).length),
  )
  const col = (n: number | null): string => (n === null ? '' : String(n)).padStart(width)
  const mark = { context: ' ', added: '+', removed: '-' } as const
  return [
    `${h.ref}  ${h.header}`,
    ...h.lines.map((l) => `  ${col(l.old)} ${col(l.new)}  ${mark[l.kind]}${l.text}`.trimEnd()),
  ]
}

/**
 * A text with `whitespace: shown`, line by line, glyphs and all. The page marks what
 * differs with a tint; text has none, so a marked stretch is set in `⟦ ⟧`.
 */
function shownLines(t: ShownText): string[] {
  return t.lines.map((runs) => {
    let out = ''
    runs.forEach((r, i) => {
      if (r.changed && runs[i - 1]?.changed !== true) out += '⟦'
      out += r.text
      if (r.changed && runs[i + 1]?.changed !== true) out += '⟧'
    })
    return `    ${out}`
  })
}

const SHOWN = 'whitespace shown'

/** A figure as the page draws it: each side's label and where-from line, then the text whole. */
function renderFigure(
  f: Exclude<Figure, { type: 'flow' }>,
  shown: readonly ShownText[] | null,
  md: Refs,
): string[] {
  if (f.type === 'excerpt') {
    const text = shown?.[0]
    const out = [
      `Excerpt · ${f.src === 'derived' ? 'derived' : 'as written'} · ${f.where}${text === undefined ? '' : ` · ${SHOWN} · ${text.bytes} B`}`,
    ]
    if (f.how !== undefined) out.push(...hung('  how: ', md(f.how)))
    return [...out, ...(text === undefined ? indent(f.text.trimEnd()) : shownLines(text))]
  }
  if (f.type === 'table') {
    return [
      'Table',
      ...nested([
        `| ${f.columns.join(' | ')} |`,
        `|${f.columns.map(() => '---').join('|')}|`,
        // A cell's own line breaks would end its row, so they are written as GFM writes them.
        ...f.rows.map(
          (r) => `| ${r.map((c) => md(c).trimEnd().replaceAll('\n', '<br>')).join(' | ')} |`,
        ),
      ]),
      ...(f.caption === undefined ? [] : hung('  ', md(f.caption))),
    ]
  }
  if (f.type === 'before-after') {
    const out = [
      shown === null ? 'Before and after' : `Before and after · ${SHOWN}, what differs in ⟦ ⟧`,
    ]
    if (f.how !== undefined) out.push(...hung('  how: ', md(f.how)))
    for (const [i, name, side] of [
      [0, 'before', f.before],
      [1, 'after', f.after],
    ] as const) {
      const text = shown?.[i]
      out.push(
        text === undefined
          ? `  ${name} · ${side.where}`
          : `  ${name} · ${side.where} · ${text.bytes} B`,
        ...(text === undefined ? indent(side.text.trimEnd()) : shownLines(text)),
      )
    }
    return out
  }
  if (f.type === 'shift') {
    // The page labels the panels itself, so the labels here are ours, not the author's.
    return [
      'Shift',
      '  before',
      ...indent(md(f.before).trimEnd()),
      '  after',
      ...indent(md(f.after).trimEnd()),
    ]
  }
  // A built page carries the image itself as a data URL; `read` names it by its alt.
  const src = f.src.startsWith('data:') ? 'embedded' : f.src
  return [
    `Image · ${f.alt} (${src})`,
    ...(f.caption === undefined ? [] : hung('  ', md(f.caption))),
  ]
}
