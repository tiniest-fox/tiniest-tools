/*
 * The text the page draws, taken apart into what it styles. Plain TypeScript rather
 * than part of a component, so `node --test` can reach it: Node cannot strip JSX.
 *
 * Two readings, and neither is a markdown renderer. A title or a claim's sentence has
 * backtick spans and nothing else worth drawing. A figure is shown as source — the
 * record's own text, marks and all — so headings, bold, list markers and `[…]`
 * elisions are recognised only to mute their marks. Pulling in a renderer would draw
 * the text as something other than what the author wrote.
 */

export interface Span {
  readonly kind: 'text' | 'code' | 'bold'
  readonly text: string
}

/** Backtick spans in a title or sentence. An unmatched backtick stays text. */
export function codeSpans(s: string): Span[] {
  const parts = s.split('`')
  // An even count of parts means an odd count of backticks: the last one opens nothing.
  const closed = parts.length % 2 === 1 ? parts : [...parts.slice(0, -2), parts.slice(-2).join('`')]
  return closed
    .map((text, i): Span => ({ kind: i % 2 === 1 ? 'code' : 'text', text }))
    .filter((span) => span.text !== '')
}

/** Bold and inline code inside one line of markdown source. The marks stay in `text`. */
export function sourceSpans(s: string): Span[] {
  const out: Span[] = []
  let last = 0
  for (const m of s.matchAll(/\*\*[^*]+\*\*|`[^`]+`/g)) {
    if (m.index > last) out.push({ kind: 'text', text: s.slice(last, m.index) })
    out.push({ kind: m[0].startsWith('**') ? 'bold' : 'code', text: m[0] })
    last = m.index + m[0].length
  }
  if (last < s.length) out.push({ kind: 'text', text: s.slice(last) })
  return out
}

export type SourceLine =
  | { readonly kind: 'blank' }
  /** A `[…]` line: the author's elision, not the text. */
  | { readonly kind: 'elided'; readonly text: string }
  | { readonly kind: 'heading'; readonly marks: string; readonly text: string }
  | { readonly kind: 'item'; readonly spans: readonly Span[] }
  /** A JSON line that opens on a key, split so the key can be set bold. */
  | { readonly kind: 'key'; readonly lead: string; readonly key: string; readonly rest: string }
  | { readonly kind: 'plain'; readonly spans: readonly Span[] }

/** A figure side's text, line by line. JSON is told apart by parsing, not by a label. */
export function sourceLines(text: string): SourceLine[] {
  const json = isJson(text)
  return text.split('\n').map((line): SourceLine => {
    if (line.trim() === '') return { kind: 'blank' }
    if (/^\[.*\]$/.test(line.trim())) return { kind: 'elided', text: line }
    if (json) {
      const k = /^(\s*\{?\s*)("[^"]+")(:.*)$/.exec(line)
      return k === null
        ? { kind: 'plain', spans: [{ kind: 'text', text: line }] }
        : { kind: 'key', lead: k[1] ?? '', key: k[2] ?? '', rest: k[3] ?? '' }
    }
    const h = /^(#+)\s(.*)$/.exec(line)
    if (h !== null) return { kind: 'heading', marks: h[1] ?? '', text: h[2] ?? '' }
    const li = /^-\s(.*)$/.exec(line)
    if (li !== null) return { kind: 'item', spans: sourceSpans(li[1] ?? '') }
    return { kind: 'plain', spans: sourceSpans(line) }
  })
}

function isJson(text: string): boolean {
  // An object or an array: a bare number or `true` is prose that happens to parse.
  if (!/^[[{]/.test(text.trim())) return false
  try {
    JSON.parse(text)
    return true
  } catch {
    return false
  }
}

/** The tab stop the page's code boxes draw with: the browser's default `tab-size`. */
const TAB = 8

/**
 * How far a wrapped line of source is indented, in `ch`: past the line's own indent, and
 * two more. Wrapping to the box's edge would read the wrap as a new line, and a wrap that
 * only reached the line's own indent would read as a sibling line under it.
 */
export function hangOf(line: string): number {
  let col = 0
  for (const c of line) {
    if (c === ' ') col += 1
    else if (c === '\t') col += TAB - (col % TAB)
    else break
  }
  return col + 2
}

/** A node of a parsed markdown tree, as far as its text is concerned. */
interface TextNode {
  readonly type: string
  readonly value?: string
  readonly children?: readonly TextNode[]
}

/** The text under a node, with its markup dropped. */
export function textOf(node: TextNode): string {
  if (node.type === 'text') return node.value ?? ''
  return (node.children ?? []).map(textOf).join('')
}
