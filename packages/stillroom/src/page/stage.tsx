import { Icon } from '@tiniestfox/kit/ui/icons'
import { statusOf, type TakeView } from '../experiment/model.ts'
import { shortDate } from './lookups.ts'
import { Marked } from './marks.tsx'
import { hrefOf } from './route.ts'
import { Status } from './board.tsx'
import { lastTake, ledgerOf, measureText, takesTally, type Stage } from './stages.ts'

/*
 * A stage's page: its ledger of takes, as the stage round settled it
 * (`.atelier/2026-10/stillroom-stage/2026-10-02-final/`). The kept take is pinned
 * first, then the rest newest first, so takes compare down a column; every row opens the
 * Bench. The way back is the crumb, the previous and next stage beside it, and the
 * neighbours by name at the foot, where reading a stage to its end leaves you.
 */

const stageHref = (s: Stage): string => hrefOf({ screen: 'stage', phase: s.p.id })

/** The stage either side of this one; `undefined` past either end. */
interface Around {
  readonly s: Stage
  readonly prev: Stage | undefined
  readonly next: Stage | undefined
}

function Crumb({ s, prev, next }: Around) {
  const title = s.p.title.length > 48 ? `${s.p.title.slice(0, 47)}…` : s.p.title
  return (
    <nav className="sr-stagecrumb" aria-label="Stages">
      <a className="sr-plainlink" href={hrefOf({ screen: 'board' })}>
        Stages
      </a>
      <span aria-hidden="true">/</span>
      <span className="sr-here">
        {s.no} {title}
      </span>
      <span className="sr-pagerlinks">
        {prev === undefined ? (
          <span className="sr-off">
            <Icon name="prev" size={12} /> First
          </span>
        ) : (
          <a className="sr-plainlink" href={stageHref(prev)} title={prev.p.title}>
            <Icon name="prev" size={12} /> Stage {prev.no}
          </a>
        )}
        {next === undefined ? (
          <span className="sr-off">
            Last <Icon name="next" size={12} />
          </span>
        ) : (
          <a className="sr-plainlink" href={stageHref(next)} title={next.p.title}>
            Stage {next.no} <Icon name="next" size={12} />
          </a>
        )}
      </span>
    </nav>
  )
}

function Neighbours({ prev, next }: Omit<Around, 's'>) {
  const card = (s: Stage | undefined, dir: 'prev' | 'next') =>
    s === undefined ? (
      <span />
    ) : (
      <a className="sr-row sr-neighbour" data-dir={dir} href={stageHref(s)}>
        <span className="sr-over">{dir === 'prev' ? `← Stage ${s.no}` : `Stage ${s.no} →`}</span>
        <span className="sr-rowtitle">{s.p.title}</span>
      </a>
    )
  return (
    <nav className="sr-neighbours" aria-label="Neighbouring stages">
      {card(prev, 'prev')}
      {card(next, 'next')}
    </nav>
  )
}

/** A take's run state as a small word, only when it needs a look. */
export function RunWord({ t }: { t: TakeView }) {
  const s = statusOf(t)
  if (s === 'ok') return null
  return (
    <span className="sr-runword" data-k={s}>
      {s === 'no finish recorded' ? 'unfinished' : s}
    </span>
  )
}

/** The kind of the take's latest run, which its measure and verdict describe; the cut on hover. */
export function KindChip({ t }: { t: TakeView }) {
  if (t.kind === null) return null
  return (
    <span className="sr-kind" data-k={t.kind} title={t.cut ?? undefined}>
      {t.kind}
    </span>
  )
}

function Row({
  t,
  kept,
  measure,
  columns,
  above,
}: {
  t: TakeView
  kept: boolean
  measure: boolean
  columns: string
  /** Pinned above other takes, so ruled off from them. */
  above: boolean
}) {
  return (
    <li>
      <a
        className="sr-row sr-takerow"
        data-kept={kept}
        data-above={above}
        style={{ gridTemplateColumns: columns }}
        href={hrefOf({ screen: 'bench', take: t.path, phase: null })}
        title="Open in Bench"
      >
        <span className="sr-dotcell">
          <span className="sr-takedot" data-kept={kept} aria-hidden="true" />
        </span>
        {/* A take's name is its id now that it has no label; its intent is the next column. */}
        <span className="sr-takename">
          <span className="sr-rowtitle sr-mono">{t.id}</span>
          <span className="sr-marks">
            {kept ? <span className="sr-kept">kept</span> : null}
            <KindChip t={t} />
            <RunWord t={t} />
          </span>
        </span>
        <span className="sr-result">
          {t.intent === null ? (
            <span className="sr-muted">—</span>
          ) : (
            <span>
              <Marked>{t.intent}</Marked>
            </span>
          )}
        </span>
        <span className="sr-result">
          {t.verdict === null ? (
            <span className="sr-muted">
              {statusOf(t) === 'not run' ? 'Not run yet.' : 'No verdict yet.'}
            </span>
          ) : (
            <span>
              <Marked>{t.verdict}</Marked>
            </span>
          )}
          {kept ? (
            <span className="sr-benchlink">
              Open in Bench <Icon name="next" size={12} />
            </span>
          ) : null}
        </span>
        {measure ? (
          <span className="sr-measure">
            <span data-kept={kept}>{t.measure === null ? '—' : measureText(t.measure)}</span>
            {t.measure === null ? null : <span className="sr-muted">{t.measure.label}</span>}
          </span>
        ) : null}
        <span className="sr-muted sr-takedate">{shortDate(t.created)}</span>
      </a>
    </li>
  )
}

export function StagePage({ stages, at }: { stages: readonly Stage[]; at: number }) {
  const s = stages.at(at)
  if (s === undefined) return null
  // `at(-1)` is the last stage, so the first has no previous by hand.
  const around: Around = {
    s,
    prev: at > 0 ? stages.at(at - 1) : undefined,
    next: stages.at(at + 1),
  }
  const p = s.p
  const rows = ledgerOf(s)
  // A column only for what some take filed: without it, a column of dashes says nothing.
  const measure = p.takes.some((t) => t.measure !== null)
  const columns = `14px minmax(0, 12rem) minmax(0, 1fr) minmax(0, 1fr) ${measure ? '72px ' : ''}84px`
  const state = p.takes.length === 0 ? 'Nothing run' : s.kept === null ? 'None kept' : 'Done'
  return (
    <main className="sr-page">
      <Crumb {...around} />
      <section className="sr-opening">
        <div className="sr-titled">
          <span className="sr-over">
            Stage {s.no} of {stages.length}
          </span>
          <h1 className="sr-serif sr-title" style={{ maxWidth: '40ch' }}>
            {p.title}
          </h1>
          {p.purpose === null ? null : (
            <p className="sr-aimline">
              <Marked>{p.purpose}</Marked>
            </p>
          )}
        </div>
        <Status
          cells={[
            {
              label: 'State',
              value: state,
              strong: true,
              accent: state !== 'Done',
            },
            { label: 'Takes', value: takesTally(p.takes) },
            { label: 'Kept', value: s.kept?.id ?? '—' },
            { label: 'Last take', value: lastTake(p.takes) ?? '—' },
          ]}
        />
      </section>
      <section>
        <div className="sr-sectionhead">
          <span className="sr-over">Takes</span>
          <span className="sr-muted">
            {s.kept === null ? 'newest first' : 'kept take first, then newest first'}
          </span>
        </div>
        {rows.length === 0 || s.kept === null ? (
          <div className="sr-empty">
            {rows.length === 0
              ? 'Nothing run yet. A take filed under this stage appears here.'
              : `No kept take${p.noneKeptBecause === null ? ' yet.' : `: ${p.noneKeptBecause}`}`}
          </div>
        ) : null}
        {rows.length === 0 ? null : (
          <ol className="sr-ledger">
            <li
              aria-hidden="true"
              className="sr-ledgerhead"
              style={{ gridTemplateColumns: columns }}
            >
              <span />
              <span>take</span>
              <span>intent</span>
              <span>verdict</span>
              {measure ? <span className="sr-right">measure</span> : null}
              <span className="sr-right">date</span>
            </li>
            {rows.map((t) => (
              <Row
                key={t.id}
                t={t}
                kept={t === s.kept}
                measure={measure}
                columns={columns}
                above={t === s.kept && rows.length > 1}
              />
            ))}
          </ol>
        )}
      </section>
      <Neighbours {...around} />
    </main>
  )
}
