// # A changed comment, in chunks
//
// A changed comment read as its new text, each changed run of words a chunk of its own, as
// the diff round chose (`.atelier/2026-10/doc-view/2026-10-22-final/diff-v4.tsx`): words
// added, words replaced with the old ones kept for hover, and words removed, which take no
// room. The person asked for it "by chunk not by sentence".

import { diffArrays } from 'diff'
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import { unified } from 'unified'
import { isObject } from '@tiniestfox/kit/json'
import type { Piece, Prose, ProseBlock, Text } from './model.ts'

// ## A run of words
//
// One run of text against another, word by word, its changed runs gathered into chunks.

/** One word with the space after it, so a run of changed words is one run of text. */
const words = (s: string): string[] =>
  // No words is none at all, not one empty word that would read as removed.
  s.trim() === '' ? [] : `${s.replace(/\s+/g, ' ').trim()} `.split(/(?<=\s)(?=\S)/)

/**
 * A short word that does not split two changes either side of it: "stack under the lines"
 * for "sit beside lines" is one chunk, not two.
 */
const GLUE = /^(the|a|an|of|to|and|or|in|on|is|it|by|so|as)\s*$/i

/** A run of words the word diff found: unchanged, added or removed. */
type Run = { k: 'same' | 'add' | 'del'; s: string }

/** The word diff of two texts, as runs, with a lone glue word between two changes joined. */
function runsOf(was: string, now: string): Run[] {
  const runs: Run[] = []
  for (const part of diffArrays(words(was), words(now))) {
    const k = part.added ? 'add' : part.removed ? 'del' : 'same'
    const s = part.value.join('')
    const last = runs.at(-1)
    if (last?.k === k) last.s += s
    else runs.push({ k, s })
  }
  // A lone glue word between two changes joins them: removed and added again.
  return runs.flatMap((r, i): Run[] => {
    const before = runs[i - 1]
    const after = runs[i + 1]
    const glue = r.k === 'same' && GLUE.test(r.s) && before !== undefined && after !== undefined
    return glue && before.k !== 'same' && after.k !== 'same'
      ? [
          { k: 'del', s: r.s },
          { k: 'add', s: r.s },
        ]
      : [r]
  })
}

/** The new text in pieces: unchanged runs, and a chunk for each changed run between them. */
export function piecesOf(was: string, now: string): Piece[] {
  const out: Piece[] = []
  let del = ''
  let add = ''
  const flush = () => {
    if (del !== '' && add !== '') out.push({ k: 'swap', s: add, was: del.trim() })
    else if (add !== '') out.push({ k: 'add', s: add })
    else if (del !== '') out.push({ k: 'del', was: del.trim() })
    del = ''
    add = ''
  }
  for (const r of runsOf(was, now)) {
    if (r.k === 'del') del += r.s
    else if (r.k === 'add') add += r.s
    else {
      flush()
      out.push({ k: 'same', s: r.s })
    }
  }
  flush()
  // The text ends in the space every word carries; the last piece gives it back.
  const last = out.at(-1)
  if (last !== undefined && last.k !== 'del') out[out.length - 1] = { ...last, s: last.s.trimEnd() }
  return out
}

/** A heading or prose in a change: its pieces against the old text, when it changed. */
export function textOf(now: string, was: string | null): Text {
  const same = was === null || was.replace(/\s+/g, ' ').trim() === now.replace(/\s+/g, ' ').trim()
  return { now, pieces: same ? null : piecesOf(was, now) }
}

// ## A comment's blocks
//
// A changed comment is cut one markdown block at a time, so its paragraphs, its list items
// and its fences each keep their own element: a word diff of the whole comment would run
// them into one paragraph. The blocks are found by the parser the view draws with, remark
// with GitHub's extensions, so the two agree on what is a block.

/** Markdown with GitHub's extensions, as the view parses it. */
const parser = unified().use(remarkParse).use(remarkGfm)

/** One block of a comment: what its words are compared as. */
interface Unit {
  readonly kind: 'para' | 'quote' | 'item' | 'whole'
  /** The block's markdown; a list item's without its marker, a quote's without its `>`. */
  readonly text: string
  readonly ordered: boolean
}

/** A node's place in the text, when the parser gave one. */
function spanOf(node: unknown): { from: number; to: number } | null {
  if (!isObject(node) || !isObject(node['position'])) return null
  const { start, end } = node['position']
  if (!isObject(start) || !isObject(end)) return null
  const from = start['offset']
  const to = end['offset']
  return typeof from === 'number' && typeof to === 'number' ? { from, to } : null
}

/** A node's children, or none when it has no list of them. */
const childrenOf = (node: unknown): unknown[] =>
  isObject(node) && Array.isArray(node['children']) ? node['children'] : []

/** A list item's markdown: from its first child to its last, the marker left out. */
function itemText(md: string, item: unknown): string {
  const kids = childrenOf(item)
  const first = spanOf(kids[0])
  const last = spanOf(kids.at(-1))
  return first === null || last === null ? '' : md.slice(first.from, last.to)
}

/** A comment's blocks, in order, each list cut into its items. */
function unitsOf(md: string): Unit[] {
  return childrenOf(parser.parse(md)).flatMap((node): Unit[] => {
    const span = spanOf(node)
    if (span === null || !isObject(node)) return []
    const text = md.slice(span.from, span.to)
    if (node['type'] === 'paragraph') return [{ kind: 'para', text, ordered: false }]
    if (node['type'] === 'blockquote')
      return [{ kind: 'quote', text: text.replace(/^[ \t]*> ?/gm, ''), ordered: false }]
    if (node['type'] === 'list') {
      const ordered = node['ordered'] === true
      return childrenOf(node).map((item) => ({ kind: 'item', text: itemText(md, item), ordered }))
    }
    return [{ kind: 'whole', text, ordered: false }]
  })
}

/** A block as drawn, before list items are gathered into their lists. */
type Drawn =
  | { readonly k: 'para' | 'quote'; readonly pieces: Piece[] }
  | { readonly k: 'item'; readonly ordered: boolean; readonly pieces: Piece[] }
  | { readonly k: 'whole'; readonly md: string; readonly change: 'same' | 'add' | 'swap' }

/** A block as drawn, from its unit and the pieces it changed by. */
function drawnOf(u: Unit, pieces: Piece[], change: 'same' | 'add' | 'swap'): Drawn {
  if (u.kind === 'whole') return { k: 'whole', md: u.text, change }
  if (u.kind === 'item') return { k: 'item', ordered: u.ordered, pieces }
  return { k: u.kind, pieces }
}

/** A block removed whole: a dot where it was, in a list if it was a list item. */
const goneOf = (u: Unit): Drawn =>
  u.kind === 'item'
    ? { k: 'item', ordered: u.ordered, pieces: [{ k: 'del', was: u.text }] }
    : { k: 'para', pieces: [{ k: 'del', was: u.text }] }

/** Whether two blocks are the same: one kind, and one text. */
const sameUnit = (a: Unit, b: Unit): boolean => a.kind === b.kind && a.text === b.text

/**
 * The new blocks in order, each against the old one it replaced: a run of removed blocks
 * and the run of added ones after it are paired in order, kind with kind. A block with no
 * partner is added whole, or removed whole after the blocks that replaced its run.
 */
function blocksOf(was: readonly Unit[], now: readonly Unit[]): Drawn[] {
  const out: Drawn[] = []
  let gone: Unit[] = []
  const flush = () => {
    out.push(...gone.map(goneOf))
    gone = []
  }
  for (const part of diffArrays([...was], [...now], { comparator: sameUnit })) {
    if (part.removed) {
      gone.push(...part.value)
      continue
    }
    if (!part.added) {
      flush()
      out.push(...part.value.map((u) => drawnOf(u, [{ k: 'same', s: u.text }], 'same')))
      continue
    }
    for (const u of part.value) {
      const i = gone.findIndex((g) => g.kind === u.kind)
      const old = gone[i]
      if (old === undefined) {
        out.push(drawnOf(u, [{ k: 'add', s: u.text }], 'add'))
        continue
      }
      gone.splice(i, 1)
      out.push(drawnOf(u, piecesOf(old.text, u.text), 'swap'))
    }
    flush()
  }
  flush()
  return out
}

/** Consecutive list items, of one kind of list, into that list. */
function gathered(drawn: readonly Drawn[]): ProseBlock[] {
  const out: ProseBlock[] = []
  for (const d of drawn) {
    if (d.k !== 'item') {
      out.push(d)
      continue
    }
    const last = out.at(-1)
    if (last?.k === 'list' && last.ordered === d.ordered)
      out[out.length - 1] = { ...last, items: [...last.items, d.pieces] }
    else out.push({ k: 'list', ordered: d.ordered, items: [d.pieces] })
  }
  return out
}

/** A comment's paragraphs, each on one line: rewrapping one is no change, splitting one is. */
const flat = (s: string): string =>
  s
    .trim()
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, ' '))
    .join('\n\n')

/** A comment's prose in a change: its blocks against the old ones, when it changed. */
export function proseOf(now: string, was: string | null): Prose {
  if (was === null || flat(was) === flat(now)) return { now, blocks: null }
  return { now, blocks: gathered(blocksOf(unitsOf(was), unitsOf(now))) }
}
