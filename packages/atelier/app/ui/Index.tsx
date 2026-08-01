import { useMemo } from 'react'
import type { ManifestProject } from 'virtual:atelier-manifest'
import { Thumb } from './Thumb'
import './index.css'

/**
 * The local calendar day a timestamp falls on, as `YYYY-MM-DD`.
 *
 * Calendar days, not 24-hour spans: work from 16:00 yesterday and work from
 * 10:00 today are a day apart to a person, and about eighteen hours apart to
 * arithmetic. Bucketing on elapsed time is what made a day and a half of
 * explorations all read "today".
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

export function ExplorationsIndex({
  projects,
  theme,
  onOpen,
}: {
  projects: ManifestProject[]
  theme: 'light' | 'dark'
  onOpen: (projectId: string) => void
}) {
  // The one thing the deleted sidebar was good for.
  //
  // `projects` arrives newest-created-first, and a day key only ever decreases
  // along that order, so first-seen order is already newest-day-first. Nothing
  // here re-sorts: the heading order and the card order have one source.
  const byDay = useMemo(() => {
    const map = new Map<string, ManifestProject[]>()
    for (const project of projects) {
      const key = dayKey(new Date(project.created))
      const day = map.get(key) ?? []
      day.push(project)
      map.set(key, day)
    }
    return [...map.entries()]
  }, [projects])

  const now = new Date()
  const today = dayKey(now)
  const yesterday = dayKey(dayBefore(now))

  if (projects.length === 0) {
    return (
      <div className="at-empty">
        <p>No explorations yet.</p>
        <p>
          Create one with <code>atelier new &lt;project&gt; --names "First,Second"</code>. This page
          picks it up automatically.
        </p>
      </div>
    )
  }

  return (
    <div className="at-index">
      {byDay.map(([day, list]) => (
        <section key={day}>
          <div className="at-index__day">
            <b>{dayLabel(day, today, yesterday, now.getFullYear())}</b>
            <span className="at-spacer" />
            <span className="at-index__count">
              {list.length} exploration{list.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="at-index__grid">
            {list.map((project) => {
              // A card stands for the round you would land in — the newest one.
              const latest = project.versions.at(-1)
              if (!latest) return null
              const rounds = project.versions.length

              return (
                <button
                  key={project.id}
                  type="button"
                  className="at-card"
                  onClick={() => onOpen(project.id)}
                >
                  {/* Three is what the strip has room for; the count below says
                    how many there really are. */}
                  <div className="at-card__strip">
                    {latest.variants.slice(0, 3).map((variant) => (
                      <Thumb key={variant.id} variant={variant} theme={theme} />
                    ))}
                  </div>

                  <div className="at-card__title">
                    <b>{project.title}</b>
                    <span className="at-spacer" />
                    <span className="at-chip">{latest.name}</span>
                  </div>

                  {/* No date here any more: the heading above already says which
                    day this is filed under, and a per-card stamp could only
                    repeat it or contradict it. */}
                  <div className="at-card__meta">
                    <span>
                      {latest.variants.length} design{latest.variants.length === 1 ? '' : 's'}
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
