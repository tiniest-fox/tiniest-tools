import { Icon } from '@tiniestfox/kit/ui/icons'
import { TabStrip } from '@tiniestfox/kit/ui/tabs'
import type { ExperimentView } from '../experiment/model.ts'
import { hasResults, ResultsTab } from './cards.tsx'
import { allTakes } from './lookups.ts'
import { Inline } from './marks.tsx'
import { StageTag } from './parts.tsx'
import { hrefOf, type Route } from './route.ts'
import { lastTake, stagesOf, type StageState, type Tone } from './stages.ts'

/*
 * The board: the experiment's index, as the Board round settled it
 * (`.atelier/2026-10/stillroom-board/2026-10-02-final/`). The title, the aim's first
 * paragraph, where the experiment is, then one row per stage in stage order, each with its
 * kept take's line. No takes are listed: a row opens the stage on the Bench, which lists them.
 * Results is a tab beside the stages, as the overview round placed it, once the experiment
 * has a `results.yaml` or a stage has findings or unknowns: the index stays as it was, one click from the
 * answer.
 */

/** A stage's state as a dot: filled for a kept take, dashed when there is none. */
export function Dot({ tone }: { tone: Tone }) {
  return <span className="sr-dot" data-tone={tone} aria-hidden="true" />
}

/** A boxed band of even cells, each a label over a value: where something stands. */
export function Status({
  cells,
}: {
  cells: readonly { label: string; value: string; strong?: boolean; accent?: boolean }[]
}) {
  return (
    <dl
      className="sr-status"
      style={{ gridTemplateColumns: `repeat(${cells.length}, minmax(max-content, 1fr))` }}
    >
      {cells.map((c) => (
        <div key={c.label}>
          <dt className="sr-over">{c.label}</dt>
          <dd data-strong={c.strong === true} data-accent={c.accent === true}>
            {c.value}
          </dd>
        </div>
      ))}
    </dl>
  )
}

/** Only the aim's first paragraph: the Board states the aim, it does not hold all of it. */
export const firstParagraph = (aim: string): string => (aim.trim().split(/\n\s*\n/)[0] ?? '').trim()

/** One ruled row per stage, opening it on the Bench. */
function StageRows({ stages }: { stages: readonly StageState[] }) {
  return (
    <ol className="sr-rows">
      {stages.map((s) => (
        <li key={s.p.id}>
          <a
            className="sr-row sr-stagerow"
            href={hrefOf({ screen: 'bench', take: null, stage: s.p.id })}
          >
            <span className="sr-mono sr-muted">{s.no}</span>
            <span className="sr-rowtitle">
              <StageTag id={s.p.id} />
              {s.p.title}
            </span>
            <span className="sr-dotcell">
              <Dot tone={s.tone} />
            </span>
            <span className="sr-stateline">
              <span data-quiet={s.kept === null}>
                <Inline text={s.line} />
              </span>
              {s.newer === null ? null : <span className="sr-muted sr-small">{s.newer}</span>}
            </span>
            <span className="sr-rowmeta sr-muted">
              {s.kept === null ? null : <span>{lastTake([s.kept])}</span>}
              <span
                className="sr-takecount"
                data-none={s.p.takes.length === 0}
                title={`${s.p.takes.length} ${s.p.takes.length === 1 ? 'take' : 'takes'}`}
              >
                <Icon name="loop" size={13} />
                {s.p.takes.length}
              </span>
            </span>
          </a>
        </li>
      ))}
    </ol>
  )
}

export function Board({
  x,
  tab,
  go,
}: {
  x: ExperimentView
  tab: 'stages' | 'results'
  go: (r: Route) => void
}) {
  const stages = stagesOf(x)
  const results = hasResults(x)
  const open = results ? tab : 'stages'
  const done = stages.filter((s) => s.kept !== null).length
  const finished = done === stages.length
  const last = lastTake(allTakes(x))
  return (
    <main className="sr-page">
      <section className="sr-opening">
        <div className="sr-titled">
          <h1 className="sr-serif sr-title">{x.title}</h1>
          {x.aim === null ? (
            <span className="sr-muted">No aim.md yet.</span>
          ) : (
            <p className="sr-aimline">
              <Inline text={firstParagraph(x.aim)} />
            </p>
          )}
        </div>
        {stages.length === 0 ? null : (
          <Status
            cells={[
              // A stage is done when it has a kept take: that is the one thing that settles it.
              {
                label: 'State',
                value: finished ? 'Done' : 'In progress',
                strong: true,
                accent: !finished,
              },
              { label: 'Stages', value: `${done} of ${stages.length} done` },
              { label: 'Takes', value: String(allTakes(x).length) },
              { label: 'Last take', value: last ?? '—' },
            ]}
          />
        )}
      </section>
      {results ? (
        <TabStrip
          label="The experiment"
          className="sr-boardtabs"
          controls="board-tab"
          selected={open}
          onSelect={(t) => go({ screen: 'board', tab: t === 'results' ? 'results' : 'stages' })}
          items={[
            { id: 'stages', label: 'Stages', count: stages.length },
            { id: 'results', label: 'Results' },
          ]}
        />
      ) : null}
      {open === 'results' ? (
        <div id="board-tab" role="tabpanel">
          <ResultsTab x={x} />
        </div>
      ) : stages.length === 0 ? (
        <p className="sr-muted">No stages yet: experiment.yaml lists them.</p>
      ) : (
        <StageRows stages={stages} />
      )}
    </main>
  )
}
