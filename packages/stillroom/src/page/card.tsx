import { statusOf, type ExperimentView, type TakeView } from '../experiment/model.ts'
import { isRecord, shortDate } from './lookups.ts'

/* A take as a card in the bench's sidebar. */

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

export function Card({
  x,
  take,
  current,
  onOpen,
}: {
  x: ExperimentView
  take: TakeView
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
      <span className="sr-meta">
        <span className="sr-date sr-dim">{shortDate(take.created)}</span>
        {take.scope === 'trial' ? <ScopeChip take={take} /> : null}
        <StatusChip take={take} />
      </span>
    </div>
  )
}
