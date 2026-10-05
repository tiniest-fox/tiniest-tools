import { Children, createContext, Fragment, use, useMemo, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import Markdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import type { Terms } from '@tiniestfox/kit/glossary'
import { isObject } from '@tiniestfox/kit/json'
import { Coloured } from '@tiniestfox/kit/ui/code'
import { PseudoMark } from '@tiniestfox/kit/ui/marks'
import { PSEUDO } from '@tiniestfox/kit/ui/pseudo'
import { fenceRunsOf, type FenceRuns } from '@tiniestfox/kit/ui/syntax'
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
 * The colour of the code fences in the prose below, as the server worked it out
 * (`serve/fences.ts`): the experiment's at the page's root, and a markdown file's beside it
 * where Method draws one rendered. A fence the table has no entry for draws in plain ink.
 */
const FenceContext = createContext<FenceRuns>({})

/** Its children's prose finds its fences in `runs` too, beside the ones already given. */
export function Fences({ runs, children }: { runs: FenceRuns; children: ReactNode }) {
  const was = use(FenceContext)
  const merged = useMemo(() => ({ ...was, ...runs }), [was, runs])
  return <FenceContext value={merged}>{children}</FenceContext>
}

/** A block's code in the colour its fence was given; inline code, and a fence with none, as written. */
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

/** Whether a `pre` holds a pseudo fence, by the class its code is given: `language-pseudo`. */
function holdsPseudo(node: { readonly children: readonly unknown[] } | undefined): boolean {
  const code = node?.children[0]
  const props = isObject(code) ? code['properties'] : undefined
  const names = isObject(props) ? props['className'] : undefined
  return Array.isArray(names) && names.includes(`language-${PSEUDO}`)
}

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
  code: ({ className, children }) => <Code className={className}>{children}</Code>,
  // Pseudo-code is marked as such, so it is never read as code the take runs.
  pre: ({ node, children }) =>
    holdsPseudo(node) ? (
      <PseudoMark>
        <pre>{children}</pre>
      </PseudoMark>
    ) : (
      <pre>{children}</pre>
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
