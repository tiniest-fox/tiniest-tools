import { Children, createContext, use } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Terms } from '@tiniestfox/kit/glossary'
import type { TermView } from '../view/model.ts'
import { Icon } from '@tiniestfox/kit/ui/icons'
import type { At } from './card.tsx'
import { placed, touch, useCard } from './card.tsx'

/*
 * The record's terms, marked where the page draws prose, as the orientation round settled
 * them (`.atelier/2026-09/orientation/2026-09-28-final/shared.tsx`): a faint dotted
 * underline on every occurrence, not the first alone. Hover shows the term's card; on a
 * phone, where nothing hovers, a tap does. The card's `Glossary` link, or a click on the
 * term at desk, goes to its entry on the glossary page.
 *
 * Marks are given by context, like references, because prose is drawn at every depth. Code,
 * map stations, hop labels and the card's own definition are drawn under `Unmarked`, or
 * never ask: a title is marked only where the caller says so.
 */

export interface Marking {
  readonly terms: Terms
  readonly glossary: readonly TermView[]
  /** Opens the glossary page on an entry. */
  readonly onTerm: (entry: number) => void
  /**
   * A definition drawn as markdown. Given by the page, because `markdown.tsx` marks its
   * text through this file, and drawing markdown here would make the two import each other.
   */
  readonly definition: (text: string) => ReactNode
}

export const MarkContext = createContext<Marking | null>(null)

/** What is drawn under it is never marked: a fence's code, a card's definition. */
export function Unmarked({ children }: { children: ReactNode }) {
  return <MarkContext value={null}>{children}</MarkContext>
}

const MARK = 'underline decoration-dotted decoration-rule-strong underline-offset-4'

/**
 * The card, fixed to the window over the page rather than set inside the text: a term may
 * sit in a table or a map's column, whose own scrolling would clip it.
 */
function Card({
  at,
  term,
  definition,
  onGlossary,
  onEnter,
  onLeave,
}: {
  at: At
  term: TermView
  definition: ReactNode
  onGlossary: () => void
  onEnter: () => void
  onLeave: () => void
}) {
  return createPortal(
    <span
      data-term-card
      role="tooltip"
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      // A portal's events still reach the row the term sits in, which would open its page.
      onClick={(e) => e.stopPropagation()}
      className="fixed z-40 block max-w-[calc(100vw-16px)] border border-rule-strong bg-ground p-3 text-left font-sans text-small leading-[1.45] font-normal text-ink normal-case shadow-menu"
      style={placed(at)}
    >
      <span className="block font-semibold">{term.term}</span>
      {term.aliases.length > 0 && (
        <span className="mt-0.5 block font-mono text-tag text-muted">
          also {term.aliases.join(', ')}
        </span>
      )}
      <span className="mt-1.5 block">
        <Unmarked>{definition}</Unmarked>
      </span>
      <button
        type="button"
        onClick={onGlossary}
        className="mt-2 inline-flex cursor-pointer items-center gap-1 font-mono text-tag text-ink uppercase hover:underline"
      >
        Glossary <Icon name="chevron" size={11} />
      </button>
    </span>,
    document.body,
  )
}

/** One marked occurrence: the words as written, dotted, with the card on hover or tap. */
function Term({ entry, m, children }: { entry: number; m: Marking; children: ReactNode }) {
  const { ref, at, show, hide, stay, close } = useCard<HTMLSpanElement>(4, '[data-term-card]')
  const term = m.glossary.at(entry)

  if (term === undefined) return children
  return (
    <span
      ref={ref}
      data-term={entry}
      onMouseEnter={() => !touch() && show()}
      onMouseLeave={() => !touch() && hide()}
      onClick={(e) => {
        // In a row, which is a button, the click would open the row's page too.
        e.preventDefault()
        e.stopPropagation()
        if (!touch()) m.onTerm(entry)
        else if (at === null) show()
        else close()
      }}
      className={`cursor-pointer ${MARK}`}
    >
      {children}
      {at !== null && (
        <Card
          at={at}
          term={term}
          definition={m.definition(term.definition)}
          onGlossary={() => {
            close()
            m.onTerm(entry)
          }}
          onEnter={stay}
          onLeave={() => !touch() && hide()}
        />
      )}
    </span>
  )
}

/** Plain text with each term in it marked. */
export function markText(text: string, m: Marking | null): ReactNode {
  if (m === null) return text
  const hits = m.terms.find(text)
  if (hits.length === 0) return text
  const out: ReactNode[] = []
  let from = 0
  for (const hit of hits) {
    if (hit.index > from) out.push(text.slice(from, hit.index))
    out.push(
      <Term key={hit.index} entry={hit.entry} m={m}>
        {text.slice(hit.index, hit.index + hit.length)}
      </Term>,
    )
    from = hit.index + hit.length
  }
  if (from < text.length) out.push(text.slice(from))
  return out
}

/** A run of children with the terms in their text marked, the elements among them left as they are. */
export function Marked({ children }: { children: ReactNode }) {
  const m = use(MarkContext)
  if (m === null) return children
  return Children.map(children, (c) => (typeof c === 'string' ? markText(c, m) : c))
}

/** Inline code, marked as a whole when its whole text is a term: `` `manual_edit` ``. */
export function CodeTerm({ text, children }: { text: string; children: ReactNode }) {
  const m = use(MarkContext)
  const entry = m === null ? null : m.terms.whole(text.trim())
  if (m === null || entry === null) return children
  return (
    <Term entry={entry} m={m}>
      {children}
    </Term>
  )
}
