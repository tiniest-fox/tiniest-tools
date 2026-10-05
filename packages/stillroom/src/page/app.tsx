import { messageOf } from '@tiniestfox/kit/errors'
import { termsOf } from '@tiniestfox/kit/glossary'
import { useEffect, useMemo, useState } from 'react'
import type { ExperimentPage, ExperimentView } from '../experiment/model.ts'
import { getExperiment } from './api.ts'
import { Bench } from './bench.tsx'
import { Board } from './board.tsx'
import { Glossary } from './glossary.tsx'
import { Header } from './header.tsx'
import { Fences, MarkContext, type Marking } from './marks.tsx'
import { hrefOf, parseRoute, type Route } from './route.ts'
import { benchOf } from './stages.ts'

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
  const at = route.screen === 'bench' ? benchOf(x, route.take, route.phase) : benchOf(x, null, null)
  const bench: Route =
    at === null
      ? { screen: 'bench', take: null, phase: null }
      : at.take === null
        ? { screen: 'bench', take: null, phase: at.phase.id }
        : { screen: 'bench', take: at.take.path, phase: null }
  const open = (path: string): void => go({ screen: 'bench', take: path, phase: null })
  return (
    <MarkContext value={m}>
      <div className="sr" data-screen={route.screen}>
        <Header x={x} route={route} bench={bench} go={go} />
        {route.screen === 'glossary' ? (
          <Glossary
            x={x}
            m={m}
            current={route.term}
            onTerm={(term) => go({ screen: 'glossary', term })}
            onTake={(t) => open(t.path)}
          />
        ) : route.screen === 'bench' ? (
          at === null ? (
            <p className="sr-message">No phases yet: experiment.yaml lists them.</p>
          ) : (
            <Bench x={x} phase={at.phase} take={at.take} exhibit={route.exhibit} />
          )
        ) : (
          <Board x={x} tab={route.tab ?? 'phases'} go={go} />
        )}
      </div>
    </MarkContext>
  )
}

export function App() {
  const [x, setX] = useState<ExperimentPage | null>(null)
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
  return (
    <Fences runs={x.fences}>
      <Screens x={x} route={route} go={go} />
    </Fences>
  )
}
