import type { Hunk } from '../git/resolve.ts'
import { indexHunks, resolveRef } from '../git/resolve.ts'
import type { Block, Headline, Note } from '../record/schema.ts'
import { parseHunkRef } from '../record/walk.ts'
import type { ExposesLink, Figure, FileChange, FoldedHunk, Screen, Stage, View } from './model.ts'

/*
 * The view as text, screen by screen, for `walkdown read`. This is what the crit reads,
 * so it says what is on each screen and what opens from it, and nothing about how it
 * looks. A screen's header names its level and the screen it opens from, so a reader
 * can tell a top-page claim from one buried three drawers down.
 */

const GLYPH: Readonly<Record<Note['kind'], string>> = {
  decision: '●',
  drift: '◆',
  open: '○',
  warning: '▲',
  info: 'i',
}

const KIND_LABEL: Readonly<Record<Screen['kind'], string>> = {
  top: 'TOP PAGE',
  drawer: 'DRAWER',
  own: 'PAGE OF ITS OWN',
  notes: 'NOTES PAGE',
}

/** `hunks` is only for `hunks` blocks inside detail; folded files come resolved in `view`. */
export function renderText(view: View, hunks: readonly Hunk[] | null): string {
  const byId = hunks === null ? null : indexHunks(hunks)
  const out: string[] = [`WALKDOWN  ${view.title}`, `commit ${view.commit}`]
  if (view.questions.length > 0) {
    out.push('', 'The questions this record promised to answer (never on the page):')
    view.questions.forEach((q, i) => out.push(`  ${i + 1}. ${q}`))
  }
  for (const screen of view.screens) out.push('', ...renderScreen(screen, byId))
  return `${out.join('\n')}\n`
}

const count = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? '' : 's'}`

const indent = (text: string, by = '    '): string[] =>
  text.split('\n').map((l) => (l === '' ? '' : `${by}${l}`))

const nested = (lines: readonly string[], by = '  '): string[] =>
  lines.map((l) => (l === '' ? '' : `${by}${l}`))

type ById = ReadonlyMap<string, Hunk> | null

function renderScreen(s: Screen, byId: ById): string[] {
  const from = s.parent === null ? '' : ` · opens from [${s.parent.screen}]`
  const nav = [
    s.prev === null ? null : `← previous [${s.prev.screen}]`,
    s.next === null ? null : `next → [${s.next.screen}]`,
  ]
    .filter((x) => x !== null)
    .join(' · ')
  const out: string[] = [
    `════ ${KIND_LABEL[s.kind]}  ${s.address === '' ? '' : `${s.address}  `}[${s.id}]  level ${s.level}${from}${nav === '' ? '' : ` · ${nav}`}`,
  ]
  if (s.parent !== null) out.push(`↩ back to: ${s.parent.title}`)
  out.push(s.title)
  if (s.line !== null) out.push(s.line)
  if (s.figure !== null) out.push('', ...renderFigure(s.figure))
  if (s.headline !== null) out.push('', ...renderHeadline(s.headline))
  if (s.exposes.length > 0) out.push('', ...renderExposes(s.exposes))
  if (s.blocks.length > 0) out.push('', ...s.blocks.flatMap((b) => renderBlock(b, byId)))
  for (const st of s.stages) out.push('', ...renderStage(st, byId))
  if (s.files.length > 0) out.push('', ...renderFiles(s.files))
  if (s.notes.length > 0) out.push('', ...s.notes.flatMap(renderNote))
  if (s.pages.length > 0) {
    out.push('', 'Pages opened over this one')
    for (const p of s.pages) out.push(`  ▸ ${p.title}  → opens [${p.screen}]`)
  }
  return out
}

function renderHeadline(h: Headline): string[] {
  const out = [`Before: ${h.before.trim()}`, `After: ${h.after.trim()}`]
  if (h.asked !== undefined) out.push(`Asked: ${h.asked.trim()}`)
  return out
}

function renderExposes(rows: readonly ExposesLink[]): string[] {
  const out = ['What it exposes']
  for (const e of rows) {
    const where = e.where === null ? '' : ` · ${e.where}`
    const opens = e.opens === null ? '' : `  → opens [${e.opens.screen}]`
    out.push(`  ${e.group}${where}${e.none ? ' (nothing)' : ''}: ${e.what}${opens}`)
  }
  return out
}

function renderStage(st: Stage, byId: ById): string[] {
  const out = [`Stage ${st.n} of ${st.of}  ${st.address}: ${st.title}`]
  if (st.line !== null) out.push(`  ${st.line}`)
  if (st.figure !== null) out.push(...nested(renderFigure(st.figure)))
  if (st.headline !== null) out.push(...nested(renderHeadline(st.headline)))
  if (st.exposes.length > 0) out.push(...nested(renderExposes(st.exposes)))
  if (st.blocks.length > 0) out.push(...nested(st.blocks.flatMap((b) => renderBlock(b, byId))))
  if (st.claims.length > 0) out.push('  Claims')
  for (const c of st.claims) {
    // The same evidence the page's icons carry: notes by kind, then files.
    const evidence = [
      ...c.notes.map((n) => `${GLYPH[n.kind]} ${count(n.count, n.kind)}`),
      c.files > 0 ? count(c.files, 'file') : null,
    ]
      .filter((x) => x !== null)
      .join(' · ')
    out.push(
      `  · ${c.address}  ${c.title}${c.line === null ? '' : ` — ${c.line}`}${evidence === '' ? '' : `  (${evidence})`}  → opens [${c.opens}]`,
    )
  }
  if (st.files.length > 0) out.push(...nested(renderFiles(st.files)))
  if (st.notes.length > 0) out.push(...nested(st.notes.flatMap(renderNote)))
  for (const p of st.pages) out.push(`  ▸ ${p.title}  → opens [${p.screen}]`)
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
    `${GLYPH[n.kind]} ${n.kind} · ${n.id}: ${n.title}${n.on.length > 0 ? `  (on ${n.on.join(', ')})` : ''}`,
    ...indent(n.body.trimEnd()),
  ]
}

function renderBlock(b: Block, byId: ById): string[] {
  if (b.type === 'prose') return [b.text.trim()]
  if (b.type === 'excerpt') {
    const out = [`excerpt (${b.src} · ${b.where})`]
    if (b.how !== undefined) out.push(`  how: ${b.how}`)
    out.push(...indent(b.text.trimEnd()))
    return out
  }
  if (b.type === 'table') {
    const out = [
      `| ${b.columns.join(' | ')} |`,
      `|${b.columns.map(() => '---').join('|')}|`,
      ...b.rows.map((r) => `| ${r.join(' | ')} |`),
    ]
    if (b.caption !== undefined) out.push(b.caption)
    return out
  }
  if (b.type === 'before-after') {
    const out = ['before and after']
    if (b.how !== undefined) out.push(`  how: ${b.how}`)
    for (const [name, side] of [
      ['before', b.before],
      ['after', b.after],
    ] as const)
      out.push(`  ${name} · ${side.where}`, ...indent(side.text.trimEnd()))
    return out
  }
  if (b.type === 'image')
    return [`image: ${b.alt} (${b.src})`, ...(b.caption === undefined ? [] : [b.caption])]
  return inlineHunks(b.refs, byId)
}

/** A `hunks` block in detail, printed where it sits, as it was before files were folded. */
function inlineHunks(refs: readonly string[], byId: ById): string[] {
  const out = ['Hunks, inline']
  for (const raw of refs) {
    if (byId === null) {
      out.push(`  ${raw}`)
      continue
    }
    const ref = parseHunkRef(raw)
    const found = resolveRef(byId, ref.id, ref.slice)
    if (!found.ok) {
      out.push(`  ${raw}  (${found.reason})`)
      continue
    }
    out.push(
      `  ${raw}  ${found.extract.hunk.header}`,
      ...found.extract.lines.map((l) => `    ${l}`),
    )
  }
  return out
}

/**
 * A figure as the page draws it: each side's label and where-from line, then the text
 * whole, with nothing marked in it.
 */
function renderFigure(f: Figure): string[] {
  const out = ['Figure']
  for (const side of f.sides)
    out.push(`  ${side.label} · ${side.where}`, ...indent(side.text.trimEnd()))
  return out
}
