import type { ReactNode } from 'react'
import { Fragment } from 'react'
import type { Placeholder, WalkField, WalkTableView } from '../view/model.ts'

/*
 * A typed table, as the decision-figure round picked it (`.atelier/2026-09/decision-figure/
 * 2026-09-30-final/one-step-v2.tsx`): the fields a decision is given over it, a row per
 * candidate and a column per score, the fields it works out under it. Every cell shows its
 * range, or its type in italics, until something pins it, and a pinned cell is in ink. What
 * the step on screen reads is tinted coral and what it writes green, with a legend in the
 * head. It knows nothing of walkthroughs: the caller says what is pinned and what is marked.
 * Its grid alone is a flow's payload stage written as a table, so the two are styled once.
 */

/** A grid cell: its address, for tests and the audit, its tint, and what it shows. */
interface GridCell {
  readonly key: string
  readonly tint: string
  readonly text: ReactNode
}

/**
 * The rows and columns alone, a name per row and `—` where a row has no cell: the typed
 * table's middle, and a payload stage written as a table. A `flush` column is set right,
 * as numbers are.
 */
export function TableGrid({
  heading,
  columns,
  rows,
}: {
  heading: string
  columns: readonly { readonly name: string; readonly head: string; readonly flush: boolean }[]
  rows: readonly { readonly name: string; readonly cells: readonly (GridCell | null)[] }[]
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border border-rule">
        <thead>
          <tr className="border-b border-rule text-left text-muted">
            <th className="px-2 py-1 font-normal">{heading}</th>
            {columns.map((c) => (
              <th key={c.name} className={`px-2 py-1 font-normal ${c.flush ? 'text-right' : ''}`}>
                {c.head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name} className="border-b border-rule last:border-b-0">
              <td className="px-2 py-1 whitespace-nowrap text-muted">{r.name}</td>
              {columns.map((col, i) => {
                const c = r.cells[i] ?? null
                return (
                  <td
                    key={col.name}
                    data-cell={c?.key}
                    className={`px-2 py-1 whitespace-nowrap ${col.flush ? 'text-right' : ''} ${c?.tint ?? ''}`}
                  >
                    {c === null ? <span className="text-muted">—</span> : c.text}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** A cell's text: what pinned it, or its placeholder. */
function Cell({ pinned, placeholder }: { pinned: string | undefined; placeholder: Placeholder }) {
  if (pinned !== undefined) return <span className="font-semibold text-ink">{pinned}</span>
  const typed = placeholder.kind === 'holds'
  return <span className={`text-muted ${typed ? 'italic' : ''}`}>{placeholder.text}</span>
}

export function TypedTable({
  table,
  at,
  pinned,
  reads,
  writes,
}: {
  table: WalkTableView
  /** The step the table stands after, named in its head. */
  at: string
  pinned: ReadonlyMap<string, string>
  reads: ReadonlySet<string>
  writes: ReadonlySet<string>
}) {
  const mark = (key: string): string =>
    writes.has(key) ? 'bg-added-bg' : reads.has(key) ? 'bg-coral/15' : ''
  const fields = (list: readonly WalkField[]) =>
    list.length > 0 && (
      <div className="grid grid-cols-[max-content_1fr] gap-x-3 gap-y-0.5">
        {list.map((f) => (
          <Fragment key={f.name}>
            <span className="text-muted">{f.name}</span>
            <span data-cell={f.name} className={`px-1 ${mark(f.name)}`}>
              <Cell pinned={pinned.get(f.name)} placeholder={f.placeholder} />
            </span>
          </Fragment>
        ))}
      </div>
    )
  return (
    <div data-typed-table className="border-2 border-ink bg-ground">
      <div className="flex items-baseline justify-between gap-3 border-b border-rule px-3 py-2">
        <span className="min-w-0 truncate font-mono text-tag text-muted">
          {'{ }'} table · after <span className="text-ink">{at}</span>
        </span>
        <span className="flex shrink-0 gap-2 font-mono text-[10px] text-muted">
          <span className="bg-coral/15 px-1">reads</span>
          <span className="bg-added-bg px-1">writes</span>
        </span>
      </div>
      <div className="flex flex-col gap-2 px-3 py-2 font-mono text-meta">
        {fields(table.input)}
        <TableGrid
          heading={table.heading ?? ''}
          columns={table.columns.map((c) => ({ name: c.name, head: c.head, flush: c.ranged }))}
          rows={table.rows.map((r) => ({
            name: r.name,
            cells: r.cells.map((c) =>
              c === null
                ? null
                : {
                    key: c.key.replace('\n', '.'),
                    tint: mark(c.key),
                    text: <Cell pinned={pinned.get(c.key)} placeholder={c.placeholder} />,
                  },
            ),
          }))}
        />
        {fields(table.fields)}
      </div>
    </div>
  )
}
