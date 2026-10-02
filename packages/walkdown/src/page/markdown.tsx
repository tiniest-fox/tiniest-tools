import { createContext, use } from 'react'
import type { ReactNode } from 'react'
import Markdown from 'react-markdown'
import type { Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { claimOf } from '../record/refs.ts'
import { CODE } from './rich.tsx'
import { textOf } from './source.ts'
import { CodeTerm, Marked, Unmarked } from './terms.tsx'

/*
 * A markdown block, in a body or shown in place under a leaf: any markdown the author
 * writes, CommonMark with GFM, through a library, because hand-rolling CommonMark is the
 * trap. Raw HTML stays text: react-markdown turns it into a text node unless it is told
 * otherwise, and nothing here tells it otherwise. A claim's line, a table's cells, a caption and
 * a `how` are markdown too, lists and all. A title is not: it draws backtick code only (`Rich`).
 *
 * Each element is mapped to the page's tokens, since the theme clears every default a
 * browser stylesheet would otherwise lean on. An element that holds text marks the glossary's
 * terms in it (`terms.tsx`); a link's words are not marked, since the link is what a click
 * there does, and a fence's code never is.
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

/**
 * What a reference needs to open its claim: the claims a reference can open (`View.refs`),
 * and the page's own open, which takes the claim's id and goes to its address. Given once,
 * at the page's root, because markdown is drawn at every depth and in every figure, and
 * none of them should have to pass it on.
 */
export interface RefOpener {
  readonly refs: ReadonlyMap<string, string>
  readonly onOpen: (claim: string) => void
}

export const RefContext = createContext<RefOpener | null>(null)

const LINK = 'underline decoration-rule-strong underline-offset-2'

/**
 * A link: to a claim when its target is `#` and an id (`record/refs.ts`), elsewhere when
 * not. A reference's target is already the claim's address on a built page, but the click
 * goes through the page so its back knows a page was opened; and it stops there, so the
 * row it may sit in does not open its own page too. One naming no claim is its words,
 * since `check` refuses it and there is nothing for it to open.
 */
function Anchor({ href, children }: { href: string | undefined; children: ReactNode }) {
  const opener = use(RefContext)
  const id = href === undefined ? null : claimOf(href)
  if (id === null) {
    return (
      <a href={href} className={LINK}>
        {children}
      </a>
    )
  }
  if (opener === null || !opener.refs.has(id)) return <span>{children}</span>
  return (
    <a
      href={href}
      data-ref={id}
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
        opener.onOpen(id)
      }}
      className={`${LINK} cursor-pointer`}
    >
      {children}
    </a>
  )
}

const COMPONENTS: Components = {
  p: ({ children }) => (
    <p>
      <Marked>{children}</Marked>
    </p>
  ),
  strong: ({ children }) => (
    <strong className="font-semibold">
      <Marked>{children}</Marked>
    </strong>
  ),
  em: ({ children }) => (
    <em className="italic">
      <Marked>{children}</Marked>
    </em>
  ),
  // Unmarked to its depth: `**bold**` inside a link's words would mark them otherwise.
  a: ({ children, href }) => (
    <Anchor href={href}>
      <Unmarked>{children}</Unmarked>
    </Anchor>
  ),
  ul: ({ children }) => <ul className="flex list-[square] flex-col gap-1 pl-4">{children}</ul>,
  ol: ({ children }) => <ol className="flex list-decimal flex-col gap-1 pl-5">{children}</ol>,
  li: ({ children }) => (
    <li className="marker:text-muted">
      <Marked>{children}</Marked>
    </li>
  ),
  h1: ({ children }) => (
    <h4 className="font-semibold">
      <Marked>{children}</Marked>
    </h4>
  ),
  h2: ({ children }) => (
    <h4 className="font-semibold">
      <Marked>{children}</Marked>
    </h4>
  ),
  h3: ({ children }) => (
    <h5 className="font-semibold">
      <Marked>{children}</Marked>
    </h5>
  ),
  h4: ({ children }) => (
    <h5 className="font-semibold">
      <Marked>{children}</Marked>
    </h5>
  ),
  blockquote: ({ children }) => (
    <blockquote className="flex flex-col gap-2 border-l-2 border-rule-strong pl-3 text-muted">
      {children}
    </blockquote>
  ),
  code: ({ children }) => (
    <CodeTerm text={typeof children === 'string' ? children : ''}>
      <code className={CODE}>{children}</code>
    </CodeTerm>
  ),
  // A fence's code keeps the source's lines and scrolls inside its own box, never the page.
  pre: ({ children }) => (
    <pre className="overflow-x-auto border border-rule bg-raised px-3 py-2 font-mono text-code [&_code]:bg-transparent [&_code]:p-0 [&_code]:text-ink">
      <Unmarked>{children}</Unmarked>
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
  th: ({ children }) => (
    <th className={TH}>
      <Marked>{children}</Marked>
    </th>
  ),
  td: ({ children }) => (
    <td className={TD}>
      <Marked>{children}</Marked>
    </td>
  ),
}

const SIZE = {
  meta: 'text-meta',
  small: 'text-small',
  sentence: 'text-sentence',
  body: 'text-body',
  lead: 'text-lead',
} as const

/** `sentence` is a claim's line, under its title; `lead` is the header's `Why`. */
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
