import { messageOf } from '@tiniestfox/kit/errors'
import { useEffect, useState } from 'react'
import type {
  Cell,
  ExhibitFile,
  GoldCounts,
  GoldFilter,
  GoldMark,
  Lens,
  Rows,
  TakeView,
} from '../experiment/model.ts'
import { getRows, type Source } from './api.ts'

/*
 * One exhibit as a table: lens tabs ("All rows" and the agent's lenses), the lens's own line,
 * the count, and the rows, a batch at a time. The lens is applied by the server over every
 * row, so the count is the file's, not a sample's. Choosing a lens is reading, not editing:
 * it is local state, and the page stays read-only.
 *
 * A table that joins to a gold set adds a Gold group to the lens bar, each filter with its
 * count, and marks every labelled row: a stripe by split, a red tint where the take's answer
 * disagrees with the label, and the label and reason on hover. The server joins, filters and
 * counts; the page only draws what it is sent.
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

/** A labelled row's class and hover: its split's stripe, and the tint when it disagrees. */
function markOf(mark: GoldMark | null | undefined): { className?: string; title?: string } {
  if (mark === null || mark === undefined) return {}
  const split = mark.split === 'tune' || mark.split === 'holdout' ? ` sr-${mark.split}` : ''
  const off = mark.agrees === false ? ' sr-off' : ''
  const reason = mark.reason === null ? '' : ` · ${mark.reason}`
  return { className: `sr-labelled${split}${off}`, title: `${mark.label}${reason}` }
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
            <tr key={n} {...markOf(rows.marks?.[n])}>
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

/**
 * Batches appended as they arrive, for the one table, lens and gold filter on screen. The
 * gold counts are held across a reload, so the bar does not jump while the next batch loads.
 */
function useRows(
  take: string,
  kind: 'exhibit' | 'input',
  name: string,
  lens: string,
  gold: GoldFilter | null,
) {
  const [rows, setRows] = useState<Rows | null>(null)
  const [counts, setCounts] = useState<GoldCounts | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    let live = true
    setRows(null)
    setError(null)
    setLoading(true)
    getRows(take, sourceOf(kind, name), lens, gold, 0).then(
      (r) => live && (setRows(r), setCounts(r.gold), setLoading(false)),
      (e: unknown) => live && (setError(messageOf(e)), setLoading(false)),
    )
    return () => {
      live = false
    }
  }, [take, kind, name, lens, gold])
  const more = (): void => {
    if (rows === null) return
    setLoading(true)
    getRows(take, sourceOf(kind, name), lens, gold, rows.rows.length).then(
      (r) => (
        setRows({
          ...r,
          rows: [...rows.rows, ...r.rows],
          marks: r.marks === null ? null : [...(rows.marks ?? []), ...r.marks],
          offset: 0,
        }),
        setLoading(false)
      ),
      (e: unknown) => (setError(messageOf(e)), setLoading(false)),
    )
  }
  return { rows, counts, error, loading, more }
}

const sourceOf = (kind: 'exhibit' | 'input', name: string): Source =>
  kind === 'exhibit' ? { exhibit: name } : { input: name }

const n = (v: number): string => v.toLocaleString('en-US')

const GOLD_NAMES: Record<GoldFilter, string> = {
  tune: 'Tuning',
  holdout: 'Hold-out',
  disagrees: 'Disagrees',
  unlabelled: 'Unlabelled',
}

function CountLine({ rows, gold }: { rows: Rows | null; gold: GoldFilter | null }) {
  if (rows === null) return <span className="sr-count">…</span>
  const skipped = rows.skipped === 0 ? '' : ` · ${n(rows.skipped)} lines not JSON objects`
  const by = gold === null ? '' : ` · gold: ${GOLD_NAMES[gold]}`
  return (
    <span className="sr-count">
      {n(rows.rows.length)} of {n(rows.matched)} match · {n(rows.total)} rows in file{skipped}
      {by}
    </span>
  )
}

/** The Gold group at the end of the lens bar. A filter with nothing to show is left out. */
function GoldGroup({
  counts,
  gold,
  onGold,
}: {
  counts: GoldCounts
  gold: GoldFilter | null
  onGold: (g: GoldFilter | null) => void
}) {
  const shown = (['tune', 'holdout', 'disagrees', 'unlabelled'] as const).filter(
    (f) => f === gold || (f === 'disagrees' ? counts.compares : counts[f] > 0),
  )
  return (
    <span className="sr-goldgroup">
      <span className="sr-label">Gold</span>
      {shown.map((f) => (
        <button
          key={f}
          type="button"
          role="tab"
          className="sr-tab"
          aria-selected={gold === f}
          onClick={() => onGold(gold === f ? null : f)}
        >
          {GOLD_NAMES[f]} <span className="sr-muted sr-goldcount">{n(counts[f])}</span>
        </button>
      ))}
    </span>
  )
}

function Legend({ counts }: { counts: GoldCounts }) {
  return (
    <div className="sr-legend">
      <span>
        <i data-s="tune" /> Tuning
      </span>
      <span>
        <i data-s="holdout" /> Hold-out
      </span>
      {counts.compares ? (
        <span>
          <i data-s="off" /> disagrees with the label
        </span>
      ) : null}
      <span className="sr-muted">
        no stripe: not labelled · hover a row for its label and reason
      </span>
    </div>
  )
}

/** A table of a take's file, through the lens and gold filter chosen. */
function RowsTable({
  take,
  kind,
  name,
  lenses,
}: {
  take: TakeView
  kind: 'exhibit' | 'input'
  name: string
  lenses: readonly Lens[]
}) {
  const [lensId, setLensId] = useState('')
  const [gold, setGold] = useState<GoldFilter | null>(null)
  const lens = lenses.find((l) => l.id === lensId)
  const { rows, counts, error, loading, more } = useRows(take.path, kind, name, lensId, gold)
  const setLens = (id: string): void => {
    setLensId(id)
    setGold(null)
  }
  return (
    <section className="sr-exhibit">
      {lenses.length === 0 && counts === null ? null : (
        <div role="tablist" className="sr-lenses">
          {lenses.length === 0 ? null : (
            <>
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
            </>
          )}
          {counts === null ? null : <GoldGroup counts={counts} gold={gold} onGold={setGold} />}
        </div>
      )}
      <div className="sr-lensline">
        <LensLine lens={lens} />
        <CountLine rows={rows} gold={gold} />
      </div>
      {counts === null ? null : <Legend counts={counts} />}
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

export function ExhibitTable({ take, exhibit }: { take: TakeView; exhibit: ExhibitFile }) {
  return (
    <RowsTable
      take={take}
      kind="exhibit"
      name={exhibit.name}
      lenses={take.lenses[exhibit.name] ?? []}
    />
  )
}

export function InputTable({ take, input }: { take: TakeView; input: string }) {
  return <RowsTable take={take} kind="input" name={input} lenses={[]} />
}
