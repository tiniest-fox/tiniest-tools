import { statusOf, type ExperimentView, type TakeView } from '../experiment/model.ts'
import { isRecord, phaseNo, plainOf, readBy, shortDate } from './lookups.ts'
import { Marked } from './marks.tsx'

/* A take as a card, in the board's size and the sidebar's: one card language, two sizes. */

export function ScopeChip({ take }: { take: TakeView }) {
  return (
    <span className="sr-chip" data-k={take.scope} title={take.scopeNote ?? undefined}>
      {take.scope}
    </span>
  )
}

/**
 * Beside a read, why it may be out of date: its phase marks another take, or it changed after
 * the latest run read it. Only said: the page re-runs nothing. The full sentence is the title.
 */
export function StaleMark({ take, read }: { take: TakeView; read: string }) {
  const stale = take.stale.filter((s) => s.read === read)
  if (stale.length === 0) return null
  return (
    <span className="sr-warn" title={stale.map((s) => s.says).join('\n')}>
      {[...new Set(stale.map((s) => s.why))].join(' · ')}
    </span>
  )
}

/** Nothing when the latest run went well: only a take that needs a look says so. */
export function StatusChip({ take }: { take: TakeView }) {
  const status = statusOf(take)
  if (status === 'ok') return null
  return (
    <span className="sr-chip" data-k={status}>
      {status}
    </span>
  )
}

function Foot({ x, take }: { x: ExperimentView; take: TakeView }) {
  const by = isRecord(x, take) ? readBy(x, take) : []
  const tables = take.exhibits.filter((e) => e.format !== null)
  if (take.reads.length === 0 && by.length === 0 && tables.length === 0) return null
  return (
    <span className="sr-foot sr-dim">
      {take.reads.map((r) => (
        <span key={r}>
          ← reads P{phaseNo(x, r.split('/')[0] ?? '')} <StaleMark take={take} read={r} />
        </span>
      ))}
      {by.length > 0 ? <span>read by {by.length}</span> : null}
      {tables.length > 0 ? <span>▦ {tables.map((e) => e.name).join(', ')}</span> : null}
    </span>
  )
}

export function Card({
  x,
  take,
  size,
  current,
  onOpen,
}: {
  x: ExperimentView
  take: TakeView
  size: 'board' | 'side'
  current: boolean
  onOpen: (take: TakeView) => void
}) {
  const record = isRecord(x, take)
  return (
    <div
      role="button"
      tabIndex={0}
      className="sr-card"
      data-record={record}
      data-status={statusOf(take)}
      aria-current={current}
      onClick={() => onOpen(take)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') onOpen(take)
      }}
    >
      <span className="sr-cardlabel">{take.label}</span>
      {size === 'board' ? (
        <>
          <span className="sr-meta">
            <span className="sr-date sr-dim">{shortDate(take.created)}</span>
            <ScopeChip take={take} />
            <StatusChip take={take} />
            {record ? <span className="sr-chip">● of record</span> : null}
          </span>
          {take.scopeNote === null ? null : (
            <span className="sr-scope sr-dim">{take.scopeNote}</span>
          )}
          {take.note === null ? null : (
            <span className="sr-gist sr-dim">
              <Marked>{plainOf(take.note)}</Marked>
            </span>
          )}
          <Foot x={x} take={take} />
        </>
      ) : (
        <span className="sr-meta">
          <span className="sr-date sr-dim">{shortDate(take.created)}</span>
          {take.scope === 'trial' ? <ScopeChip take={take} /> : null}
          <StatusChip take={take} />
        </span>
      )}
    </div>
  )
}
