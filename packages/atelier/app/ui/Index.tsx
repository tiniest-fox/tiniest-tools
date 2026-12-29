import { useMemo, type ReactNode } from 'react'
import type { ManifestStudy } from 'virtual:atelier-manifest'
import type { Archive, Entry } from '../lib/archive'
import { roundBuild, useBuilt } from '../lib/built'
import { useInspiration } from '../lib/inspiration'
import { KeptMark, StoredCounts, StoredStrip } from './Archive'
import { CardFoot } from './Built'
import { SetCounts, SetStrip } from './inspiration/Inspiration'
import { Thumb } from './Thumb'
import { useToast } from './Toast'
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

/** A day key as its heading, against today. */
export function dayNamed(key: string): string {
  const now = new Date()
  return dayLabel(key, dayKey(now), dayKey(dayBefore(now)), now.getFullYear())
}

/** Studies under the day each was made, newest day first — the desk and the phone list both. */
export function groupByDay(entries: Entry[]): Array<[string, Entry[]]> {
  const map = new Map<string, Entry[]>()
  for (const study of entries) {
    const key = dayKey(new Date(study.created))
    const day = map.get(key) ?? []
    day.push(study)
    map.set(key, day)
  }
  return [...map.entries()]
}

/**
 * The collection: every study there is, bucketed by the day it was made.
 *
 * **Studies only.** The proof used to arrive in this list and be lifted back out
 * here, because it is shaped as a study — one round, `created: 0` — and would
 * otherwise have filed itself under a heading claiming history. It is now its own
 * screen off the spine, so nothing about a proof is known in this file; the caller
 * does the filtering, which is the version of this that has no way to go wrong.
 *
 * A study kept only in the archive is in the same list under the same days, because
 * you look for one by when and what rather than by where it is stored.
 */
export function StudiesIndex({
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
  // The one thing the deleted sidebar was good for.
  //
  // `entries` arrives newest-created-first, and a day key only ever decreases
  // along that order, so first-seen order is already newest-day-first. Nothing
  // here re-sorts: the heading order and the card order have one source.
  const byDay = useMemo(() => groupByDay(entries), [entries])
  const built = useBuilt()

  const now = new Date()
  const today = dayKey(now)
  const yesterday = dayKey(dayBefore(now))

  if (entries.length === 0) {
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
            {list.map((entry) =>
              entry.local === null ? (
                <AwayCard key={entry.id} entry={entry} archive={archive} onRecord={onRecord} />
              ) : (
                <LocalCard
                  key={entry.id}
                  study={entry.local}
                  built={built}
                  mark={<KeptMark entry={entry} archive={archive} />}
                  onOpen={onOpen}
                />
              ),
            )}

            {list.length % 2 === 1 && <div className="at-card at-card--ghost" />}
          </div>
        </section>
      ))}
    </div>
  )
}

/** A study on this machine. */
function LocalCard({
  study,
  built,
  mark,
  onOpen,
}: {
  study: ManifestStudy
  built: ReturnType<typeof useBuilt>
  /** What the archive has of it, for the foot of the card. */
  mark: ReactNode
  onOpen: (studyId: string) => void
}) {
  // A card stands for the round you would land in — the newest one.
  const latest = study.rounds.at(-1)
  if (!latest) return <SetCard study={study} mark={mark} onOpen={onOpen} />
  const rounds = study.rounds.length

  return (
    <button type="button" className="at-card" onClick={() => onOpen(study.id)}>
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
          <Thumb key={design.id} design={design} frame={null} gate="unload" />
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
        {mark}
      </div>
      {built !== null && <CardFoot build={roundBuild(built, latest.id)} />}
    </button>
  )
}

/** A study on this machine with no round yet: it stands for its references, and opens on them. */
function SetCard({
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
    <button type="button" className="at-card" onClick={() => onOpen(study.id)}>
      <div className="at-card__strip">
        <SetStrip references={references} most={3} />
      </div>
      <div className="at-card__title">
        <b>{study.title}</b>
        <span className="at-spacer" />
        <span className="at-chip">inspiration</span>
      </div>
      <div className="at-card__meta">
        <SetCounts references={references} />
        {mark}
      </div>
    </button>
  )
}

/** A study kept only in the archive, standing for its newest record. */
function AwayCard({
  entry,
  archive,
  onRecord,
}: {
  entry: Entry
  archive: Archive
  onRecord: (ref: string) => void
}) {
  const [newest] = entry.records
  if (newest === undefined) return null
  return (
    <button type="button" className="at-card" data-away="" onClick={() => onRecord(newest.ref)}>
      <div className="at-card__strip">
        <StoredStrip record={newest} most={3} />
      </div>
      <div className="at-card__title">
        <b>{entry.title}</b>
      </div>
      <div className="at-card__meta">
        <StoredCounts record={newest} />
        <KeptMark entry={entry} archive={archive} />
      </div>
    </button>
  )
}
