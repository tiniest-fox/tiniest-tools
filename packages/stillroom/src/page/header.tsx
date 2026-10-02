import type { ExperimentView, TakeView } from '../experiment/model.ts'
import { phaseNo, phaseOf } from './lookups.ts'
import type { Route } from './route.ts'

/*
 * One header on every screen, as the Board round settled it: white, atelier's labelled
 * cells, the current screen underlined. No problems count: `stillroom check` is where an
 * agent reads them, and the person asked for the header without it. A stage's page is
 * under Stages, which is its way back to the Board.
 */

const TABS = [
  { screen: 'board', over: 'stages', label: 'Board' },
  { screen: 'bench', over: 'takes', label: 'Bench' },
  { screen: 'glossary', over: 'terms', label: 'Glossary' },
] as const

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
  const current = route.screen === 'stage' ? 'board' : route.screen
  const to = (screen: (typeof TABS)[number]['screen']): Route =>
    screen === 'board'
      ? { screen }
      : screen === 'bench'
        ? { screen, take: take?.path ?? null }
        : { screen, term: null }
  const phase = take === undefined ? undefined : phaseOf(x, take)
  return (
    <header className="sr-head">
      <div className="sr-cell sr-brand">
        <span className="sr-over">stillroom</span>
        <b className="sr-cellname">{x.name}</b>
      </div>
      <nav className="sr-nav" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.screen}
            type="button"
            role="tab"
            className="sr-cell sr-tab"
            aria-selected={current === t.screen}
            onClick={() => go(to(t.screen))}
          >
            <span className="sr-over">{t.over}</span>
            <span className="sr-cellname">
              {t.label}
              {t.screen === 'glossary' ? (
                <span className="sr-cellcount">{x.glossary.length}</span>
              ) : null}
            </span>
          </button>
        ))}
      </nav>
      {route.screen === 'bench' && take !== undefined ? (
        <div className="sr-crumb">
          <span>
            {phaseNo(x, take.phase)} {phase?.title}
          </span>
          <span>›</span>
          <b>{take.label}</b>
        </div>
      ) : null}
    </header>
  )
}
