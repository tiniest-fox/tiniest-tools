// # Text
//
// What every reader does to text: find a line by offset, take a comment's markers off to
// leave its markdown, split that markdown on its headings, and cut a doc comment into its
// heading sentence and the rest.

import { slug } from './model.ts'

/** The line an offset falls on, 1-based. Offsets are UTF-16 units, as JavaScript counts. */
export function lineTable(text: string): (offset: number) => number {
  const starts = [0]
  for (let i = 0; i < text.length; i += 1) if (text.charCodeAt(i) === 10) starts.push(i + 1)
  return (offset) => {
    let lo = 0
    let hi = starts.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if ((starts[mid] ?? 0) <= offset) lo = mid
      else hi = mid - 1
    }
    return lo + 1
  }
}

/** Blank lines off both ends. */
const trimLines = (s: string): string => s.replace(/^\s*\n/, '').replace(/\n\s*$/, '')

/** Takes the common indent off every line, ignoring blank ones. */
function dedent(lines: readonly string[]): string[] {
  const indents = lines.filter((l) => l.trim() !== '').map((l) => l.length - l.trimStart().length)
  const cut = indents.length === 0 ? 0 : Math.min(...indents)
  return lines.map((l) => l.slice(cut))
}

/**
 * A block comment's text without its markers: `/** … *\/` loses the `*` that opens each
 * line, where every line has one; any other block loses its common indent.
 */
export function blockText(value: string): string {
  const body = value.startsWith('*') ? value.slice(1) : value
  const [head = '', ...rest] = body.split('\n')
  const filled = rest.filter((l) => l.trim() !== '')
  const starred = filled.length > 0 && filled.every((l) => /^\s*\*/.test(l))
  const tail = starred ? rest.map((l) => l.replace(/^\s*\* ?/, '')) : dedent(rest)
  return trimLines([head.trim(), ...tail].map((l) => l.trimEnd()).join('\n'))
}

/** A run of `//` comments' text: each loses one space after its marker. */
export function lineText(values: readonly string[]): string {
  return trimLines(values.map((v) => v.replace(/^ /, '').trimEnd()).join('\n'))
}

/** A heading line of a comment's markdown: `#` the file's title, `##` a region. */
export const HEADING = /^(#{1,2})\s+(.+?)\s*$/

/** Whether a comment's markdown holds a title or region heading outside a fence. */
export function hasHeading(md: string): boolean {
  return headed(md).some((p) => p.level !== null)
}

/** A comment's markdown cut at its `#` and `##` headings. */
export interface Headed {
  /** 1 for `#`, 2 for `##`, null for the text before the first heading. */
  readonly level: 1 | 2 | null
  readonly text: string
  /** The markdown under the heading, up to the next. */
  readonly body: string
}

/**
 * A comment's markdown cut at its headings. A `#` inside a fence is code, not a heading; the
 * text before the first heading is kept only when it holds something.
 */
export function headed(md: string): Headed[] {
  const out: { level: 1 | 2 | null; text: string; body: string[] }[] = [
    { level: null, text: '', body: [] },
  ]
  let fence = false
  for (const line of md.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence
    const h = fence ? null : HEADING.exec(line)
    if (h?.[1] === undefined || h[2] === undefined) out.at(-1)?.body.push(line)
    else out.push({ level: h[1].length === 1 ? 1 : 2, text: h[2], body: [] })
  }
  return out
    .map((p) => ({ level: p.level, text: p.text, body: trimLines(p.body.join('\n')) }))
    .filter((p) => p.level !== null || p.body.trim() !== '')
}

/**
 * A doc comment's first sentence, which heads its section, and what is left. The sentence
 * ends at `.`, `!`, `?` or `:` before a space or the paragraph's end; its closing `.` or `:`
 * is dropped, as a heading reads without one. A first paragraph with no such end is all
 * heading.
 */
export function splitDoc(md: string): { head: string; rest: string } {
  const paras = md.split(/\n\s*\n/)
  const first = (paras[0] ?? '').replace(/\s*\n\s*/g, ' ').trim()
  const m = /^(.+?[.!?:])(\s+|$)/.exec(first)
  const head = m?.[1] === undefined ? first : m[1].replace(/[.:]$/, '')
  const lead = m === null ? '' : first.slice(m[0].length)
  const rest = [lead, ...paras.slice(1)].filter((p) => p.trim() !== '').join('\n\n')
  return { head, rest }
}

/** Anchors unique within one document: a repeat takes `-2`, `-3`. */
export function idMaker(): (text: string) => string {
  const seen = new Map<string, number>()
  return (text) => {
    const base = slug(text) === '' ? 'part' : slug(text)
    const n = (seen.get(base) ?? 0) + 1
    seen.set(base, n)
    return n === 1 ? base : `${base}-${n}`
  }
}
