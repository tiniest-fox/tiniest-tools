import { messageOf } from '@tiniestfox/kit/errors'
import { termsOf } from '@tiniestfox/kit/glossary'
import { useEffect, useMemo, useState } from 'react'
import type { ExperimentPage } from '../experiment/model.ts'
import { getExperiment } from './api.ts'
import { Bench } from './bench.tsx'
import { Board } from './board.tsx'
import { Glossary } from './glossary.tsx'
import { Header } from './header.tsx'
import { Fences, MarkContext, type Marking } from './marks.tsx'
import { PastBar } from './past.tsx'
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

function Screens({
  x,
  route,
  go,
  indexed,
}: {
  x: ExperimentPage
  route: Route
  go: (r: Route) => void
  indexed: boolean
}) {
  const terms = useMemo(() => termsOf(x.glossary), [x])
  const m: Marking = {
    terms,
    glossary: x.glossary,
    onTerm: (term) => go({ screen: 'glossary', term }),
  }
  const at = route.screen === 'bench' ? benchOf(x, route.take, route.stage) : benchOf(x, null, null)
  const bench: Route =
    at === null
      ? { screen: 'bench', take: null, stage: null }
      : at.take === null
        ? { screen: 'bench', take: null, stage: at.stage.id }
        : { screen: 'bench', take: at.take.path, stage: null }
  const open = (path: string): void => go({ screen: 'bench', take: path, stage: null })
  return (
    <MarkContext value={m}>
      <div className="sr" data-screen={route.screen} data-past={x.past === null ? undefined : ''}>
        {x.past === null ? null : <PastBar past={x.past} />}
        <Header
          x={x}
          route={route}
          bench={bench}
          go={go}
          indexed={indexed}
          past={x.past !== null}
        />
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
            <p className="sr-message">No stages yet: experiment.yaml lists them.</p>
          ) : (
            <Bench x={x} stage={at.stage} take={at.take} exhibit={route.exhibit} />
          )
        ) : (
          <Board x={x} tab={route.tab ?? 'stages'} go={go} />
        )}
      </div>
    </MarkContext>
  )
}

/** `indexed`: served under the index of every experiment, which the header goes back to. */
export function App({ indexed }: { indexed: boolean }) {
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
      <Screens x={x} route={route} go={go} indexed={indexed} />
    </Fences>
  )
}
