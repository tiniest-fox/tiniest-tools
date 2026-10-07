import { messageOf } from '@tiniestfox/kit/errors'
import { useEffect, useState } from 'react'
import type { ExperimentView } from '../experiment/model.ts'
import { getExperiments } from './api.ts'
import { Dot, firstParagraph } from './board.tsx'
import { allTakes } from './lookups.ts'
import { Inline } from './marks.tsx'
import { lastTake, stagesOf } from './stages.ts'

/*
 * The index `open` serves when it is given no name: one ruled row per experiment, drawn as the
 * Board draws a stage, each opening that experiment's page under `<name>/`. Read once when the
 * page loads, like an experiment; a reload lists one created since.
 */

/** The aim's first paragraph, as the Board states it, or the request when there is no aim. */
const lineOf = (x: ExperimentView): string | null => {
  const text = firstParagraph(x.aim ?? x.asked ?? '')
  return text === '' ? null : text
}

function Row({ x }: { x: ExperimentView }) {
  const stages = stagesOf(x)
  const done = stages.filter((s) => s.kept !== null).length
  const line = lineOf(x)
  return (
    <li>
      <a className="sr-row sr-experimentrow" href={`${encodeURIComponent(x.name)}/`}>
        <span className="sr-mono sr-muted">{x.name}</span>
        <span className="sr-rowtitle">{x.title}</span>
        <span className="sr-dotcell">
          <Dot tone={stages.length > 0 && done === stages.length ? 'kept' : 'unrun'} />
        </span>
        <span className="sr-stateline">
          <span data-quiet={line === null}>
            {line === null ? 'No aim.md yet.' : <Inline text={line} />}
          </span>
        </span>
        <span className="sr-rowmeta sr-muted">
          <span>{lastTake(allTakes(x)) ?? '—'}</span>
          <span>
            {done} of {stages.length} {stages.length === 1 ? 'stage' : 'stages'} done
          </span>
        </span>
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
            {all.map((x) => (
              <Row key={x.name} x={x} />
            ))}
          </ol>
        )}
      </main>
    </div>
  )
}
