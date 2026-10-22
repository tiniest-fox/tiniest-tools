import { useEffect, useState } from 'react'
import type { Progress, Review } from '../record/model.ts'
import { getProgress, getReview } from './api.ts'
import { GroupPage } from './group.tsx'
import { Loading } from './loading.tsx'
import { numberOf } from './pieces.ts'
import { Rail } from './rail.tsx'
import { StalePage } from './stale.tsx'
import { ReviewProvider } from './state.tsx'

/*
 * The reviewer's page: the steps while `review` builds the review, then the record as the
 * chosen study draws it (`.atelier/2026-10/pr-review-page/2026-10-22-final/group-rail-v2.tsx`),
 * a rail of groups beside one group at a time; or, for a record that no longer matches the
 * head, the report in its place.
 */

/** How often the steps are asked for while the review is built. */
const POLL_MS = 250

/** The group a page address names, `#<group id>`; the first without one. */
function indexFromHash(review: Review): number {
  const id = decodeURIComponent(window.location.hash.slice(1))
  return Math.max(
    0,
    review.groups.findIndex((g) => g.id === id),
  )
}

/** The record, one group at a time, with the rail beside it. */
export function ReviewPage({ review }: { review: Review }) {
  const [index, setIndex] = useState(() => indexFromHash(review))
  const all = review.groups
  const group = all.at(index) ?? all.at(0)
  // A new group starts at its heading, wherever the last one was left.
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [index])
  useEffect(() => {
    document.title = `#${review.pr.number} ${review.title} · margin`
  }, [review])
  if (group === undefined) return null
  const go = (i: number): void => {
    const to = Math.max(0, Math.min(all.length - 1, i))
    const id = all.at(to)?.id
    if (id !== undefined) window.history.replaceState(null, '', `#${id}`)
    setIndex(to)
  }
  const name = (i: number): string => {
    const g = i < 0 ? undefined : all.at(i)
    if (g === undefined) return ''
    return g.other ? 'Other' : `${i + 1} · ${g.title}`
  }
  const numbered = (id: string): string =>
    id === 'other' ? 'Other' : String(numberOf(review, id) ?? id)
  return (
    <ReviewProvider review={review}>
      <div className="mg">
        <Rail index={index} go={go} />
        <main className="mg-main" data-frame="wide">
          <GroupPage key={group.id} group={group} numberOf={numbered} />
          <footer className="mg-steps-foot">
            <button
              type="button"
              className="mg-btn"
              style={{ visibility: index > 0 ? 'visible' : 'hidden' }}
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
