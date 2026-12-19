// # Markdown as static HTML
//
// A docs page's markdown turned into HTML once, at build time, so the page a reader fetches
// carries its whole text and no script. An agent reading a tool's setup page reads the raw
// HTML; a page that drew itself in the browser would hand it an empty `<body>`.
//
// Parsed by remark with GitHub's extensions, as every other page the kit draws markdown for
// is (`ui/fence-syntax.ts`), so a table or a strike-through means what it means on GitHub.
// Written out by hand rather than through `remark-rehype` and `rehype-stringify`: the tree
// has few node kinds worth drawing, and a fence needs its runs from `ui/highlight.ts`
// whichever way, so two more dependencies would buy nothing.
//
// Node only, because `ui/highlight.ts` is.

import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import { unified } from 'unified'
import { highlight } from '../ui/highlight.ts'
import { spansOf, synClass } from '../ui/syntax.ts'

const parser = unified().use(remarkParse).use(remarkGfm)

// ## Reading the tree
//
// The fields of an mdast node the renderer draws from, read off an untyped tree.

/** One node of the markdown tree, with every field it might carry given a value. */
interface Md {
  readonly type: string
  readonly children: readonly Md[]
  readonly value: string
  readonly depth: number
  readonly url: string
  readonly alt: string
  readonly lang: string
  readonly identifier: string
  readonly ordered: boolean
  readonly start: number
  readonly spread: boolean
  readonly checked: boolean | null
  readonly align: readonly (string | null)[]
}

/** A string field of a node, or `''` when it has none. */
const str = (node: object, key: string): string =>
  key in node && typeof Reflect.get(node, key) === 'string' ? String(Reflect.get(node, key)) : ''

/** A node of remark's tree, read into `Md`. Anything that is not a node reads as an empty one. */
function read(node: unknown): Md {
  const n = typeof node === 'object' && node !== null ? node : {}
  const field = (key: string): unknown => (key in n ? Reflect.get(n, key) : undefined)
  const children = field('children')
  const align = field('align')
  const depth = field('depth')
  const start = field('start')
  const checked = field('checked')
  return {
    type: str(n, 'type'),
    children: Array.isArray(children) ? children.map(read) : [],
    value: str(n, 'value'),
    depth: typeof depth === 'number' ? depth : 1,
    url: str(n, 'url'),
    alt: str(n, 'alt'),
    lang: str(n, 'lang'),
    identifier: str(n, 'identifier'),
    ordered: field('ordered') === true,
    start: typeof start === 'number' ? start : 1,
    spread: field('spread') === true,
    checked: typeof checked === 'boolean' ? checked : null,
    align: Array.isArray(align) ? align.map((a) => (typeof a === 'string' ? a : null)) : [],
  }
}

/** A node's text with its marks taken off, for a heading's anchor and the page's title. */
function textOf(node: Md): string {
  if (node.type === 'text' || node.type === 'inlineCode') return node.value
  return node.children.map(textOf).join('')
}

// ## Links
//
// Where a link on the page goes. The site holds one page, so a link to any other file of
// the repository is sent to that file on GitHub.

/** True for an href that names its own scheme (`https:`, `mailto:`) or host (`//`). */
const isAbsolute = (href: string): boolean =>
  /^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('//')

/**
 * Where a link written in the markdown points on the site.
 *
 * `source` is the URL the markdown file itself is read at on GitHub; a relative link is
 * resolved against it, as GitHub resolves it when it draws the same file, so `./terms.md`
 * and `../README.md` reach the files they name. A fragment stays on the page and an
 * absolute URL is left alone.
 */
export function resolveLink(href: string, source: string): string {
  if (href === '' || href.startsWith('#') || isAbsolute(href)) return href
  return new URL(href, source).href
}

// ## Drawing

/** Text made safe to sit between tags or inside a quoted attribute. */
export function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

/** A heading's text as the fragment that reaches it, the way GitHub forms one. */
function slugOf(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replaceAll(/[^\p{L}\p{N}\s-]/gu, '')
    .replaceAll(/\s/g, '-')
}

/**
 * A fence as a code block, each line's runs from the server's highlighter. A fence in a
 * language the highlighter does not know, or in none, draws in plain ink.
 */
function fence(node: Md): string {
  const runs = node.lang === '' ? null : highlight(node.value, node.lang)
  const lines = node.value.split('\n').map((line, i) =>
    spansOf(line, runs?.[i])
      .map((s) => {
        const text = escapeHtml(s.text)
        return s.hue === null ? text : `<span class="${synClass(s.hue)}">${text}</span>`
      })
      .join(''),
  )
  const lang = node.lang === '' ? '' : ` data-lang="${escapeHtml(node.lang)}"`
  return `<pre class="tf-doc-code"${lang}><code>${lines.join('\n')}</code></pre>`
}

/** What a page's rendering needs beyond the node in hand. */
interface Context {
  readonly source: string
  /** Link definitions by identifier, for a `[text][id]` reference. */
  readonly definitions: ReadonlyMap<string, string>
  /** Fragments already given out, so two headings of one name get two anchors. */
  readonly slugs: Map<string, number>
  /** Inside a tight list item, whose paragraphs draw without `<p>`. */
  readonly tight: boolean
}

/** A heading's fragment, numbered when an earlier heading already took it. */
function anchor(text: string, cx: Context): string {
  const base = slugOf(text)
  const seen = cx.slugs.get(base) ?? 0
  cx.slugs.set(base, seen + 1)
  return seen === 0 ? base : `${base}-${seen}`
}

/** A link, its href resolved for the site. */
function link(href: string, inner: string, cx: Context): string {
  return `<a href="${escapeHtml(resolveLink(href, cx.source))}">${inner}</a>`
}

/** A table: its first row as the head, the rest as the body, each cell in its column's alignment. */
function table(node: Md, cx: Context): string {
  const row = (r: Md, tag: string): string => {
    const cells = r.children.map((c, i) => {
      const align = node.align[i] ?? null
      const style = align === null ? '' : ` style="text-align:${align}"`
      return `<${tag}${style}>${inline(c.children, cx)}</${tag}>`
    })
    return `<tr>${cells.join('')}</tr>`
  }
  const [head, ...body] = node.children
  const thead = head === undefined ? '' : `<thead>${row(head, 'th')}</thead>`
  const tbody = body.length === 0 ? '' : `<tbody>${body.map((r) => row(r, 'td')).join('')}</tbody>`
  return `<div class="tf-doc-table"><table>${thead}${tbody}</table></div>`
}

/** Nodes that flow in one line, drawn side by side. */
function inline(nodes: readonly Md[], cx: Context): string {
  return nodes.map((n) => render(n, cx)).join('')
}

/** Block nodes, a line apart. */
function blocks(nodes: readonly Md[], cx: Context): string {
  return nodes.map((n) => render(n, cx)).join('\n')
}

/** One node as HTML. Raw HTML in the markdown is drawn as its text, never passed through. */
function render(node: Md, cx: Context): string {
  switch (node.type) {
    case 'root':
      return blocks(node.children, cx)
    case 'heading': {
      const d = Math.min(Math.max(node.depth, 1), 6)
      return `<h${d} id="${escapeHtml(anchor(textOf(node), cx))}">${inline(node.children, cx)}</h${d}>`
    }
    case 'paragraph':
      return cx.tight ? inline(node.children, cx) : `<p>${inline(node.children, cx)}</p>`
    case 'text':
    case 'html':
      return escapeHtml(node.value)
    case 'emphasis':
      return `<em>${inline(node.children, cx)}</em>`
    case 'strong':
      return `<strong>${inline(node.children, cx)}</strong>`
    case 'delete':
      return `<del>${inline(node.children, cx)}</del>`
    case 'inlineCode':
      return `<code>${escapeHtml(node.value)}</code>`
    case 'break':
      return '<br>'
    case 'link':
      return link(node.url, inline(node.children, cx), cx)
    case 'linkReference': {
      const href = cx.definitions.get(node.identifier)
      const inner = inline(node.children, cx)
      return href === undefined ? inner : link(href, inner, cx)
    }
    // An image would be a request to another origin, which the page never makes: it is
    // drawn as a link to the picture, by its alt text.
    case 'image':
      return link(node.url, escapeHtml(node.alt === '' ? node.url : node.alt), cx)
    case 'list': {
      const tag = node.ordered ? 'ol' : 'ul'
      const start = node.ordered && node.start !== 1 ? ` start="${node.start}"` : ''
      const items = node.children.map((item) => {
        const box =
          item.checked === null
            ? ''
            : `<input type="checkbox" disabled${item.checked ? ' checked' : ''}> `
        const inner = blocks(item.children, { ...cx, tight: !node.spread && !item.spread })
        return `<li>${box}${inner}</li>`
      })
      return `<${tag}${start}>\n${items.join('\n')}\n</${tag}>`
    }
    case 'blockquote':
      return `<blockquote>\n${blocks(node.children, { ...cx, tight: false })}\n</blockquote>`
    case 'code':
      return fence(node)
    case 'thematicBreak':
      return '<hr>'
    case 'table':
      return table(node, cx)
    case 'definition':
      return ''
    default:
      return inline(node.children, cx)
  }
}

/** Every `[id]: url` definition in a tree, so a reference anywhere can find its URL. */
function definitionsIn(node: Md, out: Map<string, string>): Map<string, string> {
  if (node.type === 'definition') out.set(node.identifier, node.url)
  for (const child of node.children) definitionsIn(child, out)
  return out
}

/** A markdown page, drawn. */
export interface Rendered {
  /** The first top-level heading's text, or `null` when the page has none. */
  readonly title: string | null
  readonly html: string
}

/**
 * A markdown page as HTML, with relative links resolved against `source`, the URL the
 * markdown file is read at (`resolveLink`).
 */
export function renderMarkdown(markdown: string, source: string): Rendered {
  const root = read(parser.parse(markdown))
  const h1 = root.children.find((n) => n.type === 'heading' && n.depth === 1)
  const cx: Context = {
    source,
    definitions: definitionsIn(root, new Map()),
    slugs: new Map(),
    tight: false,
  }
  return { title: h1 === undefined ? null : textOf(h1), html: render(root, cx) }
}

// ## The page as markdown
//
// The same page for an agent: the markdown as it is written, with the links a reader could
// not follow from the site sent where the HTML sends them, and the tool's folder on GitHub
// under the title.

/** Where a link's destination sits in the source, and where it goes on the site. */
interface Edit {
  readonly from: number
  readonly to: number
  readonly href: string
}

/** An offset of a node's position, or `null` when the parser gave none. */
function offsetOf(node: object, end: 'start' | 'end'): number | null {
  const position: unknown = Reflect.get(node, 'position')
  if (typeof position !== 'object' || position === null) return null
  const point: unknown = Reflect.get(position, end)
  if (typeof point !== 'object' || point === null) return null
  const offset: unknown = Reflect.get(point, 'offset')
  return typeof offset === 'number' ? offset : null
}

/**
 * The relative destinations of every link, image and definition under `node`, found in the
 * source by their written text.
 *
 * The destination is looked for after the `](` or `]:` that opens it, so link text that
 * happens to spell the same path is left alone. A destination written differently from the
 * URL it parses to — escaped, or in angle brackets with spaces — is not found and stays as
 * written: a relative link left relative is the HTML's behaviour before resolving, and far
 * rarer than rewriting the wrong text would be.
 */
function linkEdits(node: unknown, markdown: string, source: string, out: Edit[]): Edit[] {
  if (typeof node !== 'object' || node === null) return out
  const type = str(node, 'type')
  const url = str(node, 'url')
  const start = offsetOf(node, 'start')
  const end = offsetOf(node, 'end')
  const href = resolveLink(url, source)
  if (
    (type === 'link' || type === 'image' || type === 'definition') &&
    href !== url &&
    start !== null &&
    end !== null
  ) {
    const slice = markdown.slice(start, end)
    const opener = type === 'definition' ? slice.indexOf(']:') : slice.lastIndexOf('](')
    const at = opener === -1 ? -1 : slice.indexOf(url, opener + 2)
    if (at !== -1) out.push({ from: start + at, to: start + at + url.length, href })
  }
  const children: unknown = Reflect.get(node, 'children')
  if (Array.isArray(children)) for (const child of children) linkEdits(child, markdown, source, out)
  return out
}

/** Where the first top-level `#` heading of a page ends, or `null` when it has none. */
function titleEnd(markdown: string): number | null {
  const children: unknown = Reflect.get(parser.parse(markdown), 'children')
  if (!Array.isArray(children)) return null
  const nodes: readonly unknown[] = children
  for (const child of nodes) {
    if (typeof child !== 'object' || child === null) continue
    const { type, depth } = read(child)
    if (type === 'heading' && depth === 1) return offsetOf(child, 'end')
  }
  return null
}

/**
 * A markdown page as the site serves it to an agent, with relative links resolved against
 * `source` as `renderMarkdown` resolves them, and `opening` as a paragraph under the first
 * `#` heading, or at the top when there is none.
 *
 * Edited in place rather than parsed and written back out, so every other byte is the
 * author's: a round trip through a stringifier would re-wrap and re-mark the whole page.
 */
export function markdownForSite(markdown: string, source: string, opening: string): string {
  const root: unknown = parser.parse(markdown)
  let text = markdown
  const edits = linkEdits(root, markdown, source, []).toSorted((a, b) => b.from - a.from)
  for (const e of edits) text = text.slice(0, e.from) + e.href + text.slice(e.to)
  // The heading is found in the edited text, since a link above it may have moved it.
  const at = titleEnd(text)
  if (at === null) return `${opening}\n\n${text}`
  return `${text.slice(0, at)}\n\n${opening}${text.slice(at)}`
}
