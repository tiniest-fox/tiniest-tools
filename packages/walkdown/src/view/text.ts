import { fields, formatReport, heading, section } from '@tiniestfox/kit/report'
import { replaceRefs } from '../record/refs.ts'
import { hopKey } from '@tiniestfox/kit/flow/graph'
import type { FileDir } from '@tiniestfox/kit/file-tree'
import { fileTree } from '@tiniestfox/kit/file-tree'
import type { ClaimKind } from '../record/schema.ts'
import { parseHunkRef } from '../record/walk.ts'
import type {
  AtlasEntry,
  AtlasView,
  BodyBlock,
  ChangedFile,
  CompareAnswer,
  CompareView,
  DataView,
  Drawn,
  FileChange,
  FilesView,
  FlowView,
  FoldedHunk,
  GuideConcept,
  GuideFile,
  GuideRow,
  GuideView,
  Header,
  HunkLine,
  LensView,
  OutlineNode,
  Page,
  PayloadView,
  Row,
  StageTable,
  Step,
  TermView,
  TextBlock,
  View,
  WalkStep,
  WalkTableView,
  WalkView,
} from './model.ts'
import {
  countsOf,
  fileFoot,
  guideWords,
  ideasByKind,
  lineTag,
  linesOf,
  opensFrame,
  previewName,
  previewTiles,
  lensPasses,
  rowsHeading,
  sameWords,
  stageWhere,
  STATUS_WORD,
  totalsWords,
} from './model.ts'
import type { PayloadDiff } from './payload.ts'
import { foldedText, foldLines } from './payload.ts'
import type { ShownText } from './whitespace.ts'

/*
 * The view as text, page by page, for `walkdown read`. This is what the crit reads, so it
 * says what is on each page, in the order the page draws it, and what opens from where —
 * nothing about how it looks. The outline comes first, as the page keeps it beside every
 * page, and each page's header names its level and its trail down the claim tree, so a
 * reader can tell a row on the top page from one three levels down.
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
  claim: 'PAGE',
}

/**
 * Markdown with each reference written as what a click on it does: its words, then the
 * page it opens, `the size guard [→ guard.size]`. A reference naming no claim is
 * its words alone, as the page draws it.
 */
type Refs = (markdown: string) => string

export function renderText(view: View): string {
  const md: Refs = (text) =>
    replaceRefs(text, (ref) => {
      const to = view.refs.get(ref.id)
      return to === undefined ? ref.words : `${ref.words} [→ ${to.page}]`
    })
  // With a header the commits are in it, on the top page, as the page draws them.
  const out: string[] = [
    heading(view.title, 'walkdown', view.header === null ? `head ${view.head}` : null),
  ]
  if (view.questions.length > 0) {
    out.push(
      ...section(
        'QUESTIONS',
        ['what this record promised to answer', 'never on the page'],
        view.questions.map((q, i) => `${i + 1}. ${q}`),
      ),
    )
  }
  out.push(...renderOutline(view))
  for (const page of view.pages) {
    out.push(...renderPage(page, md, page.kind === 'top' ? view.header : null))
  }
  if (view.glossary.length > 0) out.push(...renderGlossary(view.glossary, md))
  if (view.files.files.length > 0) out.push(...renderChanged(view.files))
  return formatReport(out)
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

/**
 * The header under the title and line, as the page draws it: the facts row a cell a line,
 * a cell with nothing in it left out, then why, and a diff's before and after, each label
 * hanging its markdown.
 */
function headerRows(h: Header, md: Refs): string[] {
  const facts: [string, string][] = [['Kind', h.kind]]
  if (h.change !== null) facts.push(['Change', h.change])
  facts.push(h.base === null ? ['Commit', h.head.sha] : ['Commits', `${h.base.sha}..${h.head.sha}`])
  if (h.prs.length > 0) {
    facts.push(['Pull requests', h.prs.map((pr) => `${pr.label} <${pr.url}>`).join('\n')])
  }
  return [
    ...fields(facts),
    '',
    ...hung('Why     ', md(h.motivation)),
    ...(h.before === null ? [] : hung('Before  ', md(h.before))),
    ...(h.after === null ? [] : hung('After   ', md(h.after))),
  ]
}

/**
 * The outline the page keeps beside every page: the pages as the claim tree, by address,
 * with the top page's section headings among its children, then after a rule the glossary
 * and the files, each with its count, as the page lists them. A record with few pages keeps
 * it in the `INDEX` menu alone, and says so.
 */
function renderOutline(view: View): string[] {
  const auto = [
    view.glossary.length === 0 ? null : `glossary · ${count(view.glossary.length, 'term')}`,
    view.files.files.length === 0 ? null : `files · ${view.files.files.length}`,
  ].filter((x) => x !== null)
  return section(
    'OUTLINE',
    [view.outlineStands ? null : 'in the INDEX menu only'],
    [...outlineLines(view.outline, 0), ...(auto.length === 0 ? [] : ['────', ...auto])],
  )
}

/**
 * The glossary page: each term with its aliases, its definition, and the claims whose prose
 * uses it. The marks themselves are not printed: every occurrence would be one.
 */
function renderGlossary(terms: readonly TermView[], md: Refs): string[] {
  const out: string[] = []
  for (const t of terms) {
    out.push('', t.aliases.length === 0 ? t.term : `${t.term} · also ${t.aliases.join(', ')}`)
    out.push(...indent(md(t.definition).trimEnd(), '  '))
    out.push(
      `  used in: ${t.usedIn.length === 0 ? 'nothing' : t.usedIn.map((l) => l.page).join(', ')}`,
    )
  }
  return section('GLOSSARY', ['[glossary]', count(terms.length, 'term')], out.slice(1))
}

/**
 * The files page: the changed files as `tree` draws them, each followed by the claims that
 * show it, which its tags open. A file no claim shows has none.
 */
function renderChanged(files: FilesView): string[] {
  const which = files.complete
    ? 'every file the commit changed'
    : 'only the files the record’s hunk ids name: pass --repo for every file the commit changed'
  const out = ['⌂']
  const walk = (d: FileDir<ChangedFile>, lead: string): void => {
    const kids = [
      ...d.dirs.map((dir) => ({ dir, file: null })),
      ...d.files.map((file) => ({ dir: null, file })),
    ]
    kids.forEach((k, i) => {
      const last = i === kids.length - 1
      const elbow = `${lead}${last ? '└── ' : '├── '}`
      if (k.dir !== null) {
        out.push(`${elbow}${k.dir.name}/`)
        walk(k.dir, `${lead}${last ? '    ' : '│   '}`)
      } else {
        const claims = k.file.file.claims
        out.push(`${elbow}${k.file.name}${claims.length === 0 ? '' : `  → ${claims.join(', ')}`}`)
      }
    })
  }
  walk(fileTree(files.files), '')
  return section('FILES', ['[files]', count(files.files.length, 'file'), which], out)
}

// A concept has no page: its entry scrolls the top page to it, and `read` says which it is.
const outlineLines = (n: OutlineNode, depth: number): string[] => [
  ...(n.section === null ? [] : [`${'  '.repeat(depth)}── ${n.section}`]),
  `${'  '.repeat(depth)}${n.page}${n.concept ? '  ↓ a concept on the top page' : ''}`,
  ...n.children.flatMap((c) => outlineLines(c, depth + 1)),
]

/** Where a claim runs, as the breadcrumb over its title or row: `where: a › b`. */
const whereLine = (context: readonly string[]): string[] =>
  context.length === 0 ? [] : [`where: ${context.join(' › ')}`]

function renderPage(p: Page, md: Refs, header: Header | null): string[] {
  const out: string[] = []
  if (p.trail.length > 0) {
    out.push(`trail: ${[...p.trail.map((l) => l.page), p.id].join(' › ')}`)
  }
  // The strip over the title carries the record's slug and nothing else.
  if (header !== null) out.push(header.slug)
  out.push(...whereLine(p.context))
  if (p.claimKind !== null) out.push(`${GLYPH[p.claimKind]} ${p.claimKind.toUpperCase()}`)
  out.push(p.title, ...(p.line === null ? [] : [md(p.line).trimEnd()]))
  if (header !== null) out.push('', ...headerRows(header, md))
  for (const block of p.body) out.push('', ...renderBlock(block, md))
  if (p.rows.length > 0) {
    out.push('', `${rowsHeading(p)} · ${p.rows.length}`)
    out.push(
      ...p.rows.flatMap((r) => {
        const opens = p.sections.find((s) => s.first === r.id)
        return [
          ...(opens === undefined ? [] : [`── ${opens.heading}`]),
          ...nested(rowLines(r, '· ', md)),
        ]
      }),
    )
  }
  if (p.guide !== null) out.push('', ...renderGuide(p.guide, md))
  if (p.files.length > 0) out.push('', ...renderFiles(p.files))
  const about = [
    `[${p.id}]`,
    `level ${p.level}`,
    p.prev === null ? null : `← previous [${p.prev.page}]`,
    p.next === null ? null : `next → [${p.next.page}]`,
  ]
  return section(`${KIND_LABEL[p.kind]} ${p.address}`, about, out)
}

/**
 * A row as the page draws it: its kind, address, title and line, the evidence its icons
 * carry, what a click does, and where it runs. A leaf's markdown follows it, indented, because the page
 * shows it in place under the row rather than on a page of its own.
 */
function rowLines(r: Row, lead: string, md: Refs): string[] {
  const evidence = evidenceOf(r)
  const kind = r.kind === null ? '' : `${GLYPH[r.kind]} ${r.kind.toUpperCase()} · `
  const does =
    r.opens !== null
      ? `→ opens [${r.opens}]`
      : r.concept !== null
        ? `↓ scrolls to concept ${conceptNo(r.concept)}`
        : r.shows !== null
          ? '⌄ shows in place'
          : ''
  const tail = `${evidence === '' ? '' : `  (${evidence})`}${does === '' ? '' : `  ${does}`}`
  // A line that is one line of text stays on the row's own; one holding a list hangs under it.
  // A claim with no line is its title alone.
  const line = r.line === null ? null : md(r.line).trimEnd()
  const head =
    line === null
      ? [`${lead}${kind}${r.id}  ${r.title}${tail}`]
      : line.includes('\n')
        ? [`${lead}${kind}${r.id}  ${r.title}${tail}`, ...hung('  — ', line)]
        : [`${lead}${kind}${r.id}  ${r.title} — ${line}${tail}`]
  // Where it runs follows the row's first line, as its preview does: over it, as the page
  // draws it, it would read as the foot of the row before.
  return [
    ...head.slice(0, 1),
    ...whereLine(r.context).map((l) => `  ${l}`),
    ...head.slice(1),
    ...previewLine(r),
    ...(r.shows === null ? [] : indent(md(r.shows).trimEnd(), '      ')),
  ]
}

/** A file's or a concept's counts as the guide draws them: `+12 −3`, a side with nothing left out. */
const countsWords = (c: { readonly added: number; readonly removed: number }): string =>
  [c.added > 0 ? `+${c.added}` : null, c.removed > 0 ? `−${c.removed}` : null]
    .filter((x) => x !== null)
    .join(' ')

/** A concept's number as its header draws it: `02`. */
const conceptNo = (n: number): string => String(n).padStart(2, '0')

/**
 * The guide, as the top page draws it under its flow: the claims about the whole change,
 * the tabs with the totals at their right, then each concept under its number with its
 * claims and its files as a tree, and after them the other tab's list of every claim by kind.
 * The page shows a claim's frame and a file's code only once it is opened, one at a time;
 * `read` prints each opened, under its row.
 */
function renderGuide(g: GuideView, md: Refs): string[] {
  const words = guideWords(g)
  const out = [
    `Guide · ${count(g.concepts.length, 'concept')} · ${totalsWords(g.totals)}`,
    '  at rest, no code and no long prose: a claim or a file opens in place, one at a time',
  ]
  if (g.whole.length > 0) {
    out.push('', `  ${words.whole} · ${g.whole.length}`)
    out.push(...g.whole.flatMap((row) => nested(guideRowLines(row, md), '    ')))
  }
  out.push(
    '',
    `  Tabs · ${words.tab} · ${count(g.listed, 'file')}, up on arrival · Ideas · ${g.ideas.length}`,
  )
  if (g.tally !== null) {
    const { added, modified, deleted } = g.tally
    out.push(
      `  ${added} ${STATUS_WORD.added} · ${modified} ${STATUS_WORD.modified} · ${deleted} ${STATUS_WORD.deleted}`,
    )
  }
  for (const c of g.concepts) out.push('', ...nested(conceptLines(c, g.diff, md)))
  out.push('', `  Ideas · ${g.ideas.length}, by kind, each tagged with where the guide lists it`)
  for (const group of ideasByKind(g)) {
    out.push(`    ${group.heading} · ${group.ideas.length}`)
    for (const idea of group.ideas) {
      const where =
        idea.concept === null ? words.whole.toLowerCase() : `concept ${conceptNo(idea.concept)}`
      const does = idea.opened === null ? `→ opens [${idea.row.id}]` : '⌄ opens in place'
      out.push(
        `      · ${idea.row.id}  [${where}]${opensFrame(idea) || idea.opened === null ? `  ${does}` : ''}`,
      )
    }
  }
  return out
}

/**
 * A claim as the guide lists it. One that opens its page is the full row every page draws,
 * the one row at rest that carries a sentence; one that opens in place is its kind and title
 * alone, with what its frame holds printed under it.
 */
function guideRowLines(g: GuideRow, md: Refs): string[] {
  const r = g.row
  if (g.opened === null) return rowLines(r, '· ', md)
  const kind = r.kind === null ? '' : `${GLYPH[r.kind]} ${r.kind.toUpperCase()} · `
  const tag = g.opened.figure === null ? '' : ` · ${g.opened.figure}`
  return [
    `· ${kind}${r.id}  ${r.title}${opensFrame(g) ? `  ⌄ opens in place${tag}` : ''}`,
    ...(r.line === null ? [] : hung('    ', md(r.line).trimEnd())),
    // A block of markdown is one string of several lines, each of which sits in the frame.
    ...g.opened.body.flatMap((block) => [
      '',
      ...nested(
        renderBlock(block, md).flatMap((l) => l.split('\n')),
        '    ',
      ),
    ]),
    ...(g.opened.files.length === 0 ? [] : ['', ...nested(renderFiles(g.opened.files), '    ')]),
    ...(g.opened.body.length + g.opened.files.length > 0 ? [''] : []),
  ]
}

/** A concept: its header, its claims, then its files as the tree the page draws. */
function conceptLines(c: GuideConcept, diff: boolean, md: Refs): string[] {
  const counts = c.counts === null ? '' : ` · ${countsWords(c.counts)}`
  const out = [
    `${conceptNo(c.n)}  ${c.id}  ${c.title}${c.step === null ? '' : ` · flow ${c.step}`} · ${count(c.files.length, 'file')}${counts}`,
    ...(c.line === null ? [] : hung('    ', md(c.line).trimEnd())),
  ]
  if (c.rows.length > 0) out.push(...c.rows.flatMap((row) => nested(guideRowLines(row, md))))
  const walk = (d: GuideConcept['tree'], lead: string): void => {
    const kids = [
      ...d.dirs.map((dir) => ({ dir, file: null })),
      ...d.files.map((file) => ({ dir: null, file })),
    ]
    kids.forEach((k, i) => {
      const last = i === kids.length - 1
      const elbow = `${lead}${last ? '└── ' : '├── '}`
      const under = `${lead}${last ? '    ' : '│   '}`
      if (k.dir !== null) {
        out.push(`${elbow}${k.dir.name}/`)
        walk(k.dir, under)
      } else {
        out.push(
          ...guideFileLines(k.file.file, k.file.name, diff).map((l, n) =>
            n === 0 ? `${elbow}${l}` : `${under}${l}`.trimEnd(),
          ),
        )
      }
    })
  }
  out.push('  ⌂')
  walk(c.tree, '  ')
  return out
}

/**
 * A file's row, its sentence, and the code it opens onto: each chosen run numbered as the
 * page numbers it, a change's lines signed, `⋯ N lines` where lines are left out, and the
 * foot that says how much of the file that is. Without the repository the lines are named
 * and not read.
 */
function guideFileLines(f: GuideFile, name: string, diff: boolean): string[] {
  const status = f.status === null ? '' : `  ${STATUS_WORD[f.status]}`
  const counts = f.counts === null ? '' : `  ${countsWords(f.counts)}`
  const out = [`${name}${status}${counts}`, `  ${f.says}`]
  if (f.parts === null) {
    const named = f.refs.length === 0 ? (diff ? 'every hunk' : 'the whole file') : f.refs.join(', ')
    return [...out, `  opens onto ${named}: not read, pass --repo`]
  }
  const width = Math.max(
    1,
    ...f.parts.flatMap((p) => p.lines.map((l) => String(l.new ?? l.old ?? 0).length)),
  )
  const sign = { context: ' ', added: '+', removed: '−' } as const
  out.push(`  opens onto${f.whole ? ', whole, in a frame that scrolls' : ''}`)
  for (const part of f.parts) {
    if (part.gap !== null) out.push(`    ${' '.repeat(width)} ⋯ ${count(part.gap, 'line')}`)
    for (const l of part.lines) {
      const n = String(l.new ?? l.old ?? '').padStart(width)
      out.push(`    ${n} ${diff ? `${sign[l.kind]} ` : ''}${l.text}`.trimEnd())
    }
  }
  const foot = fileFoot(f, diff)
  return foot === null ? out : [...out, `  ${foot}`]
}

/** The evidence a row's icons carry, in words: `⇄ 1 tradeoff · 3 files`. */
function evidenceOf(r: Row): string {
  return [
    ...r.claims.map((n) =>
      n.kind === 'plain'
        ? count(n.count, 'plain claim')
        : `${GLYPH[n.kind]} ${count(n.count, n.kind)}`,
    ),
    r.files > 0 ? count(r.files, 'file') : null,
  ]
    .filter((x) => x !== null)
    .join(' · ')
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
  if (b.kind === 'walkthrough') return renderWalk(b.walk, md)
  if (b.kind === 'snippet') return renderSnippet(b, md)
  if (b.kind === 'excerpt') {
    return [
      ...textLines(b.block, 'Excerpt', md),
      ...(b.how === null ? [] : hung('  how: ', md(b.how))),
    ]
  }
  if (b.kind === 'cases') return renderCases(b, md)
  if (b.kind === 'sketch') return renderSketch(b, md)
  if (b.kind === 'data') return renderData(b.data, md)
  if (b.kind === 'compare') return renderCompare(b.compare, md)
  if (b.kind === 'atlas') return renderAtlas(b.atlas, md)
  return renderFigure(b.figure, b.shown, md)
}

const SRC_WORD = { captured: 'as written', derived: 'derived' } as const

/**
 * A quoted text as the page draws it, its head and then its lines, numbered as an
 * annotation counts them: the page draws no numbers, but an author annotating a diff needs
 * them. A diff's lines are signed `−` and `+`. Each annotation's claim follows as its row,
 * led by its lines, where the page draws it beside them.
 */
function textLines(t: TextBlock, name: string, md: Refs): string[] {
  const n = t.annotations.length
  const head = [
    name,
    ...(t.src === null ? [] : [SRC_WORD[t.src]]),
    t.where,
    ...(t.text.diff ? ['diff'] : []),
    ...(n === 0 ? [] : [`annotated, ${count(n, 'annotation')} beside the text`]),
  ].join(' · ')
  const width = String(t.text.rows.length).length
  const sign = { context: ' ', added: '+', removed: '−' } as const
  return [
    head,
    ...t.text.rows.map((r, i) =>
      `  ${String(i + 1).padStart(width)} ${t.text.diff ? `${sign[r.kind]} ` : ' '}${r.text}`.trimEnd(),
    ),
    ...t.annotations.flatMap((a) => nested(rowLines(a.row, `${a.tag ?? ''}  `, md))),
  ]
}

/** Every case in the order written, the first being the one the page opens on. */
function renderCases(b: Extract<BodyBlock, { kind: 'cases' }>, md: Refs): string[] {
  return [
    `Cases · ${count(b.cases.length, 'case')}, picked from buttons, the first open`,
    ...(b.how === null ? [] : hung('  how: ', md(b.how))),
    ...b.cases.flatMap((c, i) => [
      `  case ${i + 1} · ${c.name}`,
      ...c.blocks.flatMap((t) => nested(textLines(t, 'Text', md), '    ')),
    ]),
  ]
}

const MARK = { yes: '✓ ', no: '✕ ', mixed: '◐ ' } as const

/**
 * A comparison as the page draws it: each aspect with every option's answer, the left
 * option's first, then what they share, then the lines under the figure. The page faces
 * the left option with one other at a time when there are lenses; `read` prints them all,
 * and says which lens opens.
 */
function renderCompare(c: CompareView, md: Refs): string[] {
  const facing = c.decision
    ? `a decision: ${c.left}, chosen, against ${count(c.others.length, 'option')} set aside`
    : `${count(c.others.length + 1, 'peer')}, ${c.left} on the left`
  const answer = (a: CompareAnswer): string[] => {
    const mark = a.mark === null ? '' : MARK[a.mark]
    const lead = `    ${a.option} · ${mark}${a.verdict}${a.fails ? ' · set aside on this' : ''}`
    return a.explanation === null ? [lead] : [lead, ...hung('      ', md(a.explanation))]
  }
  return [
    ['Compare', ...(c.heading === null ? [] : [c.heading]), facing].join(' · '),
    ...(c.lenses.length === 0 ? [] : [`  lenses: ${c.lenses.join(' · ')}, the first open`]),
    ...c.rows.flatMap((r) => [`  ${r.name}`, ...[r.left, ...r.others].flatMap(answer)]),
    ...c.shared.flatMap((s) => [
      `  ${s.name} · ${sameWords(c)}`,
      ...hung('      ', md(s.explanation)),
    ]),
    ...c.others.flatMap((o) =>
      o.because === null ? [] : hung(`  set aside because, facing ${o.name}: `, md(o.because)),
    ),
    ...(c.cost === null ? [] : hung('  cost: ', md(c.cost))),
  ]
}

/**
 * An atlas: each entry as its card draws it, under its group's heading as the rail lists it.
 * The page shows one card at a time, the first when it opens; `read` prints every card.
 */
function renderAtlas(a: AtlasView, md: Refs): string[] {
  const first = a.entries[0]?.row.id
  const head = [
    'Atlas',
    ...(a.heading === null ? [] : [a.heading]),
    `${a.entries.length} ${a.entries.length === 1 ? 'entry' : 'entries'}${first === undefined ? '' : `, ${first} picked when the page opens`}`,
  ].join(' · ')
  const out = [head]
  if (a.attributes.length > 0) out.push(`  attributes: ${a.attributes.join(' · ')}`)
  let group: string | null = null
  for (const e of a.entries) {
    if (e.group !== null && e.group !== group) out.push(`  ── ${e.group}`)
    group = e.group
    out.push(...nested(entryLines(e, md)))
  }
  return out
}

/** One atlas card: the entry's row, its values, its paragraph, its files and its excerpt. */
function entryLines(e: AtlasEntry, md: Refs): string[] {
  const r = e.row
  const kind = r.kind === null ? '' : `${GLYPH[r.kind]} ${r.kind.toUpperCase()} · `
  const evidence = evidenceOf(r)
  const tail = `${evidence === '' ? '' : `  (${evidence})`}${r.opens === null ? '' : `  → opens [${r.opens}]`}`
  const line = r.line === null ? null : md(r.line).trimEnd()
  const head =
    line === null || line.includes('\n')
      ? [`· ${kind}${r.id}  ${r.title}${tail}`, ...(line === null ? [] : hung('  — ', line))]
      : [`· ${kind}${r.id}  ${r.title} — ${line}${tail}`]
  return [
    ...head,
    ...e.values.map((v) => `    ${v.name}: ${v.value ?? '—'}`),
    ...(e.about === null ? [] : hung('    about: ', md(e.about))),
    ...(e.files.length === 0 ? [] : [`    files: ${e.files.join(' · ')}`]),
    ...(e.excerpt === null ? [] : nested(codeBlock(e.excerpt), '    ')),
  ]
}

/** A sketch, with each group's claim and the code it links to. */
function renderSketch(b: Extract<BodyBlock, { kind: 'sketch' }>, md: Refs): string[] {
  const t = b.block
  const width = String(t.text.rows.length).length
  return [
    `Sketch · ${t.where} · pseudo-code, ${count(t.annotations.length, 'group')} beside it`,
    ...t.text.rows.map((r, i) => `  ${String(i + 1).padStart(width)}  ${r.text}`.trimEnd()),
    ...t.annotations.flatMap((a, i) =>
      nested(rowLines(a.row, `${a.tag ?? ''}  `, md)).concat(
        (b.links[i] ?? []).map((ref) => `      → ${ref}`),
      ),
    ),
  ]
}

/**
 * A data table whole, every row, with its numbers right-aligned as GFM marks a column,
 * and the chart drawn into it said in its head: the chart holds nothing the table does not.
 */
function renderData(d: DataView, md: Refs): string[] {
  const chart =
    d.chart === null
      ? null
      : `${d.chart.kind} chart of ${d.chart.series.map((i) => d.columns[i]?.name ?? '').join(', ')}${d.chart.kind === 'bar' ? `, ${d.chart.scale} scale` : `, per ${d.columns[0]?.name ?? 'row'}`}`
  return [
    ['Table', d.file, count(d.rows.length, 'row'), ...(chart === null ? [] : [chart])].join(' · '),
    `  note: ${d.note}`,
    ...nested([
      `| ${d.columns.map((c) => c.name).join(' | ')} |`,
      `|${d.columns.map((c) => (c.numeric ? '---:' : '---')).join('|')}|`,
      ...d.rows.map((r) => `| ${r.map((c) => c.replaceAll('|', '\\|')).join(' | ')} |`),
    ]),
    ...(d.caption === null ? [] : hung('  ', md(d.caption))),
  ]
}

/**
 * A flow's steps in reading order, each with its number, then Split's map: its hops, with
 * their labels, since the page writes those on the map and nowhere in the steps. Rail,
 * Split or Fan is said once, at the top, because the page draws one of them from the same
 * steps. A fan is its start, then its readers, unnumbered as
 * the page draws them; its hops all leave the start, so they are not listed. A fan with
 * spans is drawn as Split, so a fan here has none.
 */
function renderFlow(f: FlowView, md: Refs): string[] {
  const labels = f.steps.length - f.numbered
  const n = f.lenses.length
  const lenses = f.named ? ` · ${n} ${n === 1 ? 'lens' : 'lenses'}` : ''
  // With no lenses written, the whole flow's one lens has its START and ENDs among the steps.
  const whole = f.named ? null : (f.lenses[0] ?? null)
  if (f.shape === 'fan') {
    const [start, ...readers] = f.steps
    return [
      `Flow · a fan from one step to ${count(readers.length, 'reader')}${lenses}, drawn as Fan`,
      ...nested([
        ...lensLines(f),
        ...(start === undefined ? [] : stepLines(start, 'From  ', '', md)),
        ...readers.flatMap((s) => stepLines(s, '· ', 'Label  ', md)),
        ...(whole === null ? [] : ['END at the foot of the stem']),
      ]),
      ...payloadLines(f, md),
    ]
  }
  const shape = f.shape === 'rail' ? 'a straight line, drawn as Rail' : 'branching, drawn as Split'
  const spans = f.spans.length > 0 ? ` · ${count(f.spans.length, 'span')}` : ''
  const out = [
    `Flow · ${count(f.numbered, 'step')}${labels > 0 ? ` · ${count(labels, 'label')}` : ''}${spans}${lenses} · ${shape}`,
    ...nested(lensLines(f)),
  ]
  const first = whole?.start ?? null
  if (first !== null) out.push(`  START → ${stepRef(f, first)}`)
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
    const ends = whole?.ends.includes(s.id) === true ? ['  → END'] : []
    for (const l of [...renderStep(s, f.numbered, md), ...ends]) {
      out.push(l === '' ? `  ${bars()}`.trimEnd() : `  ${bars()}${l}`)
    }
    for (const sp of f.spans.filter((x) => x.steps.at(-1) === s.id).toReversed()) {
      depth -= 1
      out.push(`  ${bars()}└ end of ${sp.name}`)
    }
  }
  return [...out, ...mapLines(f), ...payloadLines(f, md)]
}

/**
 * Split's map as its hops: each with its label, and a loop's hop back as `↺`. A rail's
 * hops are its steps in order, so it has none to list.
 */
function mapLines(f: FlowView): string[] {
  if (f.shape !== 'split') return []
  return [
    '  Map · its hops',
    ...f.hops.map(
      (h) =>
        `    ${stepRef(f, h.from)} ${h.back ? '↺' : '→'} ${stepRef(f, h.to)}${h.label === null ? '' : `  ${h.label}`}`,
    ),
  ]
}

/** A cell's or a field's key as an address writes it: `answer 1.applicability`, `route`. */
const addressOf = (key: string): string => key.replace('\n', '.')

/**
 * A walkthrough: its table as the page pins it, every cell its placeholder, then its steps in
 * reading order, each with its text, its key lines, what it reads and writes, and its options
 * as their cards draw them — label, rule, what it means, what it pins down and where it leads.
 * An outcome ends with its example. The page shows one step at a time; `read` prints them all.
 */
function renderWalk(w: WalkView, md: Refs): string[] {
  const questions = w.steps.filter((s) => s.row === null && s.options.length > 0).length
  const outcomes = w.steps.filter((s) => s.options.length === 0).length
  const out = [
    `Walkthrough · ${count(w.numbered, 'step')} · ${count(questions, 'question')} · ${count(outcomes, 'outcome')}, walked one step at a time`,
  ]
  if (w.table !== null) out.push(...nested(tableLines(w.table)))
  for (const s of w.steps) out.push('', ...nested(walkStepLines(w, s, md)))
  return out
}

/** A placeholder as `read` writes it: a range as itself, what a cell holds in `<…>`. */
const holder = (p: { kind: string; text: string }): string =>
  p.kind === 'range' ? p.text : `<${p.text}>`

function tableLines(t: WalkTableView): string[] {
  const named = (list: WalkTableView['input']) =>
    list.map((f) => `${f.name}  ${holder(f.placeholder)}`)
  return [
    `Table · ${t.file} · pinned beside the step`,
    ...nested([
      ...named(t.input),
      `${t.heading ?? ''} | ${t.columns.map((c) => c.head).join(' | ')}`.trim(),
      ...t.rows.map(
        (r) =>
          `${r.name} | ${r.cells.map((c) => (c === null ? '—' : holder(c.placeholder))).join(' | ')}`,
      ),
      ...named(t.fields),
    ]),
  ]
}

function walkStepLines(w: WalkView, s: WalkStep, md: Refs): string[] {
  const kind =
    s.options.length === 0
      ? 'Outcome'
      : s.row === null
        ? 'Question'
        : `Step ${s.n} of ${w.numbered}`
  // A step draws its heading, then its claim's line and body, or those of the claim a label
  // opens, and opens its page: none of a row's evidence.
  const r = s.row
  const out =
    r === null
      ? labelLine({ label: s.label }, `${kind}  `)
      : [`${kind}  ${r.id}  ${r.title}${r.opens === null ? '' : `  → opens [${r.opens}]`}`]
  if (s.line !== null) out.push(...hung('  ', md(s.line).trimEnd()))
  for (const text of s.body) out.push(...indent(md(text).trim(), '  '))
  if (s.code.length > 0)
    out.push(...nested(['code, key lines only', ...s.code.flatMap((h) => nested(codeBlock(h)))]))
  const marks = [
    s.reads.length > 0 ? `reads ${s.reads.map(addressOf).join(', ')}` : null,
    s.writes.length > 0 ? `writes ${s.writes.map(addressOf).join(', ')}` : null,
  ].filter((x) => x !== null)
  if (marks.length > 0) out.push(`  ${marks.join(' · ')}`)
  const several = s.options.length > 1
  for (const o of s.options) {
    const to = w.steps.find((t) => t.id === o.to)
    const where = to?.n == null ? o.to : `step ${to.n}  ${o.to}`
    const head = [several ? (o.label ?? '') : 'continue', o.rule].filter(
      (x) => x !== null && x !== '',
    )
    out.push(`  ▸ ${head.join(' · ')}  → ${where}`)
    if (o.means !== null) out.push(...hung('      means: ', md(o.means)))
    if (o.narrows.length > 0) {
      out.push(`      pins ${o.narrows.map((n) => `${addressOf(n.key)} ${n.text}`).join(', ')}`)
    }
  }
  // The page shows the one for the way the walk came in, or else the outcome's own.
  for (const e of s.examples) {
    out.push(`  for example${e.from === null ? '' : `, from ${e.from}`}: “${e.input}”`)
    if (e.values !== null) out.push(`      ${e.values}`)
    if (e.outcome !== null) out.push(...hung('      ', md(e.outcome)))
  }
  return out
}

/** A step as a lens names it: `step 2`, or a label's or a fan reader's address. */
function stepRef(f: FlowView, id: string): string {
  const n = f.shape === 'fan' ? null : (f.steps.find((s) => s.id === id)?.n ?? null)
  return n === null ? id : `step ${n}`
}

/**
 * One line per lens written, as its button: the steps and hops it lights, where START and
 * END sit, and whether it carries a payload. The first is the one the page opens on.
 */
function lensLines(f: FlowView): string[] {
  if (!f.named) return []
  const fan = f.shape === 'fan'
  return f.lenses.map((l, i) => {
    const lit = fan ? l.steps.slice(l.steps[0] === f.steps[0]?.id ? 1 : 0) : l.steps
    const short = (id: string) => stepRef(f, id).replace(/^step /, '')
    const names = lit.map(short)
    // A fan's lit hops are its lit readers', so only another shape lists them.
    const hops = f.hops
      .filter((h) => l.hops.has(hopKey(h.from, h.to)))
      .map((h) => `${short(h.from)} → ${short(h.to)}`)
    const parts = [
      `Lens ${l.name ?? ''}${i === 0 ? ' (picked on open)' : ''}`,
      `${fan ? 'readers' : 'steps'} ${names.join(', ')}`,
      ...(fan || hops.length === 0 ? [] : [`hops ${hops.join(', ')}`]),
      ...(l.start === null ? [] : [`START ${stepRef(f, l.start)}`]),
      ...(fan
        ? ['END at the foot of the stem']
        : // A lens that ends only by a loop back has no END.
          l.ends.length === 0
          ? []
          : [`END ${l.ends.map((id) => stepRef(f, id)).join(', ')}`]),
      ...(l.payload === null ? [] : ['payload']),
    ]
    return parts.join(' · ')
  })
}

/**
 * Each lens's payload, after the steps, as the lens's column reads it: `START` and the
 * input, each step the lens shows with its stage under it, then `END` and the outcome.
 * Round a loop it reads on as one list: a step an earlier run reached is a back-line, `↑`,
 * with the lens's note for it and its stage, and one first reached on a later run is a
 * step like any other. No pass is named, as the page names none.
 */
function payloadLines(f: FlowView, md: Refs): string[] {
  return f.lenses.flatMap((l) =>
    l.payload === null ? [] : ['', ...renderPayload(f, l, l.payload, md)],
  )
}

function renderPayload(f: FlowView, l: LensView, p: PayloadView, md: Refs): string[] {
  const runs = lensPasses(f, l)
  const out = [`Payload · ${l.name === null ? 'whole flow' : `lens ${l.name}`}`]
  if (l.start !== null) out.push('  START')
  if (p.input !== null) {
    out.push(`  payload · in${p.input.value === null ? '' : ` · ${p.input.value}`}`)
    out.push(...diffText(p.input.diff))
  }
  const fan = f.shape === 'fan'
  for (const run of runs) {
    for (const { step, stage, again } of run.steps) {
      const at =
        step.n === null || fan ? `· ${step.label?.text ?? step.id}` : `Step ${step.n}  ${step.id}`
      out.push(`  ${at}${again ? '  ↑' : ''}`)
      const note = again ? l.again.get(step.id) : undefined
      if (note !== undefined) out.push(...hung('    note: ', md(note)))
      if (stage === null) continue
      out.push(
        `    payload · ${stageWhere(stage)}${stage.value === null ? '' : ` · ${stage.value}`}`,
      )
      if (stage.does !== null) out.push(...hung('      does: ', md(stage.does)))
      out.push(...diffText(stage.diff))
      if (stage.table !== null) out.push(...stageTableLines(stage.table))
    }
  }
  if (l.ends.length > 0) out.push('  END')
  if (p.outcome !== null) out.push(...hung('  OUT · ', md(p.outcome)))
  return out
}

/**
 * A stage's table as the page draws it, a row per candidate. A cell that differs from the
 * table the step received is in `⟦ ⟧`, where the page tints it.
 */
function stageTableLines(t: StageTable): string[] {
  const said = t.rows.some((r) => r.cells.some((c) => c.changed)) ? ', what changed in ⟦ ⟧' : ''
  return [
    `      table${said}`,
    `        | ${[t.heading, ...t.columns.map((c) => c.name)].join(' | ')} |`,
    ...t.rows.map(
      (r) =>
        `        | ${[r.name, ...r.cells.map((c) => (c.changed ? `⟦${c.text}⟧` : c.text))].join(' | ')} |`,
    ),
  ]
}

/**
 * A stage's data as the page draws it: only what changed, `+` and `-` on the lines the
 * step added and removed with two lines of context, the rest folded. Text has no tints, so
 * the marks carry it. A step that changed nothing says so, and a payload with nothing to
 * diff against is printed whole.
 */
function diffText(d: PayloadDiff): string[] {
  if (d.kind === 'none') return []
  if (d.kind === 'unchanged') return ['      payload unchanged by this step']
  if (d.kind === 'whole') return d.lines.map((l) => `        ${l.text}`)
  return foldLines(d.lines).map((l) =>
    'skipped' in l
      ? `      ${foldedText(l)}`
      : `      ${l.mark === 'add' ? '+' : l.mark === 'del' ? '-' : ' '} ${l.text}`,
  )
}

/** A label step: its words, where they are from, and the page it opens, if any. */
function labelLine(s: Pick<Step, 'label'>, lead: string): string[] {
  const l = s.label
  if (l === null) return []
  const where = l.where === null ? '' : ` · ${l.where}`
  return [`${lead}${l.text}${where}${l.opens === null ? '' : `  → opens [${l.opens}]`}`]
}

/** A fan's start or reader: its row, or its label, then its code. */
const stepLines = (s: Step, lead: string, tag: string, md: Refs): string[] => [
  ...(s.row === null ? labelLine(s, `${lead}${tag}`) : rowLines(s.row, lead, md)),
  ...nested(stepCode(s)),
]

const refsOf = (hs: readonly FoldedHunk[]): string => hs.map((h) => h.ref).join('\n')

/**
 * A step's code, each block whole as Rail and the reading column draw it. The key lines a
 * map's station draws are marked `▸`.
 */
function stepCode(s: Step): string[] {
  if (s.code === null) return []
  // Key lines written alone are the whole code, and marking every line would say nothing.
  const alone = refsOf(s.code.key) === refsOf(s.code.lines)
  const key = new Set(
    alone
      ? []
      : s.code.key.flatMap((h) => linesOf(h).map((l) => `${parseHunkRef(h.ref).id}\n${l.at}`)),
  )
  const said = key.size > 0 ? ', the station’s key lines marked ▸' : ''
  return [
    `code${said}`,
    ...s.code.lines.flatMap((h) =>
      nested(codeBlock(h, (l) => key.has(`${parseHunkRef(h.ref).id}\n${l.at}`))),
    ),
  ]
}

/**
 * A code block as the page opens it, on `code`: its file and the new file's lines, the
 * removed ones left out, `+` where the page tints an added line and `⋯` between runs. The
 * `diff` a click away is counted in the head, as the switch counts it.
 */
function codeBlock(h: FoldedHunk, marked: (l: HunkLine) => boolean = () => false): string[] {
  if (h.state === 'unread') return [`Code · ${h.ref}`]
  if (h.state === 'missing') return [`Code · ${h.ref}  (${h.reason})`]
  const shown = h.runs.map((r) => r.filter((l) => l.kind !== 'removed')).filter((r) => r.length > 0)
  const width = Math.max(1, ...shown.flat().map((l) => String(l.new ?? 0).length))
  const gutter = shown.flat().some(marked)
  const n = countsOf([h])
  // A whole file is drawn with its path alone; where the page has its switch, a source block says its commit.
  const tag = h.source?.whole === true ? null : lineTag(linesOf(h))
  const tail =
    h.source === null ? `diff +${n.added} −${n.removed}` : `@ ${h.source.sha.slice(0, 7)}`
  const out = [`Code · ${parseHunkRef(h.ref).file}${tag === null ? '' : ` ${tag}`} · ${tail}`]
  const mark = (l: HunkLine) => (gutter ? (marked(l) ? '▸ ' : '  ') : '')
  for (const [i, run] of shown.entries()) {
    if (i > 0) out.push(`  ${' '.repeat(width + (gutter ? 2 : 0))}   ⋯`)
    for (const l of run) {
      const sign = l.kind === 'added' ? '+' : ' '
      out.push(`  ${mark(l)}${String(l.new ?? '').padStart(width)} ${sign} ${l.text}`.trimEnd())
    }
  }
  return out
}

/**
 * A snippet: each block as it opens, and with annotations, each annotation's claim as its row, led by
 * the lines it is about. The page draws them beside the code, level with those lines.
 */
function renderSnippet(b: Extract<BodyBlock, { kind: 'snippet' }>, md: Refs): string[] {
  const head =
    b.annotations.length === 0
      ? 'Snippet'
      : `Snippet · annotated, ${count(b.annotations.length, 'annotation')} beside the code`
  return [
    head,
    ...nested(b.code.flatMap((h) => codeBlock(h))),
    ...b.annotations.flatMap((n) =>
      nested(rowLines(n.row, `${n.tag ?? `lines ${n.from}–${n.to}`}  `, md)),
    ),
  ]
}

function renderStep(s: Step, of: number, md: Refs): string[] {
  const out =
    s.row === null ? labelLine(s, 'Label  ') : rowLines(s.row, `Step ${s.n} of ${of}  `, md)
  out.push(...nested(stepCode(s)))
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
    ...linesOf(h)
      .flatMap((l) => [l.old ?? 0, l.new ?? 0])
      .map((n) => String(n).length),
  )
  const col = (n: number | null): string => (n === null ? '' : String(n)).padStart(width)
  const mark = { context: ' ', added: '+', removed: '-' } as const
  return [
    h.source === null ? `${h.ref}  ${h.header}` : `${h.ref}  @ ${h.source.sha.slice(0, 7)}`,
    ...h.runs.flatMap((run, i) => [
      ...(i > 0 ? [`  ${' '.repeat(2 * width + 1)}  ⋯`] : []),
      ...run.map((l) => `  ${col(l.old)} ${col(l.new)}  ${mark[l.kind]}${l.text}`.trimEnd()),
    ]),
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
function renderFigure(f: Drawn, shown: readonly ShownText[] | null, md: Refs): string[] {
  if (f.type === 'excerpt') {
    const text = shown?.[0]
    const out = [
      `Excerpt · ${f.src === 'derived' ? 'derived' : 'as written'} · ${f.where}${text === undefined ? '' : ` · ${SHOWN} · ${text.bytes} B`}`,
    ]
    if (f.how !== undefined) out.push(...hung('  how: ', md(f.how)))
    return [...out, ...(text === undefined ? indent((f.text ?? '').trimEnd()) : shownLines(text))]
  }
  if (f.type === 'table') {
    const columns = f.columns ?? []
    return [
      'Table',
      ...nested([
        `| ${columns.join(' | ')} |`,
        `|${columns.map(() => '---').join('|')}|`,
        // A cell's own line breaks would end its row, so they are written as GFM writes them.
        ...(f.rows ?? []).map(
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
  if (f.type === 'gallery') return renderGallery(f, md)
  return [
    `Image · ${f.alt} (${srcOf(f.src)})`,
    ...(f.caption === undefined ? [] : hung('  ', md(f.caption))),
  ]
}

// A built page carries a picture itself as a data URL; `read` names it by its alt.
const srcOf = (src: string): string => (src.startsWith('data:') ? 'embedded' : src)

/**
 * A gallery's groups as the page draws them, each heading with its count and caption, then
 * its shots by label and alt. A shot's caption is drawn only once the shot is opened full
 * screen, so it is printed after `opened:`.
 */
function renderGallery(f: Extract<Drawn, { type: 'gallery' }>, md: Refs): string[] {
  const shots = f.groups.reduce((n, g) => n + g.shots.length, 0)
  return [
    `Gallery · ${count(f.groups.length, 'group')} · ${count(shots, 'shot')}`,
    ...f.groups.flatMap((g) => [
      `  ${g.name} · ${count(g.shots.length, 'shot')}`,
      ...(g.caption === undefined ? [] : hung('    ', md(g.caption))),
      ...g.shots.flatMap((s) => [
        `    ${s.label} · ${s.alt} (${srcOf(s.src)})`,
        ...(s.caption === undefined ? [] : hung('      opened: ', md(s.caption))),
      ]),
    ]),
  ]
}
