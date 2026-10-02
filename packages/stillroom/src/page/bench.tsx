import { messageOf } from '@tiniestfox/kit/errors'
import { useEffect, useState } from 'react'
import type { ExperimentView, Run, TakeView } from '../experiment/model.ts'
import { getOutput } from './api.ts'
import { Card, ScopeChip, StaleMark, StatusChip } from './card.tsx'
import { HowTab } from './how.tsx'
import { InputsTab } from './inputs.tsx'
import {
  duration,
  isRecord,
  phaseNo,
  phaseOf,
  readBy,
  recordOf,
  shortDate,
  sizeOf,
  tally,
  takeAt,
} from './lookups.ts'
import { Prose } from './marks.tsx'
import { ExhibitTable } from './table.tsx'

/*
 * The bench: one take. The board's cards in a sidebar for moving between takes — the open
 * take's phase lists every take, the others fold to their take of record — and one main
 * column: the take, its intent, verdict and notes with its reads and runs, then three tabs — How it
 * works, Inputs and Exhibits — each wanting the full width. Exhibits opens first: it is what
 * the take found. No right-hand pane: the round found a third column took too much room.
 */

function Sidebar({
  x,
  take,
  onOpen,
  onBoard,
}: {
  x: ExperimentView
  take: TakeView
  onOpen: (t: TakeView) => void
  onBoard: () => void
}) {
  return (
    <nav className="sr-side" aria-label="Phases and takes">
      <button
        type="button"
        className="sr-btn sr-muted"
        onClick={onBoard}
        style={{ fontSize: 12, padding: '0 0 6px' }}
      >
        ‹ the whole board
      </button>
      {x.phases.map((p) => {
        const here = p.id === take.phase
        const record = recordOf(p)
        const takes = here ? p.takes : record === undefined ? [] : [record]
        const folded = p.takes.length - takes.length
        return (
          <section key={p.id} className="sr-sidephase">
            <div className="sr-sidehead">
              <span className="sr-label" style={{ fontSize: 10 }}>
                P{phaseNo(x, p.id)}
              </span>
              <span className="sr-serif" style={{ fontSize: 14, lineHeight: 1.25 }}>
                {p.title}
              </span>
              <span />
              <span className="sr-muted" style={{ fontSize: 10.5 }}>
                {tally(p)}
                {folded > 0 ? ` · ${folded} folded` : ''}
              </span>
            </div>
            <div className="sr-stack">
              {takes.map((t) => (
                <Card key={t.id} x={x} take={t} current={t.path === take.path} onOpen={onOpen} />
              ))}
            </div>
          </section>
        )
      })}
    </nav>
  )
}

function RunLine({ run }: { run: Run }) {
  const exit = run.signal === null ? `exit ${run.exit ?? '—'}` : `ended by ${run.signal}`
  const commit = run.commit === null ? 'no commit' : run.commit.slice(0, 8)
  return (
    <div className="sr-runline">
      <code title={run.command}>$ {run.command}</code>
      <span style={{ whiteSpace: 'nowrap' }}>
        {commit} · {shortDate(run.started)} · {duration(run)} ·{' '}
        <span className={run.finished === null ? 'sr-warn' : run.exit === 0 ? 'sr-ok' : 'sr-bad'}>
          {run.finished === null ? 'no finish recorded' : exit}
        </span>
      </span>
    </div>
  )
}

/** A run's stdout, as it was captured: plain preformatted text. */
function Output({ take, run, open }: { take: TakeView; run: Run; open: boolean }) {
  const [text, setText] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    setText(null)
    getOutput(take.path, run.n).then(
      (t) => live && setText(t),
      (e: unknown) => live && setText(`could not read stdout: ${messageOf(e)}`),
    )
    return () => {
      live = false
    }
  }, [take.path, run.n])
  return (
    <details className="sr-output" open={open}>
      <summary>stdout · run {run.n}</summary>
      <pre className="sr-pre">
        {text === null ? '…' : text === '' ? '(nothing on stdout)' : text}
      </pre>
    </details>
  )
}

function Runs({ take }: { take: TakeView }) {
  const latest = take.runs.at(-1)
  const [shown, setShown] = useState<number | null>(null)
  const run = take.runs.find((r) => r.n === shown) ?? latest
  if (run === undefined) return <div className="sr-runline">not run yet</div>
  const tables = take.exhibits.some((e) => e.format !== null)
  return (
    <div style={{ display: 'grid', gap: 6 }}>
      <RunLine run={run} />
      {take.runs.length > 1 ? (
        <div className="sr-runs">
          <span>runs</span>
          {take.runs.map((r) => (
            <button
              key={r.n}
              type="button"
              className={`sr-btn ${r.n === run.n ? '' : 'sr-link'}`}
              onClick={() => setShown(r.n)}
            >
              #{r.n} {r.finished === null ? 'no finish' : (r.signal ?? `exit ${r.exit ?? '—'}`)}
              {r === latest ? ' (latest)' : ''}
            </button>
          ))}
        </div>
      ) : null}
      {run !== latest ? (
        <span className="sr-warn" style={{ fontSize: 12 }}>
          The exhibits below are the latest run’s, not run {run.n}’s.
        </span>
      ) : null}
      <Output take={take} run={run} open={!tables} />
    </div>
  )
}

function NoteBox({
  x,
  take,
  go,
}: {
  x: ExperimentView
  take: TakeView
  go: (path: string) => void
}) {
  const phase = phaseOf(x, take)
  const record = phase === undefined ? undefined : recordOf(phase)
  const by = isRecord(x, take) ? readBy(x, take) : []
  const label = (path: string): string => {
    const t = takeAt(x, path)
    return t === undefined ? path : `P${phaseNo(x, t.phase)} · ${t.label}`
  }
  return (
    <div className="sr-notebox">
      <div style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
        <span className="sr-label">Take</span>
        {phase !== undefined && phase.noRecordBecause !== null ? (
          <span className="sr-warn" style={{ fontSize: 12, marginLeft: 'auto' }}>
            this phase has no take of record, by decision
          </span>
        ) : record !== undefined && record.path !== take.path ? (
          <button
            type="button"
            className="sr-btn sr-muted"
            style={{ fontSize: 12, marginLeft: 'auto' }}
            onClick={() => go(record.path)}
          >
            take of record here:{' '}
            <span style={{ color: 'var(--tf-color-ink)' }}>● {record.label}</span>
          </button>
        ) : null}
      </div>
      <dl className="sr-intent">
        <dt className="sr-label">Intent</dt>
        <dd>
          {take.intent === null ? (
            <span className="sr-muted">None written.</span>
          ) : (
            <Prose text={take.intent} />
          )}
        </dd>
        <dt className="sr-label">Verdict</dt>
        <dd>
          {take.verdict === null ? (
            <span className="sr-muted">
              {take.runs.length === 0 ? 'Not run yet.' : 'None written.'}
            </span>
          ) : (
            <Prose text={take.verdict} />
          )}
        </dd>
      </dl>
      {take.notes === null ? null : <Prose text={take.notes} />}
      {take.reads.length > 0 || by.length > 0 ? (
        <span
          className="sr-muted"
          style={{ fontSize: 12, display: 'flex', gap: 6, flexWrap: 'wrap' }}
        >
          {take.reads.length > 0 ? 'reads' : null}
          {take.reads.map((r) => (
            <span key={r}>
              <button type="button" className="sr-btn sr-link" onClick={() => go(r)}>
                {label(r)}
              </button>{' '}
              <StaleMark take={take} read={r} />
            </span>
          ))}
          {by.length > 0 ? 'read by' : null}
          {by.map((t) => (
            <button
              key={t.path}
              type="button"
              className="sr-btn sr-link"
              onClick={() => go(t.path)}
            >
              {label(t.path)}
            </button>
          ))}
        </span>
      ) : null}
      <Runs key={take.path} take={take} />
    </div>
  )
}

function Exhibits({ take }: { take: TakeView }) {
  const tables = take.exhibits.filter((e) => e.format !== null)
  const others = take.exhibits.filter((e) => e.format === null)
  const [picked, setPicked] = useState<string | null>(null)
  const exhibit = tables.find((e) => e.name === picked) ?? tables.at(0)
  return (
    <>
      {tables.length > 1 ? (
        <div className="sr-files" role="tablist">
          {tables.map((e) => (
            <button
              key={e.name}
              type="button"
              role="tab"
              className="sr-file"
              aria-current={e.name === exhibit?.name}
              onClick={() => setPicked(e.name)}
            >
              ▦ {e.name}
            </button>
          ))}
        </div>
      ) : null}
      {exhibit === undefined ? (
        <div className="sr-norecord" style={{ padding: '18px 20px', fontSize: 13 }}>
          {take.runs.length === 0
            ? 'This take has not run, so it has filed nothing yet.'
            : 'This take filed no table. What it found is in its verdict, its notes and its stdout.'}
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 8 }}>
          <code className="sr-mono sr-muted" style={{ fontSize: 11.5 }}>
            {exhibit.name} · {exhibit.format} · {sizeOf(exhibit.size)}
          </code>
          <ExhibitTable key={`${take.path}/${exhibit.name}`} take={take} exhibit={exhibit} />
        </div>
      )}
      {others.length > 0 ? (
        <div className="sr-others">
          Other files: {others.map((e) => `${e.name} (${sizeOf(e.size)})`).join(' · ')}
        </div>
      ) : null}
    </>
  )
}

const TABS = ['how', 'inputs', 'exhibits'] as const
type Tab = (typeof TABS)[number]

function Tabs({ take }: { take: TakeView }) {
  const [tab, setTab] = useState<Tab>('exhibits')
  const names: Record<Tab, string> = {
    how: take.how === null ? 'How it works' : `How it works · ${take.how.form}`,
    inputs: `Inputs · ${take.inputs.length}`,
    exhibits: `Exhibits · ${take.exhibits.length}`,
  }
  return (
    <>
      <div className="sr-taketabs" role="tablist">
        {TABS.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            className="sr-tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
          >
            {names[t]}
          </button>
        ))}
      </div>
      {tab === 'how' ? (
        <HowTab how={take.how} />
      ) : tab === 'inputs' ? (
        <InputsTab take={take} />
      ) : (
        <div className="sr-pane">
          <Exhibits take={take} />
        </div>
      )}
    </>
  )
}

export function Bench({
  x,
  take,
  go,
  onBoard,
}: {
  x: ExperimentView
  take: TakeView
  go: (path: string) => void
  onBoard: () => void
}) {
  const phase = phaseOf(x, take)
  return (
    <div className="sr-bench">
      <Sidebar x={x} take={take} onOpen={(t) => go(t.path)} onBoard={onBoard} />
      <main className="sr-main">
        <div style={{ display: 'grid', gap: 6 }}>
          <span className="sr-label">
            Phase {phaseNo(x, take.phase)} · {phase?.title}
          </span>
          <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
            <span className="sr-serif" style={{ fontSize: 22, lineHeight: 1.25 }}>
              {take.label}
            </span>
            {isRecord(x, take) ? (
              <span className="sr-chip" data-k="record">
                ● take of record
              </span>
            ) : null}
            <ScopeChip take={take} />
            <StatusChip take={take} />
            <span className="sr-muted" style={{ fontSize: 12, marginLeft: 'auto' }}>
              {shortDate(take.created)}
              {take.scopeNote === null ? '' : ` · ${take.scopeNote}`}
            </span>
          </div>
        </div>
        <NoteBox x={x} take={take} go={go} />
        <Tabs key={take.path} take={take} />
      </main>
    </div>
  )
}
