import { createContext } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '@tiniestfox/kit/ui/icons'
import type { IconName } from '@tiniestfox/kit/ui/icons'
import type { ClaimKind } from '../record/schema.ts'
import type { RefTarget } from '../view/model.ts'
import type { At } from './card.tsx'
import { placed, touch, useCard } from './card.tsx'
import { HUE } from './rich.tsx'

/*
 * Links, as the link-callout round settled them
 * (`.atelier/2026-10/link-callout/2026-10-02-final/boxed-v5.tsx`). A link that goes somewhere
 * in the record, or to a pull request, is boxed: a square cell holding an icon, joined to a
 * box holding the words, both on a `rule-strong` hairline that turns ink under the pointer.
 * A typed claim's cell carries its kind's icon on its kind's tint; everything else is white
 * with a muted icon. Its words stay ink on white, so the tint is only ever in the cell.
 *
 * Any other link, a commit or an outside address, stays a word on an underline, with `↗`
 * after it when it leaves the page: boxing every link would box half a paragraph.
 *
 * Inline and block are the same two boxes. A block link stands alone in a list — a list
 * item that is only a link, a sketch's code links, the header's pull requests — so it gets
 * more room inside, a square cell as tall as the link, and never breaks across lines.
 */

/** A list whose items are links standing alone: each draws as a block. */
export const BlockContext = createContext(false)

// Written out whole so Tailwind's scan finds each class.
const CELL_TINT: Readonly<Record<ClaimKind, string>> = {
  tradeoff: 'bg-tradeoff-tint',
  open: 'bg-open-tint',
  risk: 'bg-risk-tint',
  breaking: 'bg-breaking-tint',
  measured: 'bg-measured-tint',
}
// The words deepen under the pointer: to the kind's hover on a typed claim, since `raised`
// is grey beside a tinted cell, and to `raised` on anything else.
const WORDS_HOVER: Readonly<Record<ClaimKind, string>> = {
  tradeoff: 'group-hover:bg-tradeoff-hover',
  open: 'group-hover:bg-open-hover',
  risk: 'group-hover:bg-risk-hover',
  breaking: 'group-hover:bg-breaking-hover',
  measured: 'group-hover:bg-measured-hover',
}

/** The element a boxed link is drawn in: an `a` or a `button` takes it. */
export const boxed = (block: boolean): string =>
  `group cursor-pointer text-ink no-underline disabled:cursor-default ${block ? 'inline-flex max-w-full items-stretch' : ''}`

/**
 * The two boxes, inside an element styled `boxed`. `kind` is a typed claim's, null for a
 * plain claim or anything that is not a claim. `live` is false for a link with nowhere to
 * go, which keeps its look and takes no hover.
 */
export function Boxed({
  icon,
  kind,
  block,
  live = true,
  children,
}: {
  icon: IconName
  kind: ClaimKind | null
  block: boolean
  live?: boolean
  children: ReactNode
}) {
  const edge = `border-rule-strong ${live ? 'group-hover:border-ink' : ''}`
  const cell = kind === null ? 'bg-ground' : CELL_TINT[kind]
  const hover = !live ? '' : kind === null ? 'group-hover:bg-raised' : WORDS_HOVER[kind]
  const ink = kind === null ? 'text-muted' : HUE[kind]
  // A claim's icon is the size a row's evidence draws; a pull request's and code's a pixel
  // under, as the round drew them, since their glyphs fill more of the square.
  const glyph = <Icon name={icon} size={kind === null && icon !== 'claim' ? 11 : 12} />
  if (block) {
    return (
      <>
        <span
          className={`flex w-[calc(1lh+10px)] shrink-0 items-center justify-center border border-r-0 ${cell} ${edge} ${ink}`}
        >
          {glyph}
        </span>
        <span className={`min-w-0 border bg-ground px-2 py-1 ${hover} ${edge}`}>{children}</span>
      </>
    )
  }
  // Each box an inline box with the same padding and border, so the two are one height by
  // construction; cloned decoration keeps the words boxed on each line they wrap to. The
  // icon is drawn inline here (the kit draws it as a block) so it sits on the text's line.
  return (
    <>
      <span
        className={`border border-r-0 box-decoration-clone px-[5px] py-px ${cell} ${edge} [&_svg]:inline [&_svg]:align-[-0.1em]`}
      >
        <span className={`inline-flex ${ink}`}>{glyph}</span>
      </span>
      <span className={`border bg-ground box-decoration-clone px-1 py-px ${hover} ${edge}`}>
        {children}
      </span>
    </>
  )
}

/** A link the page knows is a pull request: GitHub's `/pull/<n>` address. */
export const isPull = (href: string): boolean => /\/pull\/\d+\/?$/.test(href)

/**
 * A link out of the record: a pull request boxed, anything else its words on an underline
 * with `↗` after them, since it leaves the page.
 */
export function OutsideLink({
  href,
  block,
  children,
}: {
  href: string | undefined
  block: boolean
  children: ReactNode
}) {
  if (href !== undefined && isPull(href)) {
    return (
      <a href={href} data-pr className={boxed(block)}>
        <Boxed icon="pull" kind={null} block={block}>
          {children}
        </Boxed>
      </a>
    )
  }
  return (
    <a href={href} className={UNDERLINED}>
      {children}
      <span className="ml-px inline-block align-[-1px]">
        <Icon name="outside" size={11} />
      </span>
    </a>
  )
}

/** A link that stays a word: ink on a `rule-strong` underline that turns ink under the pointer. */
export const UNDERLINED =
  'text-ink underline decoration-rule-strong underline-offset-2 hover:decoration-ink'

const KIND_WORD: Readonly<Record<ClaimKind, string>> = {
  tradeoff: 'tradeoff',
  open: 'open question',
  risk: 'risk',
  breaking: 'breaking',
  measured: 'measured',
}

/**
 * What a reference opens, before it is opened: on the term card's frame, so a reader learns
 * one card. The kind and id, the title, the line, and `OPEN →`. `title` and `line` are drawn
 * by the caller, which has the markdown this file cannot import.
 */
function RefCard({
  at,
  id,
  target,
  title,
  line,
  onOpen,
  onEnter,
  onLeave,
}: {
  at: At
  id: string
  target: RefTarget
  title: ReactNode
  line: ReactNode
  onOpen: () => void
  onEnter: () => void
  onLeave: () => void
}) {
  const { kind } = target
  return createPortal(
    <span
      data-ref-card={id}
      role="tooltip"
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      // A portal's events still reach the row the reference sits in, which would open its page.
      onClick={(e) => e.stopPropagation()}
      className="fixed z-40 block max-w-[calc(100vw-16px)] border border-rule-strong bg-ground p-3 text-left font-sans text-small leading-[1.45] font-normal text-ink normal-case no-underline shadow-menu"
      style={placed(at)}
    >
      <span className="flex items-center gap-1.5 font-mono text-tag text-muted uppercase">
        <span className={kind === null ? 'text-muted' : HUE[kind]}>
          <Icon name={kind ?? 'plain'} size={12} />
        </span>
        {kind === null ? 'claim' : KIND_WORD[kind]} · #{id}
      </span>
      <span className="mt-1 block font-semibold">{title}</span>
      {target.line !== null && <span className="mt-1 block text-muted">{line}</span>}
      <button
        type="button"
        onClick={onOpen}
        className="mt-2 block cursor-pointer font-mono text-tag text-ink uppercase hover:underline"
      >
        Open →
      </button>
    </span>,
    document.body,
  )
}

/**
 * A reference to a claim, boxed, with its card under the pointer. On a phone, where nothing
 * hovers, a tap opens it as a click does: what a link is for, and a card on the first tap
 * would make every reference two.
 */
export function ClaimRef({
  href,
  id,
  target,
  block,
  title,
  line,
  onOpen,
  children,
}: {
  href: string
  id: string
  target: RefTarget
  block: boolean
  title: ReactNode
  line: ReactNode
  onOpen: () => void
  children: ReactNode
}) {
  const { ref, at, show, hide, stay, close } = useCard<HTMLAnchorElement>(8, '[data-ref-card]')
  const open = () => {
    close()
    onOpen()
  }
  return (
    <a
      ref={ref}
      href={href}
      data-ref={id}
      onMouseEnter={() => !touch() && show()}
      onMouseLeave={() => !touch() && hide()}
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
        open()
      }}
      className={boxed(block)}
    >
      <Boxed icon={target.kind ?? 'claim'} kind={target.kind} block={block}>
        {children}
      </Boxed>
      {at !== null && (
        <RefCard
          at={at}
          id={id}
          target={target}
          title={title}
          line={line}
          onOpen={open}
          onEnter={stay}
          onLeave={() => !touch() && hide()}
        />
      )}
    </a>
  )
}
