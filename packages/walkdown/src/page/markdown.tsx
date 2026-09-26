import Markdown from 'react-markdown'
import type { Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { CODE } from './rich.tsx'
import { textOf } from './source.ts'

/*
 * A markdown block, in a body or shown in place under a leaf: any markdown the author
 * writes, CommonMark with GFM, through a library, because hand-rolling CommonMark is the
 * trap. Raw HTML stays text: react-markdown turns it into a text node unless it is told
 * otherwise, and nothing here tells it otherwise. A claim's line, a table's cells, a caption and
 * a `how` are markdown too, lists and all. A title is not: it draws backtick code only (`Rich`).
 *
 * Each element is mapped to the page's tokens, since the theme clears every default a
 * browser stylesheet would otherwise lean on.
 */

/*
 * A table's parts, shared by a markdown table and a `table` figure: mono uppercase headings
 * on a `rule-strong` rule, `text-small` cells on hairline rules. Code in a heading keeps its
 * case, because an identifier uppercased is a different identifier. A heading row's `tr` takes
 * the hairline too, and the heading's own rule covers it.
 */
export const TABLE = 'w-full border-collapse text-small'
export const TR = 'border-b border-rule'
export const TH =
  'border-b border-rule-strong px-2 py-1.5 text-left align-bottom font-mono text-label font-medium text-muted uppercase [&_code]:normal-case'
export const TD = 'px-2 py-1.5 align-top'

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
  // A table in a body draws as a `table` figure does, since a reader cannot tell which one
  // the author wrote.
  table: ({ children }) => (
    <div className="overflow-x-auto">
      <table className={TABLE}>{children}</table>
    </div>
  ),
  // GFM has no table without a header row, so an author who wants none leaves its cells
  // empty. Drawn, those would be an empty strip over the table.
  thead: ({ node, children }) =>
    node !== undefined && textOf(node).trim() === '' ? null : <thead>{children}</thead>,
  tr: ({ children }) => <tr className={TR}>{children}</tr>,
  th: ({ children }) => <th className={TH}>{children}</th>,
  td: ({ children }) => <td className={TD}>{children}</td>,
}

const SIZE = { small: 'text-small', sentence: 'text-sentence', body: 'text-body' } as const

/** `sentence` is a claim's line, under its title. */
export function MarkdownView({ text, size }: { text: string; size: keyof typeof SIZE }) {
  const type = SIZE[size]
  return (
    <div className={`flex flex-col gap-2 ${type}`}>
      <Markdown remarkPlugins={[remarkGfm]} components={COMPONENTS}>
        {text}
      </Markdown>
    </div>
  )
}
