import { messageOf } from '@tiniestfox/kit/errors'
import { Icon } from '@tiniestfox/kit/ui/icons'
import { Pill, Tag } from '@tiniestfox/kit/ui/marks'
import { useEffect, useState, type ReactNode } from 'react'
import {
  isMs,
  type CardView,
  type ClassScore,
  type ExperimentView,
  type Findings,
  type Score,
  type ScoreLine,
  type StatView,
  type TableCard,
  type TakeView,
  type TextMark,
} from '../experiment/model.ts'
import { getOverview, getResults } from './api.ts'
import { Flow } from './flow.tsx'
import { Inline, Prose } from './marks.tsx'
import { Coloured, DataGrid, n, num, pct, StageTag } from './parts.tsx'
import { hrefOf } from './route.ts'
import { measureText, msText } from './stages.ts'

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
  if (items.length === 0) return null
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

/**
 * A stage's unknowns under its findings, as the new-cards round settled them
 * (`.atelier/2026-10/stillroom-new-cards/2026-10-04-final/`): below a dashed rule, a `Still
 * unknown` label with the mark the agent's text carries once overtaken, then each line muted
 * behind a faint `?` where a finding has its bullet, so an open question never reads as a
 * finding. A stage with unknowns and no findings draws only these.
 */
function UnknownsList({ u, alone }: { u: Findings; alone: boolean }) {
  return (
    <div className="sr-unknowns" data-alone={alone ? '' : undefined}>
      <div className="sr-unknownshead">
        <span className="sr-label">Still unknown</span>
        <MarkPill mark={u.mark} />
      </div>
      <ul>
        {u.items.map((f, i) => (
          <li key={i}>
            <span className="sr-mono" aria-hidden="true">
              ?
            </span>
            <span>
              <Inline text={f} />
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

// ── numbers ────────────────────────────────────────────────────────────────────────

const two = (v: number | null): string => (v === null ? '—' : v.toFixed(2))

/** A column's figure: milliseconds as a time, anything else as its number. */
const figure = (v: number, column: string): string => (isMs(column) ? msText(v) : num(v))

/**
 * A stat, as the overview round drew it and the new-cards round extended it: a column summed
 * up reads as its figure with its unit, then what it is of, `ms · median · calls.jsonl`, and
 * the lens it was taken through as a tag after it.
 */
function Stat({ s }: { s: StatView }) {
  const v = s.value
  let value: string
  let note: string | null = null
  let lens: string | null = null
  if (v === null) value = '—'
  else if (v.kind === 'summary') {
    value = v.v === null ? '—' : figure(v.v, v.column)
    note = `${v.column} · ${v.as} · ${v.of}`
    lens = v.lens
  } else if (v.kind === 'count') {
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
      <span
        className="sr-mono sr-statvalue"
        data-none={v === null || (v.kind === 'summary' && v.v === null) ? '' : undefined}
      >
        {value}
      </span>
      <span className="sr-small sr-muted">
        {s.error ?? note ?? s.source}
        {s.error === null && lens !== null ? <Tag>{lens}</Tag> : null}
      </span>
    </div>
  )
}

/**
 * Rows counted by a column's value, or a column summed up by it, which the new-cards round drew
 * as the same bars with the figure in the column's unit and a footer saying what was summed:
 * `sum of total_ms by page · 58.4 s over 10 rows`.
 */
function Bars({ c }: { c: Extract<CardView, { kind: 'bar' }> }) {
  const sum = c.summary
  const say = (v: number): string => (sum === null ? n(v) : figure(v, sum.column))
  const top = Math.max(sum === null ? 1 : 0, ...c.bars.map((b) => b.n))
  return (
    <div className="sr-bars">
      {c.bars.map((b) => (
        <div key={b.label} className="sr-barrow">
          <span className="sr-clip" title={b.label}>
            {b.label === '' ? <span className="sr-muted">empty</span> : b.label}
          </span>
          <span className="sr-track">
            <span style={{ width: `${top <= 0 ? 0 : (Math.max(0, b.n) / top) * 100}%` }} />
          </span>
          <span className="sr-mono">{say(b.n)}</span>
        </div>
      ))}
      {c.rest.values === 0 ? null : (
        <div className="sr-small sr-muted">
          and {n(c.rest.values)} more values,{' '}
          {sum === null ? `${n(c.rest.n)} rows` : `${sum.as} ${say(c.rest.n)}`}
        </div>
      )}
      {sum === null ? null : (
        <div className="sr-small sr-muted">
          {sum.as} of {sum.column} by {sum.by}
          {sum.all === null ? '' : ` · ${say(sum.all)}`} over {n(sum.rows)}{' '}
          {sum.rows === 1 ? 'row' : 'rows'}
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
    stage: null,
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
        columns={t.columns}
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
      return <Flow steps={c.steps} hops={c.hops} paths={c.paths} />
    case 'table':
      return c.table === null ? null : <TableBody t={c.table} />
    case 'code':
      return <Coloured lines={c.lines} lang="code" />
    case 'findings':
      return (
        <>
          {c.items.length === 0 ? null : <MarkPill mark={c.mark} />}
          <FindingsList items={c.items} />
          {c.unknowns === null ? null : (
            <UnknownsList u={c.unknowns} alone={c.items.length === 0} />
          )}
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
          {c.kind === 'findings' && c.stage !== null ? <StageTag id={c.stage} /> : null}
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

/**
 * Each stage's findings and unknowns as a card of its own, after Results' own cards, in stage
 * order.
 */
function stageCards(x: ExperimentView): CardView[] {
  return x.stages.flatMap((p, i): CardView[] =>
    p.findings === null && p.unknowns === null
      ? []
      : [
          {
            kind: 'findings',
            title: `${i + 1} · ${p.title}`,
            wide: false,
            source: p.kept === null ? `${p.id} · no kept take` : `${p.id}/kept → ${p.kept}`,
            error: null,
            items: p.findings?.items ?? [],
            mark: p.findings?.mark ?? { state: 'current', why: null },
            unknowns: p.unknowns,
            stage: p.id,
          },
        ],
  )
}

/** Whether the Board has a Results tab: a `results.yaml`, or any stage's findings or unknowns. */
export const hasResults = (x: ExperimentView): boolean =>
  x.results || x.stages.some((p) => p.findings !== null || p.unknowns !== null)

/** The Board's Results tab: `results.yaml`'s cards, then each stage's findings and unknowns. */
export function ResultsTab({ x }: { x: ExperimentView }) {
  const { cards, error } = useCards(null)
  if (error !== null) return <p className="sr-gridnote sr-bad">Could not draw Results: {error}</p>
  if (cards === null) return <p className="sr-gridnote sr-muted">…</p>
  return <Cards cards={[...cards, ...stageCards(x)]} />
}
