import type { ReactNode } from 'react'
import type { ManifestStudy } from 'virtual:atelier-manifest'
import type { Archive, Entry } from '../../lib/archive'
import { useInspiration } from '../../lib/inspiration'
import { SETTLED } from '../../lib/refs'
import { KeptMark, StoredCounts, StoredStrip } from '../Archive'
import { dayNamed, groupByDay } from '../Index'
import { SetCounts, SetStrip } from '../inspiration/Inspiration'
import { Thumb } from '../Thumb'
import { useToast } from '../Toast'

/**
 * The library at phone width: compact rows under each day rather than the desk's
 * cards, because a card two to a row at 390px is a thumbnail too small to read
 * with a title squeezed under it. The name gets the width and two lines; the
 * thumbnails shrink to a glance at what the round holds.
 */
export function PhoneLibrary({
  entries,
  archive,
  onOpen,
  onRecord,
}: {
  entries: Entry[]
  archive: Archive
  onOpen: (studyId: string) => void
  /** Opens an archived record, for a study that is not on this machine. */
  onRecord: (ref: string) => void
}) {
  if (entries.length === 0) {
    return (
      <p className="at-phone__empty">
        No studies yet. Create one with <code>atelier new</code>; this page picks it up.
      </p>
    )
  }
  return (
    <div className="at-phone__library">
      {groupByDay(entries).map(([day, list]) => (
        <section key={day}>
          <div className="at-phone__day">
            <span>{dayNamed(day)}</span>
            <span>{list.length}</span>
          </div>
          {list.map((entry) => (
            <Row
              key={entry.id}
              entry={entry}
              archive={archive}
              onOpen={onOpen}
              onRecord={onRecord}
            />
          ))}
        </section>
      ))}
    </div>
  )
}

/** One study's row, on this machine or only in the archive. */
function Row({
  entry,
  archive,
  onOpen,
  onRecord,
}: {
  entry: Entry
  archive: Archive
  onOpen: (studyId: string) => void
  onRecord: (ref: string) => void
}) {
  const mark = <KeptMark entry={entry} archive={archive} />
  const [newest] = entry.records
  if (entry.local === null) {
    if (newest === undefined) return null
    return (
      <button
        type="button"
        className="at-phone__study"
        data-away=""
        onClick={() => onRecord(newest.ref)}
      >
        <span className="at-phone__studyText">
          <span className="at-phone__studyName">{entry.title}</span>
          <span className="at-phone__studyMeta">
            <StoredCounts record={newest} />
            {mark}
          </span>
        </span>
        <span className="at-phone__thumbs">
          <StoredStrip record={newest} most={2} />
        </span>
      </button>
    )
  }
  const { id, title, rounds } = entry.local
  const latest = rounds.at(-1)
  if (!latest) return <SetRow study={entry.local} mark={mark} onOpen={onOpen} />
  const designs = latest.designs.length
  return (
    <button type="button" className="at-phone__study" onClick={() => onOpen(id)}>
      <span className="at-phone__studyText">
        <span className="at-phone__studyName">{title}</span>
        <span className="at-phone__studyMeta">
          <span>
            {designs} design{designs === 1 ? '' : 's'}
            {rounds.length > 1 && ` · ${rounds.length} rounds`}
            {latest.name === SETTLED && <span className="at-phone__final">final</span>}
          </span>
          {mark}
        </span>
      </span>
      <span className="at-phone__thumbs">
        {latest.designs.slice(0, 2).map((design) => (
          <Thumb key={design.id} design={design} frame={null} gate="unload" />
        ))}
      </span>
    </button>
  )
}

/** The row of a study with no round yet, which stands for its references and opens on them. */
function SetRow({
  study,
  mark,
  onOpen,
}: {
  study: ManifestStudy
  mark: ReactNode
  onOpen: (studyId: string) => void
}) {
  const { references } = useInspiration(study.id, useToast())
  return (
    <button type="button" className="at-phone__study" onClick={() => onOpen(study.id)}>
      <span className="at-phone__studyText">
        <span className="at-phone__studyName">{study.title}</span>
        <span className="at-phone__studyMeta">
          <SetCounts references={references} />
          {mark}
        </span>
      </span>
      <span className="at-phone__thumbs">
        <SetStrip references={references} most={2} />
      </span>
    </button>
  )
}
