import type { ManifestStudy } from 'virtual:atelier-manifest'
import { SETTLED } from '../../lib/refs'
import { dayNamed, groupByDay } from '../Index'
import { Thumb } from '../Thumb'

/**
 * The library at phone width: compact rows under each day rather than the desk's
 * cards, because a card two to a row at 390px is a thumbnail too small to read
 * with a title squeezed under it. The name gets the width and two lines; the
 * thumbnails shrink to a glance at what the round holds.
 */
export function PhoneLibrary({
  studies,
  onOpen,
}: {
  studies: ManifestStudy[]
  onOpen: (studyId: string) => void
}) {
  if (studies.length === 0) {
    return (
      <p className="at-phone__empty">
        No studies yet. Create one with <code>atelier new</code>; this page picks it up.
      </p>
    )
  }
  return (
    <div className="at-phone__library">
      {groupByDay(studies).map(([day, list]) => (
        <section key={day}>
          <div className="at-phone__day">
            <span>{dayNamed(day)}</span>
            <span>{list.length}</span>
          </div>
          {list.map((study) => {
            const latest = study.rounds.at(-1)
            if (!latest) return null
            const designs = latest.designs.length
            return (
              <button
                type="button"
                key={study.id}
                className="at-phone__study"
                onClick={() => onOpen(study.id)}
              >
                <span className="at-phone__studyText">
                  <span className="at-phone__studyName">{study.title}</span>
                  <span className="at-phone__studyMeta">
                    {designs} design{designs === 1 ? '' : 's'}
                    {study.rounds.length > 1 && ` · ${study.rounds.length} rounds`}
                    {latest.name === SETTLED && <span className="at-phone__final">final</span>}
                  </span>
                </span>
                <span className="at-phone__thumbs">
                  {latest.designs.slice(0, 2).map((design) => (
                    <Thumb key={design.id} design={design} frame={null} gate="unload" />
                  ))}
                </span>
              </button>
            )
          })}
        </section>
      ))}
    </div>
  )
}
