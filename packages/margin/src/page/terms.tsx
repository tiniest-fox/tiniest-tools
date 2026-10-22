import { termsOf, type Terms } from '@tiniestfox/kit/glossary'
import { useTooltip } from '@tiniestfox/kit/ui/tooltip'
import { Children, createContext, use, useMemo, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Term } from '../record/model.ts'

/*
 * The record's terms, marked where the page draws its prose: a dotted underline on every
 * occurrence, the definition on hover, the entry on the cover on a click. Which words are
 * terms is the kit's matcher, the one `check` counts uses with (`record/glossary.ts`), and
 * what is skipped here is what it skips there: a fence, a link's words, and a code span
 * unless a term is its whole text. Marks are given by context because prose is drawn at
 * every depth; a null context under a fence, a link or a definition turns them off.
 */

export interface Marking {
  readonly terms: Terms
  readonly glossary: readonly Term[]
  readonly onTerm: (entry: number) => void
}

export const MarkContext = createContext<Marking | null>(null)

/** Marks for `glossary` under its children, opening an entry through `onTerm`. */
export function Marks({
  glossary,
  onTerm,
  children,
}: {
  glossary: readonly Term[]
  onTerm: (entry: number) => void
  children: ReactNode
}) {
  const m = useMemo(() => ({ terms: termsOf(glossary), glossary, onTerm }), [glossary, onTerm])
  return <MarkContext value={glossary.length === 0 ? null : m}>{children}</MarkContext>
}

/** Its children drawn with no marks: a fence's code, a link's words, a definition. */
export function Unmarked({ children }: { children: ReactNode }) {
  return <MarkContext value={null}>{children}</MarkContext>
}

/*
 * The definition is the kit's tooltip, fixed to the window and drawn at the body: inside the
 * prose it would be clipped by the scrolling note bar, and a block inside a paragraph or a
 * button is not valid HTML.
 */
function Mark({ entry, m, children }: { entry: number; m: Marking; children: ReactNode }) {
  const { anchor, tooltip } = useTooltip()
  const t = m.glossary.at(entry)
  if (t === undefined) return children
  return (
    <span
      className="mg-term"
      {...anchor('term', {
        title: t.term,
        body: (
          <>
            <span style={{ display: 'block' }}>{t.definition}</span>
            <span className="mg-termlink">Glossary ›</span>
          </>
        ),
      })}
      onClick={(e) => {
        // A reason sits inside its piece's button, whose own click opens the piece.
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
  return Children.map(children, (c) => (typeof c === 'string' ? markText(c, m) : c))
}

/** Inline code, marked as a whole when its whole text is a term: `` `manual_edit` ``. */
export function CodeTerm({ children }: { children: ReactNode }) {
  const m = use(MarkContext)
  const entry = m === null || typeof children !== 'string' ? null : m.terms.whole(children.trim())
  const code = <code>{children}</code>
  if (m === null || entry === null) return code
  return (
    <Mark entry={entry} m={m}>
      {code}
    </Mark>
  )
}
