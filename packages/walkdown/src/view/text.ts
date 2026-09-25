import type { Figure, Note } from '../record/schema.ts'
import type { BodyBlock, FileChange, FlowView, FoldedHunk, Page, Row, Step, View } from './model.ts'

/*
 * The view as text, page by page, for `walkdown read`. This is what the crit reads, so it
 * says what is on each page, in the order the page draws it, and what opens from where —
 * nothing about how it looks. A page's header names its level and the page it opens
 * from, so a reader can tell a row on the top page from one three drawers down.
 */

const GLYPH: Readonly<Record<Note['kind'], string>> = {
  decision: '●',
  drift: '◆',
  open: '○',
  warning: '▲',
  info: 'i',
}

const KIND_LABEL: Readonly<Record<Page['kind'], string>> = {
  top: 'TOP PAGE',
  drawer: 'DRAWER',
}

export function renderText(view: View): string {
  const out: string[] = [`WALKDOWN  ${view.title}`, `commit ${view.commit}`]
  if (view.questions.length > 0) {
    out.push('', 'The questions this record promised to answer (never on the page):')
    view.questions.forEach((q, i) => out.push(`  ${i + 1}. ${q}`))
  }
  for (const page of view.pages) out.push('', ...renderPage(page))
  return `${out.join('\n')}\n`
}

const count = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? '' : 's'}`

const indent = (text: string, by = '    '): string[] =>
  text.split('\n').map((l) => (l === '' ? '' : `${by}${l}`))

const nested = (lines: readonly string[], by = '  '): string[] =>
  lines.map((l) => (l === '' ? '' : `${by}${l}`))

function renderPage(p: Page): string[] {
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
  out.push(p.title)
  if (p.line !== null) out.push(p.line)
  for (const block of p.body) out.push('', ...renderBlock(block))
  if (p.rows.length > 0) {
    out.push('', `${p.flowed ? 'Not in the flow' : 'Claims'} · ${p.rows.length}`)
    out.push(...p.rows.map((r) => `  · ${rowText(r)}`))
  }
  if (p.notes.length > 0) out.push('', `Notes · ${p.notes.length}`, ...p.notes.flatMap(renderNote))
  if (p.files.length > 0) out.push('', ...renderFiles(p.files))
  return out
}

/** A row as the page draws it: address, title, line, the evidence its icons carry, and what it opens. */
function rowText(r: Row): string {
  const evidence = [
    ...r.notes.map((n) => `${GLYPH[n.kind]} ${count(n.count, n.kind)}`),
    r.files > 0 ? count(r.files, 'file') : null,
  ]
    .filter((x) => x !== null)
    .join(' · ')
  return `${r.id}  ${r.title}${r.line === null ? '' : ` — ${r.line}`}${evidence === '' ? '' : `  (${evidence})`}  → opens [${r.opens}]`
}

function renderBlock(b: BodyBlock): string[] {
  if (b.kind === 'markdown') return [b.text.trim()]
  if (b.kind === 'flow') return renderFlow(b.flow)
  return renderFigure(b.figure)
}

/**
 * A flow's steps in reading order, each with its number, the branch it is reached by and
 * where it goes next. Rail or Split is said once, at the top, because the page draws one
 * or the other from the same steps.
 */
function renderFlow(f: FlowView): string[] {
  const out = [
    `Flow · ${count(f.steps.length, 'step')} · ${f.straight ? 'a straight line, drawn as Rail' : 'branching, drawn as Split'}`,
  ]
  const idOf = new Map(f.steps.map((s) => [s.n, s.row.id]))
  for (const s of f.steps) out.push(...nested(renderStep(s, f.steps.length, idOf)))
  return out
}

function renderStep(s: Step, of: number, idOf: ReadonlyMap<number, string>): string[] {
  const out = [
    `Step ${s.n} of ${of}${s.branch === null ? '' : `  via ${s.branch}`}  ${rowText(s.row)}`,
  ]
  for (const h of s.next) {
    const label = h.label === null ? '' : `  (${h.label})`
    out.push(
      `  ${h.back ? `↺ back to step ${h.n}` : `→ step ${h.n}`}  ${idOf.get(h.n) ?? h.to}${label}`,
    )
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

function renderNote(n: Note): string[] {
  return [
    `  ${GLYPH[n.kind]} ${n.kind} · ${n.id}: ${n.title}${n.on.length > 0 ? `  (on ${n.on.join(', ')})` : ''}`,
    ...indent(n.body.trimEnd(), '      '),
  ]
}

/** A figure as the page draws it: each side's label and where-from line, then the text whole. */
function renderFigure(f: Exclude<Figure, { type: 'flow' }>): string[] {
  if (f.type === 'excerpt') {
    const out = [`Excerpt · ${f.src === 'derived' ? 'derived' : 'as written'} · ${f.where}`]
    if (f.how !== undefined) out.push(`  how: ${f.how}`)
    return [...out, ...indent(f.text.trimEnd())]
  }
  if (f.type === 'table') {
    return [
      'Table',
      ...nested([
        `| ${f.columns.join(' | ')} |`,
        `|${f.columns.map(() => '---').join('|')}|`,
        ...f.rows.map((r) => `| ${r.join(' | ')} |`),
      ]),
      ...(f.caption === undefined ? [] : [`  ${f.caption}`]),
    ]
  }
  if (f.type === 'before-after') {
    const out = ['Before and after']
    if (f.how !== undefined) out.push(`  how: ${f.how}`)
    for (const [name, side] of [
      ['before', f.before],
      ['after', f.after],
    ] as const)
      out.push(`  ${name} · ${side.where}`, ...indent(side.text.trimEnd()))
    return out
  }
  // A built page carries the image itself as a data URL; `read` names it by its alt.
  const src = f.src.startsWith('data:') ? 'embedded' : f.src
  return [`Image · ${f.alt} (${src})`, ...(f.caption === undefined ? [] : [`  ${f.caption}`])]
}
