import { useMemo } from 'react'
import type { ManifestProject } from 'virtual:atelier-manifest'
import { Thumb } from './Thumb'

/** "3 days ago" reads better than a timestamp for something you touched yourself. */
function ago(ms: number): string {
  if (!ms) return '—'
  const days = Math.floor((Date.now() - ms) / 86_400_000)
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 7) return `${days} days ago`
  if (days < 14) return 'last week'
  if (days < 60) return `${Math.floor(days / 7)} weeks ago`
  return `${Math.floor(days / 30)} months ago`
}

function monthLabel(month: string): string {
  const [year, m] = month.split('-')
  const date = new Date(Number(year), Number(m) - 1, 1)
  return date.toLocaleString('en', { month: 'long', year: 'numeric' })
}

export function ExplorationsIndex({
  projects,
  activeId,
  theme,
  onOpen,
}: {
  projects: ManifestProject[]
  activeId: string | null
  theme: 'light' | 'dark'
  onOpen: (projectId: string) => void
}) {
  // The one thing the deleted sidebar was good for.
  const byMonth = useMemo(() => {
    const map = new Map<string, ManifestProject[]>()
    for (const project of projects) {
      if (!map.has(project.month)) map.set(project.month, [])
      map.get(project.month)!.push(project)
    }
    return [...map.entries()]
  }, [projects])

  if (projects.length === 0) {
    return (
      <div className="at-empty">
        <p>No explorations yet.</p>
        <p>
          Create one with <code>atelier new &lt;project&gt; --names "First,Second"</code>. This
          page picks it up automatically.
        </p>
      </div>
    )
  }

  return (
    <div className="at-index">
      {byMonth.map(([month, list]) => (
        <section key={month}>
          <div className="at-index__month">
            <b>{monthLabel(month)}</b>
            <span className="at-spacer" />
            <span className="at-index__count">
              {list.length} exploration{list.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="at-index__grid">
            {list.map((project) => {
              // A card stands for the round you would land in — the newest one.
              const latest = project.versions[project.versions.length - 1]
              const rounds = project.versions.length

              return (
              <button
                key={project.id}
                type="button"
                className="at-card"
                data-on={project.id === activeId || undefined}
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

                <div className="at-card__meta">
                  <span>
                    {latest.variants.length} design{latest.variants.length === 1 ? '' : 's'}
                  </span>
                  {rounds > 1 && <span>{rounds} rounds</span>}
                  <span className="at-spacer" />
                  <span>{ago(project.updated)}</span>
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
