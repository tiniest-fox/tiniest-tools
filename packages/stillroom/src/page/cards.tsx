import { messageOf } from '@tiniestfox/kit/errors'
import { Icon } from '@tiniestfox/kit/ui/icons'
import { Pill } from '@tiniestfox/kit/ui/marks'
import { Fragment, useEffect, useState, type ReactNode } from 'react'
import type {
  CardView,
  ClassScore,
  ExperimentView,
  FlowStep,
  Score,
  ScoreLine,
  StatView,
  TableCard,
  TakeView,
  TextMark,
} from '../experiment/model.ts'
import { getOverview, getResults } from './api.ts'
import { jsonLines } from './json.ts'
import { Inline, Prose } from './marks.tsx'
import { Coloured, DataGrid, n, pct } from './parts.tsx'
import { hrefOf } from './route.ts'
import { measureText } from './stages.ts'

/*
 * A take's Overview and the experiment's Results, as the overview round settled them
 * (`.atelier/2026-10/stillroom-overview/2026-10-04-final/`): the agent's cards as masonry,
 * each at its natural height, filling 2, 3 or 4 columns by the window's width, a wide card
 * running across every column and starting a new band. The agent sets the order and which
 * cards are wide; the page never moves a card to fill a gap, which `check` warns about instead.
 *
 * Every number arrives worked out by the server over every row; the page only draws it. The
 * agent's text carries a small warning pill once a later run or a change of kept take
 * overtook it, naming what did, until the agent confirms or rewrites it.
 */

/** An overview's cards, or Results' when `take` is `null`, read again for each take. */
function useCards(take: string | null) {
  const [cards, setCards] = useState<CardView[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    setCards(null)
    setError(null)
    ;(take === null ? getResults() : getOverview(take)).then(
      (c) => live && setCards(c),
      (e: unknown) => live && setError(messageOf(e)),
    )
    return () => {
      live = false
    }
  }, [take])
  return { cards, error }
}

// ── the agent's text ───────────────────────────────────────────────────────────────

/** Text that is not current, marked above it; current text carries nothing. */
function MarkPill({ mark }: { mark: TextMark }) {
  if (mark.state === 'current') return null
  if (mark.state === 'unconfirmed') {
    return (
      <span className="sr-textmark">
        <Pill tone="quiet" title="It has no as-of, so nothing marks it when a run overtakes it">
          not confirmed
        </Pill>
      </span>
    )
  }
  return (
    <span className="sr-textmark">
      <Pill tone="risk" dot={false} title="Waiting for the agent to confirm or rewrite it">
        <Icon name="warn" size={11} />
        outdated · {mark.why}
      </Pill>
    </span>
  )
}

function FindingsList({ items }: { items: readonly string[] }) {
  return (
    <ul className="sr-findings">
      {items.map((f, i) => (
        <li key={i}>
          <Inline text={f} />
        </li>
      ))}
    </ul>
  )
}

// ── numbers ────────────────────────────────────────────────────────────────────────

const two = (v: number | null): string => (v === null ? '—' : v.toFixed(2))

function Stat({ s }: { s: StatView }) {
  const v = s.value
  let value: string
  let note: string | null = null
  if (v === null) value = '—'
  else if (v.kind === 'count') {
    value = n(v.n)
    note = v.of === null ? null : `of ${n(v.of)}`
  } else if (v.kind === 'score' && v.metric === 'accuracy') {
    value = `${n(v.right)}/${n(v.keys)}`
    note = `${pct(v.right, v.keys)} · against ${v.against}`
  } else if (v.kind === 'score') {
    value = two(v.v)
    note = v.metric === 'f1' ? 'F1' : v.metric
  } else {
    value = measureText(v.measure)
    note = v.measure.label
  }
  return (
    <div className="sr-stat" title={s.error ?? s.source}>
      <span className="sr-label">{s.label}</span>
      <span className="sr-mono sr-statvalue" data-none={v === null ? '' : undefined}>
        {value}
      </span>
      <span className="sr-small sr-muted">{s.error ?? note ?? s.source}</span>
    </div>
  )
}

function Bars({ c }: { c: Extract<CardView, { kind: 'bar' }> }) {
  const top = Math.max(1, ...c.bars.map((b) => b.n))
  return (
    <div className="sr-bars">
      {c.bars.map((b) => (
        <div key={b.label} className="sr-barrow">
          <span className="sr-clip" title={b.label}>
            {b.label === '' ? <span className="sr-muted">empty</span> : b.label}
          </span>
          <span className="sr-track">
            <span style={{ width: `${(b.n / top) * 100}%` }} />
          </span>
          <span className="sr-mono">{n(b.n)}</span>
        </div>
      ))}
      {c.rest.values === 0 ? null : (
        <div className="sr-small sr-muted">
          and {n(c.rest.values)} more values, {n(c.rest.n)} rows
        </div>
      )}
    </div>
  )
}

const METRIC_BARS = [
  ['precision', 'precision'],
  ['recall', 'recall'],
  ['f1', 'F1'],
] as const

function ScoreBars({ s }: { s: Score }) {
  return (
    <div className="sr-scorebars">
      {METRIC_BARS.map(([k, label]) => (
        <div key={k} className="sr-barrow" data-metric={k}>
          <span className="sr-muted">{label}</span>
          <span className="sr-track">
            <span style={{ width: `${(s[k] ?? 0) * 100}%` }} />
          </span>
          <span className="sr-mono">{two(s[k])}</span>
        </div>
      ))}
    </div>
  )
}

/**
 * Against a gold set with no positive label: accuracy as `right/total`, then one recall row per
 * label in the order the gold set names them, as the class-scores round settled it
 * (`.atelier/2026-10/stillroom-class-scores/2026-10-04-final/`). A label every key of which is
 * right stays listed, so the rows always add up to the accuracy above them.
 */
function ClassBars({ s, classes }: { s: Score; classes: readonly ClassScore[] }) {
  return (
    <>
      <div className="sr-accuracy">
        <span className="sr-label">accuracy</span>
        <span className="sr-mono">
          {n(s.right)}/{n(s.keys)}
        </span>
        <span className="sr-mono sr-muted">{pct(s.right, s.keys)}</span>
      </div>
      <div className="sr-scorebars sr-classbars">
        {classes.map((c) => (
          <div key={c.label} className="sr-barrow" data-metric="recall">
            <span className="sr-mono sr-clip" title={c.label}>
              {c.label === '' ? <span className="sr-muted">empty</span> : c.label}
            </span>
            <span className="sr-track">
              <span style={{ width: `${c.keys === 0 ? 0 : (c.right / c.keys) * 100}%` }} />
            </span>
            <span className="sr-mono">
              {n(c.right)}/{n(c.keys)} {pct(c.right, c.keys)}
            </span>
          </div>
        ))}
      </div>
    </>
  )
}

/** What a split's numbers are over: its keys, those no row has, and a split the gold set lacks. */
function scoreFoot(s: Score, unsplit: boolean): string {
  const missed = s.classes === null ? 'counted as not positive' : 'counted as wrong'
  return [
    ...(s.classes === null ? [] : ['recall per label']),
    `${n(s.keys)} labelled keys`,
    ...(s.missing === 0 ? [] : [`${n(s.missing)} with no row, ${missed}`]),
    ...(unsplit ? ['every label holdout (no split)'] : []),
  ].join(' · ')
}

/**
 * For each answer, split by split: precision, recall and F1 as a group of three bars, or
 * accuracy and recall per label when the gold set names no positive label.
 */
function Scores({ lines }: { lines: readonly ScoreLine[] }) {
  return (
    <div className="sr-scores">
      {lines.map((l, i) => (
        <section key={i} className="sr-scoreline">
          <div className="sr-scorehead">
            <b>{l.label}</b>
            <span className="sr-mono sr-muted sr-clip" title={l.source}>
              {l.source}
            </span>
          </div>
          {l.error !== null ? (
            <p className="sr-cardempty">{l.error}</p>
          ) : (
            l.scores.map((s) => (
              <div key={s.split} className="sr-scoresplit">
                {l.scores.length > 1 ? <span className="sr-label">{s.split}</span> : null}
                {s.classes === null ? <ScoreBars s={s} /> : <ClassBars s={s} classes={s.classes} />}
                <span className="sr-small sr-muted">{scoreFoot(s, l.unsplit)}</span>
              </div>
            ))
          )}
        </section>
      ))}
    </div>
  )
}

// ── the flow ───────────────────────────────────────────────────────────────────────

/** One row as a line of coloured JSON, the way the row drawer colours a nested value. */
function RowLine({ row }: { row: FlowStep['example'] }) {
  if (row === null) return null
  return <Coloured lines={jsonLines(JSON.stringify(row.row))} lang="json" />
}

/**
 * The method as walkdown's Rail simplified, laid across one grid: a column for each step and
 * a row for each part, so every part lines up across the steps and every example row's box
 * is one height. A rule runs from each number to the next.
 */
function Flow({ steps }: { steps: readonly FlowStep[] }) {
  const parts = ['marker', 'name', 'title', 'line', 'count', 'source', 'example'] as const
  const at = (i: number, part: (typeof parts)[number]) => ({
    gridColumn: i + 1,
    gridRow: parts.indexOf(part) + 1,
  })
  return (
    <div
      className="sr-flow"
      style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}
    >
      {steps.map((s, i) => {
        const last = i === steps.length - 1
        return (
          <Fragment key={i}>
            <div className="sr-flowmarker" style={at(i, 'marker')} data-end={last ? '' : undefined}>
              <span className="sr-mono">{i + 1}</span>
              {last ? null : <span className="sr-flowwire" />}
            </div>
            <div className="sr-flowcell sr-mono sr-muted" style={at(i, 'name')}>
              {s.name}
            </div>
            <div className="sr-flowcell sr-flowtitle" style={at(i, 'title')}>
              <Inline text={s.title} />
            </div>
            <div className="sr-flowcell sr-muted sr-small" style={at(i, 'line')}>
              {s.line === null ? null : <Inline text={s.line} />}
            </div>
            <div className="sr-flowcell sr-flowcount" style={at(i, 'count')}>
              {s.count === null ? null : (
                <>
                  <b className="sr-mono">{n(s.count.n)}</b>
                  <span className="sr-small sr-muted">{s.count.says}</span>
                </>
              )}
            </div>
            <div className="sr-flowcell sr-mono sr-flowsource" style={at(i, 'source')}>
              {s.error ?? (s.example === null ? null : `one row · ${s.example.source}`)}
            </div>
            <div className="sr-flowcell sr-flowrow" style={at(i, 'example')}>
              <RowLine row={s.example} />
            </div>
          </Fragment>
        )
      })}
    </div>
  )
}

// ── a table ────────────────────────────────────────────────────────────────────────

/**
 * The Exhibits grid without its row drawer, to the card's edges, scrolling both ways inside
 * the card with its line and key columns pinned; under it a footer on the sunk ground with the
 * row count, the lens, and the way to the exhibit on its take's Exhibits tab.
 */
function TableBody({ t }: { t: TableCard }) {
  const open = hrefOf({
    screen: 'bench',
    take: t.take,
    phase: null,
    exhibit: { name: t.exhibit, lens: t.lens?.id ?? null },
  })
  return (
    <div className="sr-cardtable">
      <DataGrid
        take={t.take}
        source={{ exhibit: t.exhibit }}
        lens={t.lens}
        describe={t.describe}
        gold={t.gold}
        opened={null}
        keyWidth="clamp(140px, 45cqi, 340px)"
      />
      <div className="sr-cardfoot">
        <span>
          {n(t.rows)} {t.rows === 1 ? 'row' : 'rows'}
          {t.lens === null ? null : <> · lens “{t.lens.name}”</>}
        </span>
        <a className="sr-link" href={open}>
          Open in Exhibits →
        </a>
      </div>
    </div>
  )
}

// ── a card ─────────────────────────────────────────────────────────────────────────

function bodyOf(c: CardView): ReactNode {
  switch (c.kind) {
    case 'stats':
      return (
        <div
          className="sr-stats"
          style={{ gridTemplateColumns: `repeat(${c.stats.length}, minmax(0, 1fr))` }}
        >
          {c.stats.map((s, i) => (
            <Stat key={i} s={s} />
          ))}
        </div>
      )
    case 'bar':
      return <Bars c={c} />
    case 'scores':
      return <Scores lines={c.lines} />
    case 'flow':
      return <Flow steps={c.steps} />
    case 'table':
      return c.table === null ? null : <TableBody t={c.table} />
    case 'code':
      return <Coloured lines={c.lines} lang="code" />
    case 'findings':
      return (
        <>
          <MarkPill mark={c.mark} />
          <FindingsList items={c.items} />
        </>
      )
    case 'text':
      return (
        <>
          <MarkPill mark={c.mark} />
          <Prose text={c.text} />
        </>
      )
    default:
      return c satisfies never
  }
}

function Card({ c }: { c: CardView }) {
  return (
    <section className="sr-card" data-kind={c.kind}>
      {c.title === null && c.source === null ? null : (
        <header className="sr-cardtitle">
          {c.title === null ? null : <b>{c.title}</b>}
          {c.source === null ? null : (
            <span className="sr-mono sr-clip" title={c.source}>
              {c.source}
            </span>
          )}
        </header>
      )}
      {c.error === null ? bodyOf(c) : <p className="sr-cardempty">{c.error}</p>}
    </section>
  )
}

/** The cards as masonry, in the agent's order. */
export function Cards({ cards }: { cards: readonly CardView[] }) {
  return (
    <div className="sr-cards">
      {cards.map((c, i) => (
        <div key={i} data-wide={c.wide ? '' : undefined}>
          <Card c={c} />
        </div>
      ))}
    </div>
  )
}

/** A take's Overview tab: its `overview.yaml`'s cards. */
export function OverviewTab({ take }: { take: TakeView }) {
  const { cards, error } = useCards(take.path)
  return (
    <div className="sr-overview">
      {error !== null ? (
        <p className="sr-gridnote sr-bad">Could not draw the overview: {error}</p>
      ) : cards === null ? (
        <p className="sr-gridnote sr-muted">…</p>
      ) : (
        <Cards cards={cards} />
      )}
    </div>
  )
}

/** Each phase's findings as a card of its own, after Results' own cards, in phase order. */
function phaseCards(x: ExperimentView): CardView[] {
  return x.phases.flatMap((p, i): CardView[] =>
    p.findings === null
      ? []
      : [
          {
            kind: 'findings',
            title: `${i + 1} · ${p.title}`,
            wide: false,
            source: p.kept === null ? `${p.id} · no kept take` : `${p.id}/kept → ${p.kept}`,
            error: null,
            items: p.findings.items,
            mark: p.findings.mark,
          },
        ],
  )
}

/** Whether the Board has a Results tab: a `results.yaml`, or any phase's findings. */
export const hasResults = (x: ExperimentView): boolean =>
  x.results || x.phases.some((p) => p.findings !== null)

/** The Board's Results tab: `results.yaml`'s cards, then each phase's findings. */
export function ResultsTab({ x }: { x: ExperimentView }) {
  const { cards, error } = useCards(null)
  if (error !== null) return <p className="sr-gridnote sr-bad">Could not draw Results: {error}</p>
  if (cards === null) return <p className="sr-gridnote sr-muted">…</p>
  return <Cards cards={[...cards, ...phaseCards(x)]} />
}
