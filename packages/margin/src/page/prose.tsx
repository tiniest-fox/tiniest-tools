import type { ReactNode } from 'react'
import Markdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { CodeTerm, Marked, Unmarked } from './terms.tsx'

/*
 * The record's markdown. Through a library, CommonMark with GFM, because hand-rolling it is
 * the trap; raw HTML stays text, since react-markdown never renders it unless told to. Its
 * text is marked with the record's terms wherever a mark context is given; a fence and a
 * link's words never are, as `check` counts them (`record/glossary.ts`).
 */

const marked = ({ children }: { children?: ReactNode }): ReactNode => <Marked>{children}</Marked>

const BLOCK: Components = {
  p: (props) => <p>{marked(props)}</p>,
  li: (props) => <li>{marked(props)}</li>,
  strong: (props) => <strong>{marked(props)}</strong>,
  em: (props) => <em>{marked(props)}</em>,
  del: (props) => <del>{marked(props)}</del>,
  h1: (props) => <h1>{marked(props)}</h1>,
  h2: (props) => <h2>{marked(props)}</h2>,
  h3: (props) => <h3>{marked(props)}</h3>,
  h4: (props) => <h4>{marked(props)}</h4>,
  h5: (props) => <h5>{marked(props)}</h5>,
  h6: (props) => <h6>{marked(props)}</h6>,
  td: (props) => <td>{marked(props)}</td>,
  th: (props) => <th>{marked(props)}</th>,
  a: ({ children, href }) => (
    <a href={href} target="_blank" rel="noreferrer">
      <Unmarked>{children}</Unmarked>
    </a>
  ),
  // A fence's code is never marked; its `code` element is drawn as written.
  pre: ({ children }) => (
    <Unmarked>
      <pre>{children}</pre>
    </Unmarked>
  ),
  code: ({ className, children }) =>
    className === undefined ? (
      <CodeTerm>{children}</CodeTerm>
    ) : (
      <code className={className}>{children}</code>
    ),
}

/** A block of the record's text: a group's, the record's introduction, or a definition. */
export function Prose({ text }: { text: string }) {
  return (
    <div className="mg-prose">
      <Markdown remarkPlugins={[remarkGfm]} components={BLOCK}>
        {text}
      </Markdown>
    </div>
  )
}

/*
 * One line of the record where the page draws a line rather than a block: a file's reason, a
 * note, a concern. Code and emphasis are drawn; a link is drawn as its words, unmarked, and
 * every other element is unwrapped to its words, because the line can sit inside a button,
 * which may hold no link and no block.
 */
const LINE: Components = {
  p: marked,
  strong: (props) => <strong>{marked(props)}</strong>,
  em: (props) => <em>{marked(props)}</em>,
  a: ({ children }) => <Unmarked>{children}</Unmarked>,
  code: ({ children }) => <CodeTerm>{children}</CodeTerm>,
}

export function Inline({ text }: { text: string }) {
  return (
    <Markdown
      remarkPlugins={[remarkGfm]}
      allowedElements={['p', 'a', 'code', 'strong', 'em']}
      unwrapDisallowed
      components={LINE}
    >
      {text}
    </Markdown>
  )
}
