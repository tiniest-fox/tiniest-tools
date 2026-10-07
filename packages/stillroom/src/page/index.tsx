import { messageOf } from '@tiniestfox/kit/errors'
import { useEffect, useState } from 'react'
import type { ExperimentView } from '../experiment/model.ts'
import { getExperiments } from './api.ts'
import { recentFirst } from './lookups.ts'
import { stripOf } from './stages.ts'

/*
 * The index `open` serves when it is given no name: one ruled row per experiment, most recent
 * activity first, each opening that experiment's page under `<name>/`. A row is its folder
 * name over its title, and a strip with one segment per stage saying how far it has got; the
 * index round (`.atelier/2026-10/stillroom-index/2026-10-07-final/`) dropped the aim, the
 * time and the problem count from it. Read once when the page loads, like an experiment; a
 * reload lists one created since.
 */

function Strip({ x }: { x: ExperimentView }) {
  const strip = stripOf(x)
  if (strip.length === 0) return <span className="sr-muted sr-stripnone">No stages yet</span>
  return (
    <span className="sr-strip">
      {strip.map((s) => (
        <span key={s.p.id} className="sr-stripstage" data-current={s.current}>
          <span className="sr-stripbar" data-tone={s.tone} />
          <span className="sr-mono">{s.p.id}</span>
        </span>
      ))}
    </span>
  )
}

function Row({ x }: { x: ExperimentView }) {
  return (
    <li>
      <a className="sr-row sr-experimentrow" href={`${encodeURIComponent(x.name)}/`}>
        <span className="sr-experimentname">
          <span className="sr-mono sr-muted">{x.name}</span>
          <span className="sr-rowtitle">{x.title}</span>
        </span>
        <Strip x={x} />
      </a>
    </li>
  )
}

export function Index() {
  const [all, setAll] = useState<ExperimentView[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    getExperiments().then(setAll, (e: unknown) => setError(messageOf(e)))
  }, [])
  if (error !== null) return <p className="sr-message">Could not read the experiments: {error}</p>
  if (all === null) return <p className="sr-message">…</p>
  return (
    <div className="sr" data-screen="index">
      <header className="sr-head">
        <div className="sr-cell sr-brand">
          <span className="sr-over">stillroom</span>
          <b className="sr-cellname">Experiments</b>
        </div>
      </header>
      <main className="sr-page">
        {all.length === 0 ? (
          <p className="sr-muted">No experiments yet: each is a folder under .experiments/.</p>
        ) : (
          <ol className="sr-rows">
            {recentFirst(all).map((x) => (
              <Row key={x.name} x={x} />
            ))}
          </ol>
        )}
      </main>
    </div>
  )
}
