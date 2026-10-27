// # The outline
//
// The outline beside the page, as the shell study chose it (Kind Index,
// `.atelier/2026-10/longhand-shell/2026-10-23-final/kind-index.tsx`): the hierarchy comes from
// what the code is. A file's `##` regions head its entries in file order; a file with none is
// grouped by kind instead. Each entry is a name with its doc's first sentence under it. In diff
// mode only what the change shows is listed, each entry with its status.

import { type Doc, type DocDiff, slug } from '../read/model.ts'

/** One entry: a section, a block of constants, a run of changed code, or a markdown heading. */
export interface Entry {
  /** The heading to scroll to; null for a block of code with no heading of its own. */
  readonly id: string | null
  readonly name: string
  /** A section's kind, or `constants`, `code` or `heading`. */
  readonly kind: string
  /** The doc's first sentence; null for a section with no doc. */
  readonly gloss: string | null
  readonly status: 'new' | 'changed' | 'removed' | null
}

/** A run of entries under one heading: a region, or a kind in a file with none. */
export interface Group {
  /** A region's heading, a kind's label, or empty for what precedes a file's first region. */
  readonly title: string
  /** True for a region, drawn as a heading; false for a kind's label, drawn with a count. */
  readonly region: boolean
  /** The first sentence of a region's intro. */
  readonly intro: string
  /** A region's heading to scroll to. */
  readonly id: string | null
  readonly entries: readonly Entry[]
}

/** The order kinds are grouped in for a file with no regions. */
const KINDS: readonly (readonly [string, readonly string[]])[] = [
  ['Types', ['interface', 'type', 'class']],
  ['Functions', ['function', 'const', 'let']],
  ['Constants', ['constants']],
  ['Rules', ['rule', 'atrule']],
  ['Headings', ['heading']],
  ['Code', ['code']],
]

/** A kind's glyph. */
export const GLYPHS: Readonly<Record<string, string>> = {
  interface: 'I',
  type: 'T',
  class: 'C',
  function: 'ƒ',
  const: 'ƒ',
  let: 'ƒ',
  constants: 'K',
  rule: '#',
  atrule: '@',
  heading: '§',
}

/** Inline markdown's marks off, for a line of plain text. */
export const plain = (t: string): string => t.replace(/[`*_]/g, '')

/** The first sentence of some markdown, plain. */
export const firstSentence = (md: string): string =>
  plain(md.trim().split(/(?<=[.!?])\s/)[0] ?? '')
    .replace(/\s+/g, ' ')
    .trim()

/** A region and the entries under it, before the outline decides how to group them. */
interface Raw {
  region: { readonly id: string; readonly text: string; readonly intro: string } | null
  readonly entries: Entry[]
}

/** How many constants a block declares: each `const`, `let` or `enum` starting a line. */
const constantsIn = (lines: readonly string[]): number =>
  lines.filter((l) => /^(export\s+)?(const|let|enum)\s/.test(l)).length

/** A count with its noun, singular for one. */
const counted = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`

/**
 * A document's regions and their entries, in file order.
 *
 * Markdown's `##` headings are its regions and its `###` headings their entries.
 */
function rawOfDoc(doc: Doc): Raw[] {
  const out: Raw[] = [{ region: null, entries: [] }]
  const at = (): Raw => out[out.length - 1] ?? { region: null, entries: [] }
  if (doc.kind === 'markdown') {
    let fence = false
    for (const line of doc.md.split('\n')) {
      if (/^\s*(```|~~~)/.test(line)) fence = !fence
      const h = fence ? null : /^(#{2,3})\s+(.+?)\s*#*\s*$/.exec(line)
      if (h?.[1] === undefined || h[2] === undefined) continue
      const id = slug(h[2])
      if (h[1].length === 2) out.push({ region: { id, text: h[2], intro: '' }, entries: [] })
      else at().entries.push({ id, name: plain(h[2]), kind: 'heading', gloss: null, status: null })
    }
  } else if (doc.kind === 'convention') {
    for (const p of doc.parts) {
      if (p.t === 'region')
        out.push({ region: { id: p.id, text: p.text, intro: p.intro }, entries: [] })
      else if (p.t === 'section')
        at().entries.push({
          id: p.id,
          name: p.name,
          kind: p.kind,
          gloss: p.head === null ? null : plain(p.head),
          status: null,
        })
      else if (p.t === 'code' && p.constants) {
        const n = constantsIn(p.code.lines.map((l) => l.text))
        at().entries.push({
          id: null,
          name: counted(n, 'constant', 'constants'),
          kind: 'constants',
          gloss: null,
          status: null,
        })
      }
    }
  }
  return out
}

/** A change's regions and their entries, only what the change shows, each with its status. */
function rawOfDiff(diff: DocDiff): Raw[] {
  const out: Raw[] = [{ region: null, entries: [] }]
  const at = (): Raw => out[out.length - 1] ?? { region: null, entries: [] }
  for (const c of diff.changes ?? []) {
    if (c.t === 'region')
      out.push({ region: { id: c.id, text: c.head.now, intro: c.intro.now }, entries: [] })
    else if (c.t === 'section')
      at().entries.push({
        id: c.id,
        name: c.name,
        kind: c.kind,
        gloss: c.head.now === c.name ? null : plain(c.head.now),
        status: c.status,
      })
    else if (c.t === 'code') {
      const tones = new Set(c.rows.flatMap((r) => (r.tone === null ? [] : [r.tone])))
      at().entries.push({
        id: null,
        name: counted(
          c.rows.filter((r) => r.tone !== null).length,
          'line of code',
          'lines of code',
        ),
        kind: 'code',
        gloss: null,
        // Lines only added read as new, only removed as removed, as a section's status does.
        status: !tones.has('del') ? 'new' : !tones.has('add') ? 'removed' : 'changed',
      })
    }
  }
  return out
}

/** The open file's outline, from its document or its change. */
export function outlineOf(model: { doc: Doc } | { diff: DocDiff }): Group[] {
  const raw = ('doc' in model ? rawOfDoc(model.doc) : rawOfDiff(model.diff)).filter(
    (g) => g.region !== null || g.entries.length > 0,
  )
  if (raw.some((g) => g.region !== null))
    return raw.map((g) => ({
      title: g.region?.text === undefined ? '' : plain(g.region.text),
      region: g.region !== null,
      intro: g.region === null ? '' : firstSentence(g.region.intro),
      id: g.region?.id ?? null,
      entries: g.entries,
    }))
  const all = raw.flatMap((g) => g.entries)
  return KINDS.map(([title, kinds]) => ({
    title,
    region: false,
    intro: '',
    id: null,
    entries: all.filter((e) => kinds.includes(e.kind)),
  })).filter((g) => g.entries.length > 0)
}

/** Every heading the outline scrolls to, in page order. */
export const idsOf = (groups: readonly Group[]): string[] =>
  groups.flatMap((g) => [g.id, ...g.entries.map((e) => e.id)]).filter((id) => id !== null)
