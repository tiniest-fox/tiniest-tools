import type { ChartView, DataView } from '../view/model.ts'
import { MarkdownView, TABLE, TD, TH, TR } from './markdown.tsx'

/*
 * A table read from a data file, as the evidence-text round drew it, with the chart the
 * data-chart round drew into it (`.atelier/2026-10/data-chart/2026-10-01-final/
 * bars-in-cells.tsx`). The head says `DATA`, the file and its note; numbers sit flush right
 * in tabular mono, their points lined up. A bar chart is a 3px bar under each charted number,
 * every bar on one scale; a line chart is a row under the table, a line per series, each
 * scaled to its own largest value and labelled with it. No axes: the numbers are in the
 * cells above. A long file scrolls in its own box.
 */

/** Each series' hue, in order: the kit's categorical pair, never ink, muted or coral. */
const SERIES = ['bg-series-blue', 'bg-series-amber'] as const
const STROKE = ['stroke-series-blue', 'stroke-series-amber'] as const

/** How wide a charted cell is, so its bar has room whatever the number's width. */
const BAR_W = 96

/** How far along its track a value's bar reaches, from 0 to 1, on the chart's scale. */
function scaleOf(values: readonly number[], log: boolean): (v: number) => number {
  const max = Math.max(...values, 0)
  if (!log) return (v) => (max > 0 ? Math.max(0, v) / max : 0)
  // To the next power of ten, so a decade is the same length on every chart.
  const top = Math.ceil(Math.log10(Math.max(max, 10)))
  return (v) => (v <= 1 ? 0 : Math.log10(v) / top)
}

function Sparkline({ values, stroke }: { values: readonly (number | null)[]; stroke: string }) {
  const w = 200
  const h = 28
  const top = Math.max(...values.map((v) => v ?? 0), 1)
  const x = (i: number) => 1 + (i / Math.max(values.length - 1, 1)) * (w - 2)
  const y = (v: number) => h - 2 - (v / top) * (h - 4)
  const d = values
    .map((v, i) => (v === null ? null : `${x(i)} ${y(v)}`))
    .filter((p) => p !== null)
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${p}`)
    .join(' ')
  return (
    <svg width={w} height={h} className="inline-block align-middle" aria-hidden="true">
      <line x1={0} x2={w} y1={h - 2} y2={h - 2} className="stroke-rule" />
      <path d={d} fill="none" strokeWidth={1.5} className={stroke} />
    </svg>
  )
}

/** `DATA`, the file, and the note that says what it holds and how it was sampled. */
function DataHead({ data }: { data: DataView }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 border-b border-rule-strong pb-1.5">
      <span className="shrink-0 font-mono text-label text-muted uppercase">Data</span>
      <span className="shrink-0 font-mono text-where text-ink">{data.file}</span>
      <span data-note className="min-w-0 font-mono text-where text-muted">
        · {data.note}
      </span>
    </div>
  )
}

/** Each series' swatch and column, and a bar chart's scale, which only the author sets. */
function Legend({ data, chart }: { data: DataView; chart: ChartView }) {
  return (
    <div data-legend className="flex flex-wrap gap-x-4 gap-y-1 pt-1.5">
      {chart.series.map((c, i) => (
        <span key={c} className="inline-flex items-center gap-1.5 font-mono text-tag text-muted">
          <span className={`inline-block size-2.5 ${SERIES[i] ?? ''}`} />
          {data.columns[c]?.name}
        </span>
      ))}
      {chart.kind === 'bar' && (
        <span data-scale className="font-mono text-tag text-muted">
          {chart.scale} scale
        </span>
      )}
    </div>
  )
}

/** A line chart: under the table, a line per series, each scaled to its own largest value. */
function Sparklines({ data, series }: { data: DataView; series: readonly number[] }) {
  return (
    <div
      data-sparklines
      className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-1 border-b border-rule-strong px-2 py-2"
    >
      <span className="self-start pt-1.5 font-mono text-label text-muted uppercase">
        Per {data.columns[0]?.name}
      </span>
      <div className="flex flex-col items-end gap-1">
        {series.map((c, i) => {
          const values = data.values.map((r) => r[c] ?? null)
          const max = Math.max(...values.map((v) => v ?? 0))
          return (
            <span key={c} className="flex items-center gap-2">
              <span className="font-mono text-tag text-muted">
                {data.columns[c]?.name} · max {max}
              </span>
              <Sparkline values={values} stroke={STROKE[i] ?? ''} />
            </span>
          )
        })}
      </div>
    </div>
  )
}

/** A charted number: the number, and its bar under it, as long as the chart's scale makes it. */
function BarCell({ cell, along, series }: { cell: string; along: number; series: number }) {
  return (
    <span className="ml-auto flex flex-col items-end gap-1" style={{ width: BAR_W }}>
      <span>{cell}</span>
      <span
        data-bar
        className={`block h-[3px] ${SERIES[series] ?? ''}`}
        style={{ width: `${Math.max(along * 100, 1)}%` }}
      />
    </span>
  )
}

export function DataTableView({ data }: { data: DataView }) {
  const chart = data.chart
  const bars = chart?.kind === 'bar' ? chart.series : []
  const charted = bars.flatMap((c) => data.values.map((r) => r[c] ?? 0))
  const along = scaleOf(charted, chart?.scale === 'log')
  return (
    <figure className="m-0">
      <DataHead data={data} />
      {chart !== null && <Legend data={data} chart={chart} />}
      <div className="max-h-[420px] overflow-auto">
        <table className={TABLE} style={{ fontVariantNumeric: 'tabular-nums' }}>
          <thead className="sticky top-0 bg-ground">
            <tr>
              {data.columns.map((c, i) => (
                <th key={i} className={`${TH} ${c.numeric ? 'text-right' : ''}`}>
                  {c.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.rows.map((row, r) => (
              <tr key={r} className={TR}>
                {row.map((cell, i) => {
                  const bar = bars.indexOf(i)
                  return (
                    <td
                      key={i}
                      className={`${TD} ${(data.columns[i]?.numeric ?? false) ? 'text-right font-mono text-code' : ''}`}
                    >
                      {bar < 0 ? (
                        cell
                      ) : (
                        <BarCell cell={cell} along={along(data.values[r]?.[i] ?? 0)} series={bar} />
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {chart?.kind === 'line' && <Sparklines data={data} series={chart.series} />}
      {data.caption !== null && (
        <figcaption className="mt-1.5 text-muted">
          <MarkdownView text={data.caption} size="small" />
        </figcaption>
      )}
    </figure>
  )
}
