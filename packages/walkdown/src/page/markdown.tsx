import { createContext, Fragment, use } from 'react'
import type { ReactNode } from 'react'
import Markdown from 'react-markdown'
import type { Components, ExtraProps } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { PseudoMark } from '@tiniestfox/kit/ui/marks'
import { fenceRunsOf, type FenceRuns } from '@tiniestfox/kit/ui/syntax'
import { claimOf } from '../record/refs.ts'
import type { RefTarget } from '../view/model.ts'
import { BlockContext, ClaimRef, OutsideLink } from './link.tsx'
import { CODE, Rich } from './rich.tsx'
import { textOf } from './source.ts'
import { coloured } from './syntax.tsx'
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
 * there does, and a fence's code never is. A fence with a language draws in the colour
 * `build` worked out for it (`fenceSyntaxOf`), and a ```` ```pseudo ```` fence inside the
 * kit's pseudo mark, so it is never read as code that runs.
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
  readonly refs: ReadonlyMap<string, RefTarget>
  readonly onOpen: (claim: string) => void
}

export const RefContext = createContext<RefOpener | null>(null)

/**
 * A link: to a claim when its target is `#` and an id (`record/refs.ts`), elsewhere when
 * not (`link.tsx` draws both). A reference's target is already the claim's address on a
 * built page, but the click goes through the page so its back knows a page was opened; and
 * it stops there, so the row it may sit in does not open its own page too. One naming no
 * claim is its words, since `check` refuses it and there is nothing for it to open.
 */
function Anchor({ href, children }: { href: string | undefined; children: ReactNode }) {
  const opener = use(RefContext)
  const block = use(BlockContext)
  const id = href === undefined ? null : claimOf(href)
  if (href === undefined || id === null) {
    return (
      <OutsideLink href={href} block={block}>
        {children}
      </OutsideLink>
    )
  }
  const target = opener?.refs.get(id)
  if (opener === null || target === undefined) return <span>{children}</span>
  return (
    <ClaimRef
      href={href}
      id={id}
      target={target}
      block={block}
      title={<Rich text={target.title} />}
      // The card's line names its own references as words: a card is not a place to click on.
      line={
        target.line === null ? null : (
          <RefContext value={null}>
            <Unmarked>
              <MarkdownView text={target.line} size="small" />
            </Unmarked>
          </RefContext>
        )
      }
      onOpen={() => opener.onOpen(id)}
    >
      {children}
    </ClaimRef>
  )
}

/**
 * The syntax colour `build` worked out for every fence in the record's markdown, by the kit's
 * `fenceKey`. Empty where the page was built before it, and its fences draw in ink.
 */
export const FenceColour = createContext<FenceRuns>({})

/**
 * A fence's code in its colours, line by line. react-markdown hands it over with the newline
 * that closes its last line, which is not a line of its own.
 */
function FenceCode({ className, text }: { className: string; text: string }) {
  const runs = fenceRunsOf(use(FenceColour), className, text)
  const lines = (text.endsWith('\n') ? text.slice(0, -1) : text).split('\n')
  return (
    <code className={`${CODE} ${className}`}>
      {lines.map((line, i) => (
        <Fragment key={i}>
          {i > 0 && '\n'}
          {coloured(line, runs?.[i], 0)}
        </Fragment>
      ))}
    </code>
  )
}

type Element = NonNullable<ExtraProps['node']>
type ElementContent = Element['children'][number]

/** The hast children of a node that are not whitespace between elements. */
const solid = (node: Element): ElementContent[] =>
  node.children.filter((c) => c.type !== 'text' || c.value.trim() !== '')

/**
 * A list item that is only a link, as a See also list is written: the link stands alone, so
 * it is drawn as a block. A loose list wraps the link in a paragraph.
 */
function alone(item: ElementContent): boolean {
  if (item.type !== 'element') return false
  const kids = solid(item)
  const only = kids.at(0)
  if (kids.length !== 1 || only?.type !== 'element') return false
  if (only.tagName === 'a') return true
  if (only.tagName !== 'p') return false
  const inner = solid(only)
  const link = inner.at(0)
  return inner.length === 1 && link?.type === 'element' && link.tagName === 'a'
}

/**
 * A list. One whose every item is a link standing alone is a stack of block links, 8px
 * apart, with no markers: the boxes already say where each item starts.
 */
function List({
  node,
  ordered,
  children,
}: {
  node: Element | undefined
  ordered: boolean
  children: ReactNode
}) {
  const items = node === undefined ? [] : solid(node)
  if (items.length > 0 && items.every(alone)) {
    const Stack = ordered ? 'ol' : 'ul'
    return (
      <Stack data-links className="flex flex-col items-start gap-2">
        {children}
      </Stack>
    )
  }
  return ordered ? (
    <ol className="flex list-decimal flex-col gap-1 pl-5">{children}</ol>
  ) : (
    <ul className="flex list-[square] flex-col gap-1 pl-4">{children}</ul>
  )
}

const PRE =
  'overflow-x-auto px-3 py-2 font-mono text-code [&_code]:bg-transparent [&_code]:p-0 [&_code]:text-ink'

/** A `pre` whose code is a ```` ```pseudo ```` fence. */
function isPseudo(pre: Element): boolean {
  const code = pre.children.find((c) => c.type === 'element')
  const names = code?.type === 'element' ? code.properties['className'] : undefined
  return Array.isArray(names) && names.includes('language-pseudo')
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
  ul: ({ node, children }) => (
    <List node={node} ordered={false}>
      {children}
    </List>
  ),
  ol: ({ node, children }) => (
    <List node={node} ordered>
      {children}
    </List>
  ),
  li: ({ node, children }) => (
    <li className="marker:text-muted">
      <BlockContext value={node !== undefined && alone(node)}>
        <Marked>{children}</Marked>
      </BlockContext>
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
  // Only a fence's code has a class, the `language-<lang>` its info string gives it.
  code: ({ className, children }) =>
    className !== undefined && typeof children === 'string' ? (
      <FenceCode className={className} text={children} />
    ) : (
      <CodeTerm text={typeof children === 'string' ? children : ''}>
        <code className={CODE}>{children}</code>
      </CodeTerm>
    ),
  // A fence's code keeps the source's lines and scrolls inside its own box, never the page.
  // Pseudo-code sits on the ground in the dashed mark instead of on `raised` in a ruled box,
  // as a sketch does.
  pre: ({ node, children }) =>
    node !== undefined && isPseudo(node) ? (
      <PseudoMark>
        <pre className={`${PRE} bg-ground`}>
          <Unmarked>{children}</Unmarked>
        </pre>
      </PseudoMark>
    ) : (
      <pre className={`${PRE} border border-rule bg-raised`}>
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
