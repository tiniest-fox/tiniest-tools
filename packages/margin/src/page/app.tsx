import { useCallback, useEffect, useState } from 'react'
import type { Progress, Review } from '../record/model.ts'
import { getProgress, getReview } from './api.ts'
import { CoverPage } from './cover.tsx'
import { GroupPage } from './group.tsx'
import { Loading } from './loading.tsx'
import { numberOf } from './pieces.ts'
import { Rail } from './rail.tsx'
import { StalePage } from './stale.tsx'
import { ReviewProvider } from './state.tsx'
import { Marks } from './terms.tsx'

/*
 * The reviewer's page: the steps while `review` builds the review, then the record as the
 * chosen study draws it (`.atelier/2026-10/pr-review-page/2026-10-22-final/group-rail-v2.tsx`),
 * a rail of groups beside the cover or one group at a time; or, for a record that no longer
 * matches the head, the report in its place.
 */

/** How often the steps are asked for while the review is built. */
const POLL_MS = 250

/** The cover's index: the page before the first group. */
const COVER = -1

/** The group a page address names, `#<group id>`; the cover without one. */
function indexFromHash(review: Review): number {
  const id = decodeURIComponent(window.location.hash.slice(1))
  return review.groups.findIndex((g) => g.id === id)
}

/** The record, one group at a time, with the rail beside it. */
export function ReviewPage({
  review,
  published = null,
}: {
  review: Review
  /** When `publish` built the page, which makes it read-only; null on the served page. */
  published?: string | null
}) {
  const [index, setIndex] = useState(() => indexFromHash(review))
  // The glossary entry a mark's click asked for; a new object each click, so a second click
  // on the same term scrolls to it again.
  const [term, setTerm] = useState<{ readonly entry: number } | null>(null)
  const all = review.groups
  const group = index === COVER ? undefined : all.at(index)
  // A new group starts at its heading, wherever the last one was left; a term's click lands
  // on its entry. Here rather than in the cover, because a parent's effect runs after its
  // children's and would scroll back to the top.
  useEffect(() => {
    const entry =
      index === COVER && term !== null
        ? document.querySelector(`[data-term="${term.entry}"]`)
        : null
    if (entry === null) window.scrollTo({ top: 0 })
    else entry.scrollIntoView({ block: 'start' })
  }, [index, term])
  useEffect(() => {
    document.title = `#${review.pr.number} ${review.title} · margin`
  }, [review])
  const go = (i: number): void => {
    const to = Math.max(COVER, Math.min(all.length - 1, i))
    const id = to === COVER ? undefined : all.at(to)?.id
    const { pathname, search } = window.location
    window.history.replaceState(null, '', id === undefined ? `${pathname}${search}` : `#${id}`)
    setTerm(null)
    setIndex(to)
  }
  const onTerm = useCallback((entry: number): void => {
    const { pathname, search } = window.location
    window.history.replaceState(null, '', `${pathname}${search}`)
    setTerm({ entry })
    setIndex(COVER)
  }, [])
  const name = (i: number): string => {
    if (i === COVER) return 'Overview'
    const g = i < 0 ? undefined : all.at(i)
    if (g === undefined) return ''
    return g.other ? 'Other' : `${i + 1} · ${g.title}`
  }
  const numbered = (id: string): string =>
    id === 'other' ? 'Other' : String(numberOf(review, id) ?? id)
  return (
    <ReviewProvider review={review} published={published}>
      <Marks glossary={review.glossary} onTerm={onTerm}>
        <div className="mg">
          <Rail index={index} go={go} />
          <main className="mg-main" data-frame="wide">
            {group === undefined ? (
              <CoverPage go={go} />
            ) : (
              <GroupPage key={group.id} group={group} numberOf={numbered} />
            )}
            <footer className="mg-steps-foot">
              <button
                type="button"
                className="mg-btn"
                style={{ visibility: index > COVER ? 'visible' : 'hidden' }}
                onClick={() => go(index - 1)}
              >
                ← {name(index - 1)}
              </button>
              <button
                type="button"
                className="mg-btn"
                style={{ visibility: index < all.length - 1 ? 'visible' : 'hidden' }}
                onClick={() => go(index + 1)}
              >
                {name(index + 1)} →
              </button>
            </footer>
          </main>
        </div>
      </Marks>
    </ReviewProvider>
  )
}

/** The page as served: polls the steps until the review is built, then draws it. */
export function App() {
  const [progress, setProgress] = useState<Progress | null>(null)
  const [review, setReview] = useState<Review | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    // Asked through a function, so lint reads it as a value the cleanup changes, not a
    // constant narrowed by the last check.
    const live = { on: true }
    const isLive = (): boolean => live.on
    let timer = 0
    const tick = async (): Promise<void> => {
      try {
        const p = await getProgress()
        if (!isLive()) return
        setProgress(p)
        if (p.failed !== null) return
        if (p.ready) {
          const r = await getReview()
          if (isLive()) setReview(r)
          return
        }
      } catch (err) {
        if (isLive()) setError(err instanceof Error ? err.message : String(err))
        return
      }
      timer = window.setTimeout(() => void tick(), POLL_MS)
    }
    void tick()
    return () => {
      live.on = false
      window.clearTimeout(timer)
    }
  }, [])
  if (review === null) return <Loading progress={progress} error={error} />
  return review.freshness.fresh ? <ReviewPage review={review} /> : <StalePage review={review} />
}
