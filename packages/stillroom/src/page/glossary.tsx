import { useEffect, useMemo } from 'react'
import type { ExperimentView, TakeView, TermView } from '../experiment/model.ts'
import { phaseNo, usesOf } from './lookups.ts'
import type { Marking } from './marks.tsx'

/*
 * The glossary, a page of its own behind the header: each term, the words it matches, its
 * definition, what it is not the same as, and every take whose intent, verdict or notes use it.
 */

function Entry({
  x,
  term: t,
  n,
  current,
  used,
  onTake,
}: {
  x: ExperimentView
  term: TermView
  n: number
  current: boolean
  used: readonly TakeView[]
  onTake: (take: TakeView) => void
}) {
  return (
    <section className="sr-entry" data-current={current} id={`term-${n}`}>
      <span className="sr-serif" style={{ fontSize: 19 }}>
        {t.term}
      </span>
      {t.aliases.length > 0 ? (
        <span className="sr-mono sr-muted" style={{ fontSize: 11 }}>
          matches {[t.term, ...t.aliases].join(', ')}
        </span>
      ) : null}
      <p style={{ margin: 0, maxWidth: '70ch', lineHeight: 1.55 }}>{t.definition}</p>
      {t.not === null ? null : (
        <span className="sr-warn" style={{ fontSize: 13 }}>
          Not the same as: {t.not}
        </span>
      )}
      <div
        style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'baseline', fontSize: 12 }}
      >
        <span className="sr-muted">
          {used.length === 0
            ? 'No take uses it.'
            : `Used in ${used.length} ${used.length === 1 ? 'take' : 'takes'}:`}
        </span>
        {used.map((u) => (
          <button key={u.path} type="button" className="sr-btn sr-link" onClick={() => onTake(u)}>
            P{phaseNo(x, u.phase)} · {u.label}
          </button>
        ))}
      </div>
    </section>
  )
}

export function Glossary({
  x,
  m,
  current,
  onTerm,
  onTake,
}: {
  x: ExperimentView
  m: Marking
  current: number | null
  onTerm: (entry: number) => void
  onTake: (take: TakeView) => void
}) {
  const uses = useMemo(() => usesOf(x, m.terms), [x, m.terms])
  useEffect(() => {
    if (current !== null)
      document.getElementById(`term-${current}`)?.scrollIntoView({ block: 'start' })
  }, [current])
  if (x.glossary.length === 0) return <p className="sr-message">No glossary.yaml yet.</p>
  return (
    <main className="sr-gl">
      <nav className="sr-glindex">
        <span className="sr-label" style={{ padding: '0 8px 6px' }}>
          Terms
        </span>
        {x.glossary.map((t, i) => (
          <button
            key={t.term}
            type="button"
            className="sr-btn sr-muted"
            aria-current={current === i}
            onClick={() => onTerm(i)}
          >
            {t.term}
          </button>
        ))}
      </nav>
      <div>
        <div style={{ display: 'grid', gap: 6, paddingBottom: 18 }}>
          <span className="sr-serif" style={{ fontSize: 28, lineHeight: 1.2 }}>
            Glossary
          </span>
          <span className="sr-muted">
            The words this experiment uses, as it uses them. Every marked word on the board and the
            bench leads here.
          </span>
        </div>
        {x.glossary.map((t, i) => (
          <Entry
            key={t.term}
            x={x}
            term={t}
            n={i}
            current={current === i}
            used={uses[i] ?? []}
            onTake={onTake}
          />
        ))}
      </div>
    </main>
  )
}
