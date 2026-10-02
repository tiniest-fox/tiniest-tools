import { messageOf } from '@tiniestfox/kit/errors'
import { termsOf } from '@tiniestfox/kit/glossary'
import { useEffect, useMemo, useState } from 'react'
import type { ExperimentView } from '../experiment/model.ts'
import { getExperiment } from './api.ts'
import { Bench } from './bench.tsx'
import { Board } from './board.tsx'
import { Glossary } from './glossary.tsx'
import { Header } from './header.tsx'
import { MarkContext, type Marking } from './marks.tsx'
import { hrefOf, parseRoute, type Route } from './route.ts'
import { StagePage } from './stage.tsx'
import { benchOf, stagesOf } from './stages.ts'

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
            <Bench x={x} phase={at.phase} take={at.take} />
          )
        ) : route.screen === 'stage' ? (
          <Stage x={x} phase={route.phase} />
        ) : (
          <Board x={x} />
        )}
      </div>
    </MarkContext>
  )
}

function Stage({ x, phase }: { x: ExperimentView; phase: string }) {
  const stages = stagesOf(x)
  const at = stages.findIndex((s) => s.p.id === phase)
  if (at === -1)
    return (
      <p className="sr-message">
        No stage “{phase}” in experiment.yaml. <a href={hrefOf({ screen: 'board' })}>The Board</a>{' '}
        lists them.
      </p>
    )
  return <StagePage stages={stages} at={at} />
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
