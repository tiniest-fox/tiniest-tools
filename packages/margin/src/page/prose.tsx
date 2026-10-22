import Markdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'

/*
 * The record's markdown. Through a library, CommonMark with GFM, because hand-rolling it is
 * the trap; raw HTML stays text, since react-markdown never renders it unless told to.
 */

const LINKS: Components = {
  a: ({ children, href }) => (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  ),
}

/** A block of the record's text: a group's, or the record's introduction. */
export function Prose({ text }: { text: string }) {
  return (
    <div className="mg-prose">
      <Markdown remarkPlugins={[remarkGfm]} components={LINKS}>
        {text}
      </Markdown>
    </div>
  )
}

/*
 * One line of the record where the page draws a line rather than a block: a file's reason, a
 * note, a concern. Code and emphasis are drawn; every other element, a link among them, is
 * unwrapped to its words, because the line can sit inside a button, which may hold no link and no block.
 */
export function Inline({ text }: { text: string }) {
  return (
    <Markdown
      remarkPlugins={[remarkGfm]}
      allowedElements={['code', 'strong', 'em']}
      unwrapDisallowed
    >
      {text}
    </Markdown>
  )
}
