import type { ExperimentView, TakeView } from '../experiment/model.ts'
import { Card } from './card.tsx'
import { phaseNo, tally } from './lookups.ts'
import { Marked, Prose } from './marks.tsx'

/* The board: the aim, then the phases as columns of take cards. The index of the experiment. */

/** The round drew columns at this width; six of them scroll sideways on a desk screen. */
const COLUMN = 248

export function Board({ x, onOpen }: { x: ExperimentView; onOpen: (take: TakeView) => void }) {
  return (
    <main className="sr-boardpage">
      <section className="sr-aim">
        <span className="sr-label">Aim</span>
        {x.aim === null ? <span className="sr-muted">No aim.md yet.</span> : <Prose text={x.aim} />}
        {x.asked === null ? null : (
          <p className="sr-quote" style={{ margin: 0, fontSize: 13 }}>
            Asked: “{x.asked}”
          </p>
        )}
      </section>
      {x.phases.length === 0 ? (
        <p className="sr-muted">No phases yet: experiment.yaml lists them.</p>
      ) : (
        <div
          className="sr-board"
          style={{ gridTemplateColumns: `repeat(${x.phases.length}, minmax(${COLUMN}px, 1fr))` }}
        >
          {x.phases.map((p) => (
            <section key={p.id} className="sr-col">
              <header className="sr-colhead">
                <span className="sr-label">Phase {phaseNo(x, p.id)}</span>
                <span className="sr-serif" style={{ fontSize: 17, lineHeight: 1.2 }}>
                  {p.title}
                </span>
                {p.purpose === null ? null : (
                  <span className="sr-muted" style={{ fontSize: 12, lineHeight: 1.4 }}>
                    <Marked>{p.purpose}</Marked>
                  </span>
                )}
                <span className="sr-muted" style={{ fontSize: 11 }}>
                  {tally(p)}
                </span>
              </header>
              {p.noRecordBecause === null ? null : (
                <div className="sr-norecord">
                  <strong style={{ fontWeight: 600, color: 'var(--tf-color-ink)' }}>
                    No take of record.
                  </strong>{' '}
                  {p.noRecordBecause}
                </div>
              )}
              <div className="sr-stack">
                {p.takes.map((t) => (
                  <Card key={t.id} x={x} take={t} size="board" current={false} onOpen={onOpen} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </main>
  )
}
