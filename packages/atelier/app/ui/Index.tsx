import { useMemo } from 'react'
import type { ManifestStudy } from 'virtual:atelier-manifest'
import { Thumb } from './Thumb'
import './index.css'

/**
 * The local calendar day a timestamp falls on, as `YYYY-MM-DD`.
 *
 * Calendar days, not 24-hour spans: work from 16:00 yesterday and work from
 * 10:00 today are a day apart to a person, and about eighteen hours apart to
 * arithmetic. Bucketing on elapsed time is what made a day and a half of
 * studies all read "today".
 */
const UNDATED = ''

function dayKey(date: Date): string {
  // A round that never recorded a creation time reads as 0 here — as does a
  // manifest from a dev server started before `created` existed, which arrives
  // as undefined. Both get their own bucket rather than rendering as 1970 or
  // "Invalid Date", which look like bugs in the page instead of missing data.
  const ms = date.getTime()
  if (!Number.isFinite(ms) || ms <= 0) return UNDATED

  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

/** The day before a given day, via the Date object, so DST cannot shift it. */
function dayBefore(date: Date): Date {
  const previous = new Date(date)
  previous.setDate(previous.getDate() - 1)
  return previous
}

function dayLabel(key: string, today: string, yesterday: string, thisYear: number): string {
  if (key === UNDATED) return 'Undated'
  if (key === today) return 'Today'
  if (key === yesterday) return 'Yesterday'
  const [year, month, day] = key.split('-').map(Number)
  // Anything that is not a `YYYY-MM-DD` key has no day to name, so it labels itself.
  if (year === undefined || month === undefined || day === undefined) return key
  return new Date(year, month - 1, day).toLocaleDateString('en', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    // A year on every heading is noise until the year stops being obvious.
    ...(year === thisYear ? {} : { year: 'numeric' }),
  })
}

export function StudiesIndex({
  studies,
  onOpen,
  onOpenDesign,
}: {
  studies: ManifestStudy[]
  onOpen: (studyId: string) => void
  /** A proof goes straight to focus — see the section below for why. */
  onOpenDesign: (roundId: string, designId: string) => void
}) {
  /*
   * The proof is not a day, so it is lifted out before anything is bucketed.
   * Its `created` is 0, which `dayKey` reads as `UNDATED` — a bucket that means
   * "a round from before dates were recorded", which is a different thing and
   * would file scratch under a heading claiming history.
   */
  const proof = studies.find((study) => study.proof) ?? null
  const real = useMemo(() => studies.filter((study) => !study.proof), [studies])
  const proofDesigns = proof?.rounds.at(-1)?.designs ?? []
  // The one thing the deleted sidebar was good for.
  //
  // `studies` arrives newest-created-first, and a day key only ever decreases
  // along that order, so first-seen order is already newest-day-first. Nothing
  // here re-sorts: the heading order and the card order have one source.
  const byDay = useMemo(() => {
    const map = new Map<string, ManifestStudy[]>()
    for (const study of real) {
      const key = dayKey(new Date(study.created))
      const day = map.get(key) ?? []
      day.push(study)
      map.set(key, day)
    }
    return [...map.entries()]
  }, [real])

  const now = new Date()
  const today = dayKey(now)
  const yesterday = dayKey(dayBefore(now))

  // Both, or a repo holding only proofs renders "No studies yet" over a section
  // that plainly has things in it.
  if (real.length === 0 && proofDesigns.length === 0) {
    return (
      <div className="at-empty">
        <p>No studies yet.</p>
        <p>
          Create one with <code>atelier new &lt;study&gt; --names "First,Second"</code>. This page
          picks it up automatically.
        </p>
      </div>
    )
  }

  return (
    <div className="at-index">
      {/*
        First, and not in date order with the rest, because it is not part of
        the record — it is what is being looked at right now, in front of it. A
        proof is one file rendering a component that already exists, and it is
        deleted once its question is answered.

        One card per file rather than one for the directory, and each opens
        *focus* rather than a grid: the grid is the surface for choosing between
        designs, and a proof is not in competition with anything.
      */}
      {proof && proofDesigns.length > 0 && (
        <section>
          <div className="at-index__day">
            <b>Proof</b>
            <span className="at-spacer" />
            <span className="at-index__count">
              {proofDesigns.length} file{proofDesigns.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="at-index__grid">
            {proofDesigns.map((design) => (
              <button
                key={design.id}
                type="button"
                className="at-card"
                onClick={() => onOpenDesign(proof.rounds.at(-1)?.id ?? '', design.id)}
              >
                {/* The same three-column strip a study card uses, holding one
                  thumb rather than three. Widening it to fill the card was
                  tried and is wrong twice over: it makes the scratch directory
                  the largest thing on a page that is otherwise the record, and
                  a widget's shot is wide and short, so `cover` in a taller box
                  crops the design out of its own thumbnail. */}
                <div className="at-card__strip">
                  <Thumb design={design} frame={null} />
                </div>

                <div className="at-card__title">
                  <b>{design.name}</b>
                </div>

                {/* The ref rather than a count: there is one of it, and the
                  thing you are most likely to want next is to type
                  `atelier read proof/<name>` at a terminal. */}
                <div className="at-card__meta">
                  <span>proof/{design.name}</span>
                </div>
              </button>
            ))}

            {proofDesigns.length % 2 === 1 && <div className="at-card at-card--ghost" />}
          </div>
        </section>
      )}

      {byDay.map(([day, list]) => (
        <section key={day}>
          <div className="at-index__day">
            <b>{dayLabel(day, today, yesterday, now.getFullYear())}</b>
            <span className="at-spacer" />
            <span className="at-index__count">
              {list.length} stud{list.length === 1 ? 'y' : 'ies'}
            </span>
          </div>

          <div className="at-index__grid">
            {list.map((study) => {
              // A card stands for the round you would land in — the newest one.
              const latest = study.rounds.at(-1)
              if (!latest) return null
              const rounds = study.rounds.length

              return (
                <button
                  key={study.id}
                  type="button"
                  className="at-card"
                  onClick={() => onOpen(study.id)}
                >
                  {/* Three is what the strip has room for; the count below says
                    how many there really are. */}
                  {/* Always `frame={null}`, which means "draw it as a page".
                    The index spans every study and never imports a design,
                    so it has no `meta` to read a frame off — the manifest is
                    built in Node from the filesystem, which is the whole reason
                    `atelier brief` boots a browser to get at `meta` at all.
                    A widget therefore still thumbnails here as a speck in a
                    scaled page. Bounded: the common path is the saved PNG, and
                    nothing regresses. */}
                  <div className="at-card__strip">
                    {latest.designs.slice(0, 3).map((design) => (
                      <Thumb key={design.id} design={design} frame={null} />
                    ))}
                  </div>

                  <div className="at-card__title">
                    <b>{study.title}</b>
                    <span className="at-spacer" />
                    <span className="at-chip">{latest.name}</span>
                  </div>

                  {/* No date here any more: the heading above already says which
                    day this is filed under, and a per-card stamp could only
                    repeat it or contradict it. */}
                  <div className="at-card__meta">
                    <span>
                      {latest.designs.length} design{latest.designs.length === 1 ? '' : 's'}
                    </span>
                    {rounds > 1 && <span>{rounds} rounds</span>}
                  </div>
                </button>
              )
            })}

            {list.length % 2 === 1 && <div className="at-card at-card--ghost" />}
          </div>
        </section>
      ))}
    </div>
  )
}
