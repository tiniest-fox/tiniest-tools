import { Children, createContext, use, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import Markdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import type { Terms } from '@tiniestfox/kit/glossary'
import { useTooltip } from '@tiniestfox/kit/ui/tooltip'
import type { TermView } from '../experiment/model.ts'

/*
 * The glossary's terms, marked where the page draws prose, as the review round settled
 * them: a dotted underline on every occurrence, the definition on hover, the entry on the
 * glossary page on a click. Which words are terms is the kit's matcher, the one walkdown
 * marks with. Marks are given by context because prose is drawn at every depth; code, a
 * link's words and a definition are never marked.
 */

export interface Marking {
  readonly terms: Terms
  readonly glossary: readonly TermView[]
  readonly onTerm: (entry: number) => void
}

export const MarkContext = createContext<Marking | null>(null)

/*
 * The definition is the kit's tooltip, fixed to the window and drawn at the body, so it
 * overlaps whatever is under the term. Placed inside the prose it was clipped by a scrolling
 * note bar and grew the bar to hold it, and a block inside a paragraph is not valid HTML.
 */
function Mark({ entry, m, children }: { entry: number; m: Marking; children: ReactNode }) {
  const { anchor, tooltip } = useTooltip()
  const t = m.glossary.at(entry)
  if (t === undefined) return children
  return (
    <span
      className="sr-term"
      {...anchor('term', {
        title: t.term,
        body: (
          <>
            <span style={{ display: 'block' }}>{t.definition}</span>
            <span className="sr-termlink">Glossary ›</span>
          </>
        ),
      })}
      onClick={(e) => {
        // A term sits inside a card or a row, whose own click opens something else.
        e.preventDefault()
        e.stopPropagation()
        m.onTerm(entry)
      }}
    >
      {children}
      {tooltip === null ? null : createPortal(tooltip, document.body)}
    </span>
  )
}

function markText(text: string, m: Marking): ReactNode {
  const hits = m.terms.find(text)
  if (hits.length === 0) return text
  const out: ReactNode[] = []
  let from = 0
  for (const h of hits) {
    if (h.index > from) out.push(text.slice(from, h.index))
    out.push(
      <Mark key={h.index} entry={h.entry} m={m}>
        {text.slice(h.index, h.index + h.length)}
      </Mark>,
    )
    from = h.index + h.length
  }
  if (from < text.length) out.push(text.slice(from))
  return out
}

/** Its text children with every term marked; anything else passes through untouched. */
export function Marked({ children }: { children: ReactNode }) {
  const m = use(MarkContext)
  if (m === null) return children
  return Children.map(children, (child) => (typeof child === 'string' ? markText(child, m) : child))
}

const marked = ({ children }: { children?: ReactNode }): ReactNode => <Marked>{children}</Marked>

/*
 * Markdown through a library, CommonMark with GFM, because hand-rolling it is the trap. Raw
 * HTML stays text: react-markdown never renders it unless told to, and nothing tells it to.
 */
const COMPONENTS: Components = {
  p: (props) => <p>{marked(props)}</p>,
  li: (props) => <li>{marked(props)}</li>,
  strong: (props) => <strong>{marked(props)}</strong>,
  em: (props) => <em>{marked(props)}</em>,
  h1: (props) => <h4>{marked(props)}</h4>,
  h2: (props) => <h4>{marked(props)}</h4>,
  h3: (props) => <h4>{marked(props)}</h4>,
  h4: (props) => <h4>{marked(props)}</h4>,
  td: (props) => <td>{marked(props)}</td>,
  th: (props) => <th>{marked(props)}</th>,
  a: ({ children, href }) => (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  ),
}

export function Prose({ text }: { text: string }) {
  return (
    <div className="sr-prose">
      <Markdown remarkPlugins={[remarkGfm]} components={COMPONENTS}>
        {text}
      </Markdown>
    </div>
  )
}

/*
 * One line of an agent's markdown where the page draws a line rather than a block: the aim's
 * lead, a verdict, a finding. Code and emphasis are drawn; every other element, a link or a
 * heading among them, is unwrapped to its words, because the line can sit inside a row that is
 * itself a link, and a block would break the line.
 */
const INLINE: Components = {
  p: marked,
  strong: (props) => <strong>{marked(props)}</strong>,
  em: (props) => <em>{marked(props)}</em>,
}

export function Inline({ text }: { text: string }) {
  return (
    <span className="sr-inline">
      <Markdown
        remarkPlugins={[remarkGfm]}
        allowedElements={['p', 'code', 'strong', 'em']}
        unwrapDisallowed
        components={INLINE}
      >
        {text}
      </Markdown>
    </span>
  )
}
