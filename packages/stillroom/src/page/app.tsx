import { messageOf } from '@tiniestfox/kit/errors'
import { termsOf } from '@tiniestfox/kit/glossary'
import { useEffect, useMemo, useState } from 'react'
import type { ExperimentView } from '../experiment/model.ts'
import { getExperiment } from './api.ts'
import { Bench } from './bench.tsx'
import { Board } from './board.tsx'
import { Glossary } from './glossary.tsx'
import { Header } from './header.tsx'
import { defaultTake, takeAt } from './lookups.ts'
import { MarkContext, type Marking } from './marks.tsx'
import { hrefOf, parseRoute, type Route } from './route.ts'

/*
 * The page: the experiment, read once when the page loads — a reload is how a person sees
 * the latest run — and the screen its address names. Read-only throughout: nothing here
 * sends anything but a GET.
 */

function useRoute(): [Route, (r: Route) => void] {
  const [route, setRoute] = useState(() => parseRoute(window.location.hash))
  useEffect(() => {
    const on = (): void => setRoute(parseRoute(window.location.hash))
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return [route, (r) => void (window.location.hash = hrefOf(r))]
}

function Screens({ x, route, go }: { x: ExperimentView; route: Route; go: (r: Route) => void }) {
  const terms = useMemo(() => termsOf(x.glossary), [x])
  const m: Marking = {
    terms,
    glossary: x.glossary,
    onTerm: (term) => go({ screen: 'glossary', term }),
  }
  const take =
    (route.screen === 'bench' && route.take !== null ? takeAt(x, route.take) : undefined) ??
    defaultTake(x)
  const open = (path: string): void => go({ screen: 'bench', take: path })
  return (
    <MarkContext value={m}>
      <div className="sr">
        <Header x={x} route={route} take={take} go={go} />
        {route.screen === 'glossary' ? (
          <Glossary
            x={x}
            m={m}
            current={route.term}
            onTerm={(term) => go({ screen: 'glossary', term })}
            onTake={(t) => open(t.path)}
          />
        ) : route.screen === 'bench' ? (
          take === undefined ? (
            <p className="sr-message">No takes yet: `stillroom take` makes the first.</p>
          ) : (
            <Bench x={x} take={take} go={open} onBoard={() => go({ screen: 'board' })} />
          )
        ) : (
          <Board x={x} onOpen={(t) => open(t.path)} />
        )}
      </div>
    </MarkContext>
  )
}

export function App() {
  const [x, setX] = useState<ExperimentView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [route, go] = useRoute()
  useEffect(() => {
    const load = async (): Promise<void> => {
      try {
        const v = await getExperiment()
        setX(v)
        document.title = `${v.title} · stillroom`
      } catch (e) {
        setError(messageOf(e))
      }
    }
    void load()
  }, [])
  if (error !== null) return <p className="sr-message">Could not read the experiment: {error}</p>
  if (x === null) return <p className="sr-message">…</p>
  return <Screens x={x} route={route} go={go} />
}
