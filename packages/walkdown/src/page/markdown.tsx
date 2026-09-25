import Markdown from 'react-markdown'
import type { Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { CODE } from './rich.tsx'

/*
 * A markdown block, in a body or shown in place under a leaf: any markdown the author
 * writes, CommonMark with GFM, through a library, because hand-rolling CommonMark is the
 * trap. Raw HTML stays text: react-markdown turns it into a text node unless it is told
 * otherwise, and nothing here tells it otherwise. A title is not markdown; it draws backtick code only (`Rich`).
 *
 * Each element is mapped to the page's tokens, since the theme clears every default a
 * browser stylesheet would otherwise lean on.
 */

const COMPONENTS: Components = {
  p: ({ children }) => <p>{children}</p>,
  strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
  em: ({ children }) => <em className="italic">{children}</em>,
  a: ({ children, href }) => (
    <a href={href} className="underline decoration-rule-strong underline-offset-2">
      {children}
    </a>
  ),
  ul: ({ children }) => <ul className="flex list-[square] flex-col gap-1 pl-4">{children}</ul>,
  ol: ({ children }) => <ol className="flex list-decimal flex-col gap-1 pl-5">{children}</ol>,
  li: ({ children }) => <li className="marker:text-muted">{children}</li>,
  h1: ({ children }) => <h4 className="font-semibold">{children}</h4>,
  h2: ({ children }) => <h4 className="font-semibold">{children}</h4>,
  h3: ({ children }) => <h5 className="font-semibold">{children}</h5>,
  h4: ({ children }) => <h5 className="font-semibold">{children}</h5>,
  blockquote: ({ children }) => (
    <blockquote className="flex flex-col gap-2 border-l-2 border-rule-strong pl-3 text-muted">
      {children}
    </blockquote>
  ),
  code: ({ children }) => <code className={CODE}>{children}</code>,
  // A fence's code keeps the source's lines and scrolls inside its own box, never the page.
  pre: ({ children }) => (
    <pre className="overflow-x-auto border border-rule bg-raised px-3 py-2 font-mono text-code [&_code]:bg-transparent [&_code]:p-0 [&_code]:text-ink">
      {children}
    </pre>
  ),
  hr: () => <hr className="border-rule" />,
  table: ({ children }) => (
    <div className="overflow-x-auto">
      <table className="border-collapse">{children}</table>
    </div>
  ),
  th: ({ children }) => (
    <th className="border border-rule px-2 py-1 text-left font-semibold">{children}</th>
  ),
  td: ({ children }) => <td className="border border-rule px-2 py-1 align-top">{children}</td>,
}

export function MarkdownView({ text, size }: { text: string; size: 'small' | 'body' }) {
  const type = size === 'small' ? 'text-small' : 'text-body'
  return (
    <div className={`flex flex-col gap-2 ${type}`}>
      <Markdown remarkPlugins={[remarkGfm]} components={COMPONENTS}>
        {text}
      </Markdown>
    </div>
  )
}
