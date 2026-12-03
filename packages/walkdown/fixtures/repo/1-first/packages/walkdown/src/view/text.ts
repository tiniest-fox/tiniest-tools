import type { Hunk } from '../git/hunks.ts'
import { indexHunks, resolveRef } from '../git/hunks.ts'
import type { Block, Note } from '../record/schema.ts'
import type { HunkRef } from '../record/walk.ts'
import type { Screen, View } from './model.ts'

/*
 * The view as text, screen by screen, for `walkdown read`. This is what the crit reads,
 * so it says what is on each screen and what opens from it, and nothing about how it
 * looks. A screen's header names its level and the screen it opens from, so a reader
 * can tell a top-page claim from one buried in a popout.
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
  page: 'PAGE',
  popout: 'POPOUT',
  own: 'PAGE OF ITS OWN',
  notes: 'NOTES PAGE',
}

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

const indent = (text: string, by = '    '): string[] => text.split('\n').map((l) => `${by}${l}`)

function renderScreen(s: Screen, byId: ReadonlyMap<string, Hunk> | null): string[] {
  const from = s.parent === null ? '' : ` · opens from [${s.parent}]`
  const nav = [
    s.prev === null ? null : `← previous [${s.prev.screen}]`,
    s.next === null ? null : `next → [${s.next.screen}]`,
  ]
    .filter((x) => x !== null)
    .join(' · ')
  const out: string[] = [
    `════ ${KIND_LABEL[s.kind]}  [${s.id}]  level ${s.level}${from}${nav === '' ? '' : ` · ${nav}`}`,
    s.title,
  ]
  if (s.line !== null) out.push(s.line)
  if (s.here !== null) out.push(`here: ${s.here}`)

  if (s.headline !== null) {
    out.push('', `Before: ${s.headline.before.trim()}`, `After: ${s.headline.after.trim()}`)
    if (s.headline.asked !== undefined) out.push(`Asked: ${s.headline.asked.trim()}`)
  }
  if (s.exposes.length > 0) {
    out.push('', 'What it exposes')
    for (const e of s.exposes) {
      const where = e.where === null ? '' : ` · ${e.where}`
      const opens = e.opens === null ? '' : `  → opens [${e.opens.screen}]`
      out.push(`  ${e.group}${where}${e.none ? ' (nothing)' : ''}: ${e.what}${opens}`)
    }
  }
  if (s.blocks.length > 0) out.push('', ...s.blocks.flatMap((b) => renderBlock(b, byId)))

  if (s.cards.length > 0) {
    out.push('', 'Cards')
    for (const c of s.cards) {
      const counts = [
        count(c.files, 'file'),
        count(c.stages, 'stage'),
        count(c.notes, 'note'),
        c.warnings > 0 ? count(c.warnings, 'warning') : null,
      ]
        .filter((x) => x !== null)
        .join(' · ')
      out.push(
        `  ▸ ${c.title}${c.line === null ? '' : ` — ${c.line}`}  (${counts})  → opens [${c.opens}]`,
      )
    }
  }
  s.stages.forEach((st, i) => {
    out.push('', `Stage ${i + 1} of ${s.stages.length}: ${st.title}`)
    if (st.line !== null) out.push(`  ${st.line}`)
    if (st.here !== null) out.push(`  here: ${st.here}`)
    if (st.blocks.length > 0)
      out.push(...st.blocks.flatMap((b) => renderBlock(b, byId).map((l) => `  ${l}`)))
    for (const r of st.rows) {
      const flags = [
        r.warning ? '▲' : null,
        r.notes > 0 ? count(r.notes, 'note') : null,
        r.files > 0 ? count(r.files, 'file') : null,
      ]
        .filter((x) => x !== null)
        .join(' · ')
      out.push(
        `  · ${r.title}${r.line === null ? '' : ` — ${r.line}`}${flags === '' ? '' : `  (${flags})`}  → opens [${r.opens}]`,
      )
    }
    if (st.hunks.length > 0) out.push(...renderHunks(st.hunks, byId).map((l) => `  ${l}`))
    if (st.notes.length > 0)
      out.push(...st.notes.flatMap((n) => renderNote(n).map((l) => `  ${l}`)))
  })

  if (s.hunks.length > 0) out.push('', ...renderHunks(s.hunks, byId))
  if (s.notes.length > 0) out.push('', ...s.notes.flatMap(renderNote))
  if (s.pages.length > 0) {
    out.push('', 'Pages opened over this one')
    for (const p of s.pages) out.push(`  ▸ ${p.title}  → opens [${p.screen}]`)
  }
  return out
}

function renderHunks(refs: readonly HunkRef[], byId: ReadonlyMap<string, Hunk> | null): string[] {
  const out = ['Hunks, folded']
  for (const ref of refs) {
    if (byId === null) {
      out.push(`  ${ref.raw}`)
      continue
    }
    const found = resolveRef(byId, ref.id, ref.slice)
    if (!found.ok) {
      out.push(`  ${ref.raw}  (${found.reason})`)
      continue
    }
    out.push(
      `  ${ref.raw}  ${found.extract.hunk.header}`,
      ...found.extract.lines.map((l) => `    ${l}`),
    )
  }
  return out
}

function renderNote(n: Note): string[] {
  const out = [
    `${GLYPH[n.kind]} ${n.kind}: ${n.title}${n.on.length > 0 ? `  (on ${n.on.join(', ')})` : ''}`,
  ]
  switch (n.kind) {
    case 'decision':
      out.push(`    chosen: ${n.chosen}`)
      for (const alt of n.setAside) out.push(`    set aside: ${alt.what} — ${alt.why}`)
      if (n.costs !== undefined) out.push(`    gives up: ${n.costs}`)
      break
    case 'drift':
      out.push(`    planned: ${n.plan}`, `    shipped: ${n.shipped}`)
      if (n.foundBy !== undefined) out.push(`    found by: ${n.foundBy}`)
      break
    case 'open':
      out.push(`    ${n.body}`)
      if (n.settles !== undefined) out.push(`    settled by: ${n.settles}`)
      break
    case 'warning':
      if (n.hides !== undefined) out.push(`    where it hides: ${n.hides}`)
      if (n.notice !== undefined) out.push(`    how you notice: ${n.notice}`)
      if (n.notCovered === true) out.push('    not covered by any test')
      if (n.body !== undefined) out.push(`    ${n.body}`)
      break
    case 'info':
      out.push(`    ${n.body}`)
      break
  }
  return out
}

function renderBlock(b: Block, byId: ReadonlyMap<string, Hunk> | null): string[] {
  if (b.type === 'prose') return [b.text.trim()]
  if (b.type === 'excerpt') {
    const out = [`excerpt (${b.src} · ${b.where})`]
    if (b.how !== undefined) out.push(`  how: ${b.how}`)
    if (b.tag !== undefined) out.push(`  ${b.tag}`)
    out.push(...indent(b.text.trimEnd()))
    if (b.read !== undefined && b.read.length > 0) {
      out.push(`  reads: ${b.read.map((r) => JSON.stringify(r)).join(', ')}`)
    }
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
  if (b.type === 'before-after') return renderBeforeAfter(b)
  if (b.type === 'image')
    return [`image: ${b.alt} (${b.src})`, ...(b.caption === undefined ? [] : [b.caption])]
  return renderHunks(b.refs.map(parseRef), byId)
}

// Same shape `parseHunkRef` returns, done here to keep `text.ts` off `record/walk.ts`'s
// throwing path: the schema already validated the string.
function parseRef(raw: string): HunkRef {
  const [id, slice] = raw.split(':')
  const [file, index] = (id ?? '').split('#')
  const [from, to] = (slice ?? '').split('-')
  return {
    raw,
    file: file ?? '',
    index: Number(index),
    id: id ?? raw,
    slice:
      from === undefined || from === '' || to === undefined
        ? null
        : { from: Number(from), to: Number(to) },
  }
}

/*
 * A long text before and after: the page opens the lines around each mark and folds the
 * rest, so the text does the same. Each mark reports the line and the word it starts at
 * on both sides, which is the number the walkthrough is about.
 */
function renderBeforeAfter(b: Extract<Block, { type: 'before-after' }>): string[] {
  const out = [`before and after${b.where === undefined ? '' : ` · ${b.where}`}`]
  if (b.how !== undefined) out.push(`  how: ${b.how}`)
  const sides = [
    ['before', b.before],
    ['after', b.after],
  ] as const
  if (b.marks === undefined || b.marks.length === 0) {
    for (const [name, text] of sides) out.push(`  ${name}:`, ...indent(text.trimEnd()))
    return out
  }
  for (const [name, text] of sides) {
    const lines = text.split('\n')
    out.push(`  ${name}: ${lines.length} lines, ${words(text)} words`)
    for (const mark of b.marks) {
      const needle = mark[name]
      const at = text.indexOf(needle)
      if (at < 0) {
        out.push(`    ${mark.label}: not found (${JSON.stringify(needle)})`)
        continue
      }
      const line = text.slice(0, at).split('\n').length
      out.push(`    ${mark.label}: line ${line}, word ${words(text.slice(0, at))}`)
      out.push(...lines.slice(Math.max(0, line - 2), line + 2).map((l) => `      ${l}`))
    }
  }
  return out
}

const words = (text: string): number => text.split(/\s+/).filter((w) => w !== '').length
