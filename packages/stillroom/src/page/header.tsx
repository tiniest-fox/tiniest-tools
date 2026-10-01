import type { ExperimentView, TakeView } from '../experiment/model.ts'
import { phaseNo, phaseOf, spanOf } from './lookups.ts'
import type { Route } from './route.ts'

/* One header on every screen: the experiment, the three screens, and where the bench is. */

export function Header({
  x,
  route,
  take,
  go,
}: {
  x: ExperimentView
  route: Route
  take: TakeView | undefined
  go: (r: Route) => void
}) {
  const phase = take === undefined ? undefined : phaseOf(x, take)
  return (
    <header className="sr-head">
      <button
        type="button"
        className="sr-btn"
        onClick={() => go({ screen: 'board' })}
        style={{ display: 'grid', flex: '0 0 auto' }}
      >
        <span className="sr-serif" style={{ fontSize: 17, lineHeight: 1.15 }}>
          {x.title}
        </span>
        <span className="sr-mono sr-muted" style={{ fontSize: 10.5 }}>
          {x.name}
        </span>
      </button>
      <nav className="sr-nav" role="tablist">
        <button
          type="button"
          role="tab"
          className="sr-tab"
          aria-selected={route.screen === 'board'}
          onClick={() => go({ screen: 'board' })}
        >
          Board
        </button>
        <button
          type="button"
          role="tab"
          className="sr-tab"
          aria-selected={route.screen === 'bench'}
          onClick={() => go({ screen: 'bench', take: take?.path ?? null })}
        >
          Bench
        </button>
        <button
          type="button"
          role="tab"
          className="sr-tab"
          aria-selected={route.screen === 'glossary'}
          onClick={() => go({ screen: 'glossary', term: null })}
        >
          Glossary{' '}
          <span className="sr-muted" style={{ fontWeight: 400 }}>
            · {x.glossary.length}
          </span>
        </button>
      </nav>
      {route.screen === 'bench' && take !== undefined ? (
        <div className="sr-crumb">
          <span>
            P{phaseNo(x, take.phase)} {phase?.title}
          </span>
          <span>›</span>
          <b>{take.label}</b>
        </div>
      ) : null}
      <span
        className="sr-muted"
        style={{ marginLeft: 'auto', fontSize: 11.5, whiteSpace: 'nowrap' }}
      >
        {x.problems > 0 ? (
          <span className="sr-warn" title="stillroom check lists them">
            {x.problems} {x.problems === 1 ? 'problem' : 'problems'} in the files ·{' '}
          </span>
        ) : null}
        {spanOf(x)}
      </span>
    </header>
  )
}
