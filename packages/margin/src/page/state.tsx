import type { ReactNode } from 'react'
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { Review, Verdict } from '../record/model.ts'
import { postSubmit, type Posted } from './api.ts'
import {
  draftKey,
  EMPTY,
  keptJson,
  parseKept,
  storeKey,
  type Kept,
  type PageDraft,
} from './drafts.ts'
import type { Where } from './prompt.ts'

/*
 * One review's state: the drafts, the line being written on, the summary and the verdict,
 * kept in browser storage as they change, and where the submit has got to. A refused submit
 * keeps everything; a posted one clears storage and leaves a receipt where the form was.
 *
 * A published page has none of it: it is read-only, so it neither reads storage nor writes
 * it, and every control that would draft, ask or submit reads `published` and stays away.
 */

/** What this browser kept under `key`; nothing where storage is refused. */
export function loadKept(key: string): Kept {
  try {
    return parseKept(window.localStorage.getItem(key))
  } catch {
    return EMPTY
  }
}

function saveKept(key: string, kept: Kept): void {
  const json = keptJson(kept)
  try {
    if (json === null) window.localStorage.removeItem(key)
    else window.localStorage.setItem(key, json)
  } catch {
    // Storage refused, private browsing or full: the drafts live as long as the page.
  }
}

/** The token the server embedded in the page, which a submit must carry. */
const token = (): string =>
  document.querySelector('meta[name="margin-token"]')?.getAttribute('content') ?? ''

/** Where the submit is. */
export type Phase =
  | { readonly kind: 'idle' }
  | { readonly kind: 'posting' }
  | { readonly kind: 'failed'; readonly status: number; readonly error: string }
  | {
      readonly kind: 'posted'
      readonly url: string
      readonly at: Date
      readonly verdict: Verdict
      readonly line: number
      readonly outside: number
    }

export interface ReviewState {
  readonly review: Review
  /**
   * When `publish` built this page, ISO 8601; null on the page `review` serves. A published
   * page is read-only: no drafts, no questions, no submit.
   */
  readonly published: string | null
  readonly drafts: readonly PageDraft[]
  readonly summary: string
  readonly verdict: Verdict
  /** The draft key of the line being written on, or null. */
  readonly editing: string | null
  readonly phase: Phase
  /** Where the open question is about, or null. A question is never kept: closing it drops it. */
  readonly asking: Where | null
  /** Opens a question's box, or closes it with null; it closes the line being written on. */
  readonly ask: (w: Where | null) => void
  /** Opens a draft's editor, or closes it with null; it closes any open question. */
  readonly edit: (key: string | null) => void
  readonly save: (d: PageDraft) => void
  readonly remove: (key: string) => void
  readonly setSummary: (s: string) => void
  readonly setVerdict: (v: Verdict) => void
  /** Whether there is anything GitHub would take. */
  readonly postable: boolean
  readonly submit: () => void
  /** After a post: an empty form for another review of the same pull request. */
  readonly again: () => void
}

const Ctx = createContext<ReviewState | null>(null)

export function useReview(): ReviewState {
  const r = useContext(Ctx)
  if (r === null) throw new Error('useReview outside its provider')
  return r
}

export function ReviewProvider({
  review,
  published,
  children,
}: {
  review: Review
  published: string | null
  children: ReactNode
}) {
  const key = storeKey(review)
  // A published page is opened by anyone the link reaches, on whatever origin hosts it; a
  // draft kept there could never be submitted, so nothing is read or kept.
  const [kept, setKept] = useState<Kept>(() => (published === null ? loadKept(key) : EMPTY))
  const [editing, setEditing] = useState<string | null>(null)
  const [asking, setAsking] = useState<Where | null>(null)
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' })
  // Nothing is written once a review has posted: storage was cleared and stays clear.
  useEffect(() => {
    if (published === null && phase.kind !== 'posted') saveKept(key, kept)
  }, [key, kept, phase.kind, published])

  const verdict: Verdict = review.own ? 'comment' : kept.verdict
  const postable = kept.drafts.length > 0 || kept.summary.trim() !== '' || verdict === 'approve'

  const submit = useCallback(() => {
    setPhase({ kind: 'posting' })
    const drafts = kept.drafts.map(({ path, line, side, body }) => ({ path, line, side, body }))
    const settle = (got: Posted): void => {
      if (!got.ok) {
        setPhase({ kind: 'failed', status: got.status, error: got.error })
        return
      }
      const outside = kept.drafts.filter((d) => d.outside).length
      setPhase({
        kind: 'posted',
        url: got.url,
        at: new Date(),
        verdict,
        line: kept.drafts.length - outside,
        outside,
      })
      saveKept(key, EMPTY)
      setKept(EMPTY)
      setEditing(null)
    }
    void postSubmit({ drafts, summary: kept.summary, verdict }, token()).then(settle)
  }, [kept, verdict, key])

  const value = useMemo<ReviewState>(
    () => ({
      review,
      published,
      drafts: kept.drafts,
      summary: kept.summary,
      verdict,
      editing,
      phase,
      asking,
      // One box under the lines at a time: a question and a draft are different acts.
      ask: (w) => {
        setAsking(w)
        if (w !== null) setEditing(null)
      },
      edit: (k) => {
        setEditing(k)
        if (k !== null) setAsking(null)
      },
      save: (d) => {
        setKept((k) => ({
          ...k,
          drafts: [...k.drafts.filter((x) => draftKey(x) !== draftKey(d)), d],
        }))
        setEditing(null)
      },
      remove: (k) =>
        setKept((was) => ({ ...was, drafts: was.drafts.filter((x) => draftKey(x) !== k) })),
      setSummary: (summary) => setKept((k) => ({ ...k, summary })),
      setVerdict: (v) => setKept((k) => ({ ...k, verdict: v })),
      postable,
      submit,
      again: () => setPhase({ kind: 'idle' }),
    }),
    [review, published, kept, verdict, editing, asking, phase, postable, submit],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
