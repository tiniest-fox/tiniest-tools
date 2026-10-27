// # Markdown
//
// A comment's markdown, and a markdown file's, through a library: CommonMark with GFM, since
// hand-rolling it is the trap. Raw HTML stays text. A fence is drawn in the colour the server
// found for it, and a link to the web opens in a new tab; longhand opens no file anywhere.

import { createContext, Fragment, use, type ReactNode } from 'react'
import Markdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { isObject } from '@tiniestfox/kit/json'
import { Coloured } from '@tiniestfox/kit/ui/code'
import { fenceRunsOf, type FenceRuns } from '@tiniestfox/kit/ui/syntax'
import { slug } from '../read/model.ts'

/** The colour of a document's fences, by `fenceKey`. */
export const FenceContext = createContext<FenceRuns>({})

/** A code span or fence, coloured line by line when the server found a colour for it. */
function Code({ className, children }: { className?: string | undefined; children?: ReactNode }) {
  const table = use(FenceContext)
  const text = typeof children === 'string' ? children : null
  const runs = text === null ? undefined : fenceRunsOf(table, className, text)
  if (text === null || runs === undefined) return <code className={className}>{children}</code>
  // The renderer hands the block over with the newline that closes its last line.
  const lines = (text.endsWith('\n') ? text.slice(0, -1) : text).split('\n')
  return (
    <code className={className}>
      {lines.map((line, i) => (
        <Fragment key={i}>
          {i > 0 ? '\n' : null}
          <Coloured text={line} runs={runs[i]} />
        </Fragment>
      ))}
    </code>
  )
}

/** The words under a markdown node, for a heading's anchor. */
function wordsIn(node: unknown): string {
  if (!isObject(node)) return ''
  if (typeof node['value'] === 'string') return node['value']
  const kids = node['children']
  return Array.isArray(kids) ? kids.map(wordsIn).join('') : ''
}

/** How the renderer draws the nodes longhand draws its own way. */
const COMPONENTS: Components = {
  // Anchored as the outline names them (`outlineOf`), so a click in the outline finds them.
  h2: ({ node, children }) => <h2 id={slug(wordsIn(node))}>{children}</h2>,
  h3: ({ node, children }) => <h3 id={slug(wordsIn(node))}>{children}</h3>,
  a: ({ children, href }) =>
    href !== undefined && /^https?:/.test(href) ? (
      <a href={href} target="_blank" rel="noreferrer">
        {children}
      </a>
    ) : (
      // A relative link names a file, which longhand does not open.
      <span className="lh-link">{children}</span>
    ),
  code: ({ className, children }) => <Code className={className}>{children}</Code>,
}

/** Markdown as blocks: paragraphs, lists, quotes, fences, tables. */
export function Md({ md }: { md: string }) {
  return (
    <Markdown remarkPlugins={[remarkGfm]} components={COMPONENTS}>
      {md}
    </Markdown>
  )
}

/** One line of markdown as its words, with code, bold and emphasis: a heading, a chunk. */
export function inline(s: string): ReactNode[] {
  const out: ReactNode[] = []
  let at = 0
  for (const m of s.matchAll(/(`[^`]+`|\*\*[^*]+\*\*|\*[^*\s][^*]*\*)/g)) {
    if (m.index > at) out.push(s.slice(at, m.index))
    const t = m[0]
    if (t.startsWith('`')) out.push(<code key={m.index}>{t.slice(1, -1)}</code>)
    else if (t.startsWith('**')) out.push(<strong key={m.index}>{t.slice(2, -2)}</strong>)
    else out.push(<em key={m.index}>{t.slice(1, -1)}</em>)
    at = m.index + t.length
  }
  if (at < s.length) out.push(s.slice(at))
  return out
}
