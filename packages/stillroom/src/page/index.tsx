import { messageOf } from '@tiniestfox/kit/errors'
import { useEffect, useState } from 'react'
import type { ExperimentView, RecordedStage } from '../experiment/model.ts'
import { getExperiments } from './api.ts'
import { Records, useArchive, WithArchive } from './archive.tsx'
import { indexRows, type IndexRow, type Shown } from './lookups.ts'
import { stripOf } from './stages.ts'

/*
 * The index `open` serves when it is given no name: one ruled row per experiment, most recent
 * activity first, each opening that experiment's page under `<name>/`. A row is its folder
 * name over its title, and a strip with one segment per stage saying how far it has got; the
 * index round dropped the aim, the
 * time and the problem count from it. Read once when the page loads, like an experiment; a
 * reload lists one created since.
 *
 * Archived experiments join the list when the archive answers, as atelier's library has its
 * studies: `archive.tsx` draws what a row and the line over the list say about them.
 */

function Strip({ stages }: { stages: readonly RecordedStage[] }) {
  if (stages.length === 0) return <span className="sr-muted sr-stripnone">No stages yet</span>
  return (
    <span className="sr-strip">
      {stages.map((s) => (
        <span key={s.id} className="sr-stripstage" data-current={s.current}>
          <span className="sr-stripbar" data-tone={s.tone} />
          <span className="sr-mono">{s.id}</span>
        </span>
      ))}
    </span>
  )
}

function Row({ row }: { row: IndexRow }) {
  return (
    <li data-away={row.local ? undefined : ''}>
      <a className="sr-row sr-experimentrow" href={row.href}>
        <span className="sr-experimentname">
          <span className="sr-mono sr-muted">{row.name}</span>
          <span className="sr-rowtitle">{row.title}</span>
        </span>
        <Strip stages={row.stages} />
      </a>
      <Records records={row.records} kept={row.local ? row.kept : null} />
    </li>
  )
}

/** An experiment's strip, in the shape a record's manifest has it. */
const stagesOf = (x: ExperimentView): RecordedStage[] =>
  stripOf(x).map(({ p, tone, current }) => ({ id: p.id, title: p.title, tone, current }))

export function Index() {
  const [all, setAll] = useState<ExperimentView[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [shown, setShown] = useState<Shown>('all')
  const { archive, retry } = useArchive()
  useEffect(() => {
    getExperiments().then(setAll, (e: unknown) => setError(messageOf(e)))
  }, [])
  if (error !== null) return <p className="sr-message">Could not read the experiments: {error}</p>
  if (all === null) return <p className="sr-message">…</p>
  const rows = indexRows(all, archive === null || archive === 'fetching' ? null : archive, stagesOf)
  const listed = rows.filter(
    (r) => shown === 'all' || (shown === 'here' ? r.local : r.records.length > 0),
  )
  const here = rows.filter((r) => r.local).length
  return (
    <div className="sr" data-screen="index">
      <header className="sr-head">
        <div className="sr-cell sr-brand">
          <span className="sr-over">stillroom</span>
          <b className="sr-cellname">Experiments</b>
        </div>
      </header>
      <main className="sr-page">
        <WithArchive
          archive={archive}
          here={here}
          away={rows.length - here}
          shown={shown}
          onShow={setShown}
          onRetry={retry}
        >
          {listed.length === 0 ? (
            <p className="sr-muted">
              {rows.length === 0
                ? 'No experiments yet: each is a folder under .experiments/.'
                : shown === 'archived'
                  ? 'None in the archive that can be read.'
                  : 'None on this machine yet.'}
            </p>
          ) : (
            <ol className="sr-rows">
              {listed.map((row) => (
                <Row key={row.name} row={row} />
              ))}
            </ol>
          )}
        </WithArchive>
      </main>
    </div>
  )
}
