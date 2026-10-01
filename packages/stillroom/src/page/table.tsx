import { messageOf } from '@tiniestfox/kit/errors'
import { useEffect, useState } from 'react'
import type { Cell, ExhibitFile, Lens, Rows, TakeView } from '../experiment/model.ts'
import { getRows } from './api.ts'

/*
 * One exhibit as a table: lens tabs ("All rows" and the agent's lenses), the lens's own line,
 * the count, and the rows, a batch at a time. The lens is applied by the server over every
 * row, so the count is the file's, not a sample's. Choosing a lens is reading, not editing:
 * it is local state, and the page stays read-only.
 */

const fmt = (c: Cell): string =>
  c === null ? '' : typeof c === 'number' ? c.toLocaleString('en-US') : String(c)
const isNumeric = (c: Cell): boolean =>
  c === null ||
  c === '' ||
  typeof c === 'number' ||
  (typeof c === 'string' && !Number.isNaN(Number(c)))

function LensLine({ lens }: { lens: Lens | undefined }) {
  if (lens === undefined) return <div />
  return (
    <div>
      {lens.description === null ? null : <span>{lens.description}</span>}
      {lens.question === null ? null : <span className="sr-quote">“{lens.question}”</span>}
    </div>
  )
}

function Grid({
  rows,
  onMore,
  loading,
}: {
  rows: Rows
  onMore: (() => void) | null
  loading: boolean
}) {
  const numeric = new Set(
    rows.columns.filter(
      (_, i) => rows.rows.length > 0 && rows.rows.every((r) => isNumeric(r[i] ?? null)),
    ),
  )
  return (
    <div className="sr-grid">
      <table className="sr-table">
        <thead>
          <tr>
            {rows.columns.map((c) => (
              <th key={c} className={numeric.has(c) ? 'num' : undefined}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.rows.map((r, n) => (
            // The rows of a lens never reorder while it is open, so the place is a stable key.
            <tr key={n}>
              {rows.columns.map((c, i) => (
                <td key={c} className={numeric.has(c) ? 'num' : 'txt'}>
                  <div>{fmt(r[i] ?? null)}</div>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {onMore === null ? null : (
        <div className="sr-more">
          <button type="button" className="sr-btn sr-link" onClick={onMore} disabled={loading}>
            {loading ? 'loading…' : 'show more rows'}
          </button>
        </div>
      )}
    </div>
  )
}

/** Batches appended as they arrive, for the one take, exhibit and lens on screen. */
function useRows(take: string, exhibit: string, lens: string) {
  const [rows, setRows] = useState<Rows | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    let live = true
    setRows(null)
    setError(null)
    setLoading(true)
    getRows(take, exhibit, lens, 0).then(
      (r) => live && (setRows(r), setLoading(false)),
      (e: unknown) => live && (setError(messageOf(e)), setLoading(false)),
    )
    return () => {
      live = false
    }
  }, [take, exhibit, lens])
  const more = (): void => {
    if (rows === null) return
    setLoading(true)
    getRows(take, exhibit, lens, rows.rows.length).then(
      (r) => (setRows({ ...r, rows: [...rows.rows, ...r.rows], offset: 0 }), setLoading(false)),
      (e: unknown) => (setError(messageOf(e)), setLoading(false)),
    )
  }
  return { rows, error, loading, more }
}

const n = (v: number): string => v.toLocaleString('en-US')

function CountLine({ rows }: { rows: Rows | null }) {
  if (rows === null) return <span className="sr-count">…</span>
  const skipped = rows.skipped === 0 ? '' : ` · ${n(rows.skipped)} lines not JSON objects`
  return (
    <span className="sr-count">
      {n(rows.rows.length)} of {n(rows.matched)} match · {n(rows.total)} rows in file{skipped}
    </span>
  )
}

export function ExhibitTable({ take, exhibit }: { take: TakeView; exhibit: ExhibitFile }) {
  const lenses = take.lenses[exhibit.name] ?? []
  const [lensId, setLens] = useState('')
  const lens = lenses.find((l) => l.id === lensId)
  const { rows, error, loading, more } = useRows(take.path, exhibit.name, lensId)
  return (
    <section className="sr-exhibit">
      {lenses.length === 0 ? null : (
        <div role="tablist" className="sr-lenses">
          <button
            type="button"
            role="tab"
            className="sr-tab"
            aria-selected={lensId === ''}
            onClick={() => setLens('')}
          >
            All rows
          </button>
          {lenses.map((l) => (
            <button
              key={l.id}
              type="button"
              role="tab"
              className="sr-tab"
              aria-selected={lensId === l.id}
              onClick={() => setLens(l.id)}
              title={l.description ?? undefined}
            >
              {l.name}
            </button>
          ))}
        </div>
      )}
      <div className="sr-lensline">
        <LensLine lens={lens} />
        <CountLine rows={rows} />
      </div>
      {error === null ? null : <div className="sr-bad">Could not read the rows: {error}</div>}
      {rows === null ? null : (
        <Grid
          rows={rows}
          loading={loading}
          onMore={rows.rows.length < rows.matched ? more : null}
        />
      )}
    </section>
  )
}
