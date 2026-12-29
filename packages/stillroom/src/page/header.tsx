import type { ExperimentView } from '../experiment/model.ts'
import type { Route } from './route.ts'

/*
 * One header on every screen, as the Board round settled it: atelier's labelled cells, the
 * current screen marked along its top edge, drawn as a row of tabs as the tab-nesting round
 * settled it. No problems count: `stillroom check`
 * is where an agent reads them, and the person asked for the header without it. A stage's
 * page is under Stages, which is its way back to the Board. No crumb on the Bench: its open
 * stage tab and selected row already say where the person is.
 */

const TABS = [
  { screen: 'board', over: 'stages', label: 'Board' },
  { screen: 'bench', over: 'takes', label: 'Bench' },
  { screen: 'glossary', over: 'terms', label: 'Glossary' },
] as const

export function Header({
  x,
  route,
  bench,
  go,
  indexed,
  past,
}: {
  x: ExperimentView
  route: Route
  /** Where the Bench cell goes: the Bench as it is open, or as it would open. */
  bench: Route
  go: (r: Route) => void
  /** Served under the index of every experiment: the brand cell goes back to it. */
  indexed: boolean
  /** A record from the archive, whose address is deeper under the index. */
  past: boolean
}) {
  const current = route.screen
  const to = (screen: (typeof TABS)[number]['screen']): Route =>
    screen === 'board' ? { screen } : screen === 'bench' ? bench : { screen, term: null }
  return (
    <header className="sr-head">
      {indexed ? (
        <a className="sr-cell sr-brand" href={past ? '../../../' : '../'} title="Every experiment">
          <span className="sr-over">stillroom</span>
          <b className="sr-cellname">{x.name}</b>
        </a>
      ) : (
        <div className="sr-cell sr-brand">
          <span className="sr-over">stillroom</span>
          <b className="sr-cellname">{x.name}</b>
        </div>
      )}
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
    </header>
  )
}
