import { messageOf } from '@tiniestfox/kit/errors'
import { Icon, type IconName } from '@tiniestfox/kit/ui/icons'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  statusOf,
  type ExperimentView,
  type PhaseView,
  type Run,
  type TakeView,
} from '../experiment/model.ts'
import { getOutput } from './api.ts'
import { HowTab } from './how.tsx'
import { InputsTab } from './inputs.tsx'
import { duration, readBy, runsNewestFirst, shortDate, sizeOf } from './lookups.ts'
import { Prose } from './marks.tsx'
import { hrefOf } from './route.ts'
import { KindChip, RunWord } from './stage.tsx'
import { deltasOf, ledgerOf, measureShare, measureText, stagesOf, type Stage } from './stages.ts'
import { ExhibitTable } from './table.tsx'

/*
 * The bench, as the bench-directions round settled it
 * (`.atelier/2026-10/stillroom-bench-directions/2026-10-02-final/`): the phases as a tab rail
 * under the header, then the open phase's takes as one table, then the open take's data on
 * the left, beside a sidebar of everything said about the take. No left sidebar: the round
 * found three columns too busy. The page is the window's height and each column scrolls on
 * its own, so the table and the take's details stay put while its rows scroll.
 */

const TABS = ['exhibits', 'inputs', 'how', 'log'] as const
type Tab = (typeof TABS)[number]
const TAB_NAMES: Record<Tab, string> = {
  exhibits: 'Exhibits',
  inputs: 'Inputs',
  how: 'How it works',
  log: 'Log',
}

/** What a phase's tab opens: the first row of its table, else the phase alone. */
const phaseHref = (s: Stage): string => {
  const first = ledgerOf(s).at(0)
  return hrefOf({
    screen: 'bench',
    take: first?.path ?? null,
    phase: first ? null : s.p.id,
  })
}

function PhaseRail({ stages, open }: { stages: readonly Stage[]; open: PhaseView }) {
  return (
    <nav className="sr-rail sr-phaserail" aria-label="Phases">
      {stages.map((s) => (
        <a
          key={s.p.id}
          className="sr-railtab"
          href={phaseHref(s)}
          aria-current={s.p.id === open.id}
          title={s.p.purpose ?? undefined}
        >
          <span className="sr-railname">
            <span className="sr-railno">{s.no}</span>
            {s.p.title}
          </span>
          {/* An empty line where a phase has no purpose, so every title sits at one height. */}
          <span className="sr-railpurpose" aria-hidden={s.p.purpose === null}>
            {s.p.purpose ?? '\u00a0'}
          </span>
        </a>
      ))}
    </nav>
  )
}

// ── the takes table ────────────────────────────────────────────────────────────────

/** The share beside a ratio; a percentage already is one, and a count has none. */
const shareOf = (t: TakeView): string | null => {
  if (t.measure?.type !== 'ratio') return null
  const s = measureShare(t.measure)
  return s === null ? null : `${(s * 100).toFixed(1)}%`
}

function TakesTable({ s, open }: { s: Stage; open: TakeView | null }) {
  const rows = ledgerOf(s)
  const deltas = deltasOf(s)
  if (rows.length === 0)
    return (
      <div className="sr-takesempty">
        Nothing has run in this phase yet. A take filed under it appears here.
      </div>
    )
  const unit = rows.find((t) => t.measure !== null)?.measure?.label
  // With no take of record a delta means something else, so its hover says what and why.
  const against =
    s.record === null
      ? `against the take below it: this phase has no take of record${s.p.noRecordBecause === null ? ' yet' : `, because ${s.p.noRecordBecause}`}`
      : 'against the take of record'
  return (
    // No headings: the id, label and date read as themselves, and the measure's unit and
    // the delta's meaning are on hover, as the round left them.
    <ol className="sr-takes">
      {rows.map((t, i) => {
        const record = t === s.record
        const share = shareOf(t)
        const delta = deltas[i] ?? '—'
        return (
          <li key={t.id} data-record={record} data-pinned={record && rows.length > 1}>
            <a
              className="sr-benchrow"
              href={hrefOf({ screen: 'bench', take: t.path, phase: null })}
              aria-current={t.path === open?.path}
            >
              <span className="sr-mono sr-takeid">
                {t.id}
                {record ? (
                  <span className="sr-recorddot" title="take of record">
                    ●
                  </span>
                ) : null}
              </span>
              {/* A take with a measure says its status ahead of its label: the id's 106px
                  column cannot hold "unfinished" beside the record's dot. */}
              <span className="sr-takelabel" title={t.label}>
                <span className="sr-takelabeltext">
                  {t.measure === null ? null : <RunWord t={t} />}
                  {t.measure === null || statusOf(t) === 'ok' ? null : ' '}
                  {t.label}
                </span>
                {/* Beside the measure, which is of a cut when the run was: a full take is
                    unmarked, so the mark reads as the exception it is. */}
                {t.kind === 'trial' || t.kind === 'labelled' ? <KindChip t={t} /> : null}
              </span>
              <span className="sr-mono sr-takemeasure" title={unit}>
                {t.measure === null ? (
                  statusOf(t) === 'ok' ? (
                    '—'
                  ) : (
                    <RunWord t={t} />
                  )
                ) : (
                  <>
                    {measureText(t.measure)}
                    {share === null ? null : <span className="sr-muted"> {share}</span>}
                  </>
                )}
              </span>
              <span
                className="sr-mono sr-muted sr-takedelta"
                title={
                  delta === 'baseline'
                    ? 'the take of record, which the others are compared with'
                    : `${t.measure !== null && measureShare(t.measure) !== null ? 'share points' : 'difference'} ${against}`
                }
              >
                {delta}
              </span>
              <span className="sr-muted sr-takewhen">{shortDate(t.created)}</span>
            </a>
          </li>
        )
      })}
    </ol>
  )
}

// ── the data column ────────────────────────────────────────────────────────────────

function RunLine({ run }: { run: Run }) {
  const exit = run.signal === null ? `exit ${run.exit ?? '—'}` : `ended by ${run.signal}`
  const commit = run.commit === null ? 'no commit' : run.commit.slice(0, 8)
  return (
    <div className="sr-runline">
      <code title={run.command}>$ {run.command}</code>
      <span style={{ whiteSpace: 'nowrap' }}>
        {run.kind}
        {run.cut === null ? '' : `, ${run.cut}`} · {commit} · {shortDate(run.started)} ·{' '}
        {duration(run)} ·{' '}
        <span className={run.finished === null ? 'sr-warn' : run.exit === 0 ? 'sr-ok' : 'sr-bad'}>
          {run.finished === null ? 'no finish recorded' : exit}
        </span>
      </span>
    </div>
  )
}

/** A run's stdout, as it was captured: plain preformatted text. */
function Output({ take, run }: { take: TakeView; run: Run }) {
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
    <div className="sr-output">
      <span className="sr-muted">stdout · run {run.n}</span>
      <pre className="sr-pre">
        {text === null ? '…' : text === '' ? '(nothing on stdout)' : text}
      </pre>
    </div>
  )
}

/** Log: the run line, a picker when there is more than one run, and the run's stdout. */
function Log({
  take,
  shown,
  onRun,
}: {
  take: TakeView
  shown: number | null
  onRun: (n: number) => void
}) {
  const latest = take.runs.at(-1)
  const run = take.runs.find((r) => r.n === shown) ?? latest
  if (run === undefined)
    return (
      <div className="sr-norecord" style={{ padding: '18px 20px', fontSize: 13 }}>
        This take has not run, so it has logged nothing yet.
      </div>
    )
  return (
    <div className="sr-pane">
      <RunLine run={run} />
      {take.runs.length > 1 ? (
        <div className="sr-runs">
          <span>runs</span>
          {take.runs.map((r) => (
            <button
              key={r.n}
              type="button"
              className={`sr-btn ${r.n === run.n ? '' : 'sr-link'}`}
              onClick={() => onRun(r.n)}
            >
              #{r.n} {r.kind} ·{' '}
              {r.finished === null ? 'no finish' : (r.signal ?? `exit ${r.exit ?? '—'}`)}
              {r === latest ? ' (latest)' : ''}
            </button>
          ))}
        </div>
      ) : null}
      {run !== latest ? (
        <span className="sr-warn" style={{ fontSize: 12 }}>
          The exhibits are the latest run’s, not run {run.n}’s.
        </span>
      ) : null}
      <Output take={take} run={run} />
    </div>
  )
}

function Exhibits({ take }: { take: TakeView }) {
  const tables = take.exhibits.filter((e) => e.format !== null)
  const others = take.exhibits.filter((e) => e.format === null)
  const [picked, setPicked] = useState<string | null>(null)
  const exhibit = tables.find((e) => e.name === picked) ?? tables.at(0)
  return (
    <div className="sr-pane">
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
    </div>
  )
}

function TakeTabs({
  take,
  tab,
  onTab,
  children,
}: {
  take: TakeView
  tab: Tab
  onTab: (t: Tab) => void
  children: ReactNode
}) {
  const counts: Partial<Record<Tab, number>> = {
    exhibits: take.exhibits.length,
    inputs: take.inputs.length,
  }
  return (
    <>
      <div className="sr-rail sr-takerail" role="tablist">
        {TABS.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            className="sr-railtab"
            aria-selected={tab === t}
            onClick={() => onTab(t)}
          >
            <span className="sr-railname">
              {TAB_NAMES[t]}
              {counts[t] === undefined ? null : <span className="sr-railcount">{counts[t]}</span>}
            </span>
          </button>
        ))}
      </div>
      <div className="sr-takebody">{children}</div>
    </>
  )
}

// ── the sidebar ────────────────────────────────────────────────────────────────────

const SECTIONS: readonly { id: string; name: string; icon: IconName }[] = [
  { id: 'verdict', name: 'Verdict', icon: 'check' },
  { id: 'intent', name: 'Intent', icon: 'claim' },
  { id: 'changed', name: 'Changed', icon: 'branch' },
  { id: 'runs', name: 'Runs', icon: 'loop' },
  { id: 'reads', name: 'Reads', icon: 'join' },
  { id: 'notes', name: 'Notes', icon: 'file' },
]

/** The sections a take has: every one but Notes, which is there only once one is written. */
const sectionsOf = (take: TakeView): typeof SECTIONS =>
  SECTIONS.filter((s) => s.id !== 'notes' || take.notes !== null)

function Section({ id, name, children }: { id: string; name: string; children: ReactNode }) {
  return (
    <section className="sr-sidesection" data-section={id}>
      <span className="sr-label">{name}</span>
      <div>{children}</div>
    </section>
  )
}

/**
 * Beside a read, why it may be out of date: its phase marks another take, or it changed after
 * the latest run read it. Only said: the page re-runs nothing. The full sentence is the title.
 */
function StaleMark({ take, read }: { take: TakeView; read: string }) {
  const stale = take.stale.filter((s) => s.read === read)
  if (stale.length === 0) return null
  return (
    <span className="sr-warn" title={stale.map((s) => s.says).join('\n')}>
      {' · '}
      {[...new Set(stale.map((s) => s.why))].join(' · ')}
    </span>
  )
}

const none = (text: string): ReactNode => <span className="sr-muted">{text}</span>

const benchLink = (path: string): ReactNode => (
  <a className="sr-link" href={hrefOf({ screen: 'bench', take: path, phase: null })}>
    {path}
  </a>
)

/** Newest first; each opens Log at that run. */
function SideRuns({ take, onRun }: { take: TakeView; onRun: (n: number) => void }) {
  if (take.runs.length === 0) return none('Not run yet.')
  return (
    <div className="sr-sideruns">
      {runsNewestFirst(take).map((r) => (
        <button
          key={r.n}
          type="button"
          className="sr-btn sr-siderun"
          title="Open in Log"
          onClick={() => onRun(r.n)}
        >
          <span>#{r.n}</span>
          <span className="sr-kind" data-k={r.kind} title={r.cut ?? undefined}>
            {r.kind}
          </span>
          <span className={r.finished === null ? 'sr-warn' : r.exit === 0 ? 'sr-ok' : 'sr-bad'}>
            {r.finished === null ? 'no finish' : (r.signal ?? `exit ${r.exit ?? '—'}`)}
          </span>
          <span className="sr-muted">{r.commit?.slice(0, 7) ?? 'no commit'}</span>
          <span className="sr-muted" style={{ marginLeft: 'auto' }}>
            {duration(r)}
          </span>
        </button>
      ))}
    </div>
  )
}

function SideReads({ x, take }: { x: ExperimentView; take: TakeView }) {
  const by = readBy(x, take)
  if (take.reads.length === 0 && by.length === 0) return none('Reads no other take.')
  return (
    <div className="sr-sidereads">
      {take.reads.map((r) => (
        <span key={r} className="sr-mono">
          {benchLink(r)}
          <StaleMark take={take} read={r} />
        </span>
      ))}
      {by.length > 0 ? (
        <span className="sr-muted">
          read by{' '}
          {by.map((t, i) => (
            <span key={t.path}>
              {i > 0 ? ', ' : null}
              {benchLink(t.path)}
            </span>
          ))}
        </span>
      ) : null}
    </div>
  )
}

function Details({
  x,
  take,
  start,
  onFold,
  onRun,
}: {
  x: ExperimentView
  take: TakeView
  /** The section to scroll to when it opens, from the folded rail. */
  start: string | null
  onFold: () => void
  onRun: (n: number) => void
}) {
  const [notesOpen, setNotesOpen] = useState(false)
  const box = useRef<HTMLElement>(null)
  useEffect(() => {
    if (start === null) return
    box.current?.querySelector(`[data-section="${start}"]`)?.scrollIntoView({ block: 'start' })
  }, [start])
  return (
    <aside className="sr-details" ref={box} aria-label="Details">
      <div className="sr-sidetitle">
        <b>Details</b>
        <span className="sr-muted">
          {take.kind === null ? 'not run' : `${take.kind} run`}
          {take.cut === null ? '' : ` · ${take.cut}`}
        </span>
        <button type="button" className="sr-btn sr-fold" title="Fold details" onClick={onFold}>
          <Icon name="fold" size={15} />
        </button>
      </div>
      <Section id="verdict" name="Verdict">
        {take.verdict === null ? (
          none(take.runs.length === 0 ? 'Not run yet.' : 'None written.')
        ) : (
          <Prose text={take.verdict} />
        )}
      </Section>
      <Section id="intent" name="Intent">
        {take.intent === null ? none('None written.') : <Prose text={take.intent} />}
      </Section>
      <Section id="changed" name="Changed">
        {take.changed ?? none('Nothing said.')}
      </Section>
      <Section id="runs" name={`Runs · ${take.runs.length}`}>
        <SideRuns take={take} onRun={onRun} />
      </Section>
      <Section id="reads" name="Reads">
        <SideReads x={x} take={take} />
      </Section>
      {take.notes === null ? null : (
        <Section id="notes" name="Notes">
          <div className={notesOpen ? undefined : 'sr-clamped'}>
            <Prose text={take.notes} />
          </div>
          <button type="button" className="sr-btn sr-link" onClick={() => setNotesOpen(!notesOpen)}>
            {notesOpen ? 'Less' : 'All of notes.md'}
          </button>
        </Section>
      )}
    </aside>
  )
}

/** The folded sidebar: one icon per section, each unfolding it at that section. */
function FoldedDetails({ take, onOpen }: { take: TakeView; onOpen: (at: string | null) => void }) {
  return (
    <aside className="sr-details sr-folded" aria-label="Details, folded">
      <button
        type="button"
        className="sr-btn sr-fold"
        title="Open details"
        onClick={() => onOpen(null)}
      >
        <Icon name="unfold" size={15} />
      </button>
      {sectionsOf(take).map((s) => (
        <button
          key={s.id}
          type="button"
          className="sr-btn sr-fold"
          title={s.name}
          onClick={() => onOpen(s.id)}
        >
          <Icon name={s.icon} size={15} />
        </button>
      ))}
    </aside>
  )
}

// ── the page ───────────────────────────────────────────────────────────────────────

/**
 * The open take's tab and the run Log shows. One owner, so that a run clicked in the sidebar
 * can open Log at it; tagged with the take, so that another take starts on Exhibits at its
 * latest run without remounting the table above, whose scroll a remount would lose.
 */
interface Opened {
  readonly path: string
  readonly tab: Tab
  readonly run: number | null
}

export function Bench({
  x,
  phase,
  take,
}: {
  x: ExperimentView
  phase: PhaseView
  /** `null` for a phase with no takes. */
  take: TakeView | null
}) {
  const stages = stagesOf(x)
  const s = stages.find((st) => st.p.id === phase.id)
  const [state, setState] = useState<Opened>({
    path: '',
    tab: 'exhibits',
    run: null,
  })
  const [folded, setFolded] = useState(false)
  const [start, setStart] = useState<string | null>(null)
  if (s === undefined) return null
  const opened: Opened =
    take !== null && state.path === take.path
      ? state
      : { path: take?.path ?? '', tab: 'exhibits', run: null }
  const set = (o: Partial<Opened>): void => setState({ ...opened, ...o })
  return (
    <div className="sr-bench" data-side={take === null ? 'none' : folded ? 'folded' : 'open'}>
      <PhaseRail stages={stages} open={phase} />
      <main className="sr-benchmain">
        <TakesTable s={s} open={take} />
        {take === null ? null : (
          <TakeTabs take={take} tab={opened.tab} onTab={(tab) => set({ tab })}>
            {opened.tab === 'exhibits' ? (
              <Exhibits key={take.path} take={take} />
            ) : opened.tab === 'inputs' ? (
              <InputsTab take={take} />
            ) : opened.tab === 'how' ? (
              <HowTab how={take.how} />
            ) : (
              <Log take={take} shown={opened.run} onRun={(run) => set({ run })} />
            )}
          </TakeTabs>
        )}
      </main>
      {take === null ? null : folded ? (
        <FoldedDetails
          take={take}
          onOpen={(at) => {
            setStart(at)
            setFolded(false)
          }}
        />
      ) : (
        <Details
          key={take.path}
          x={x}
          take={take}
          start={start}
          onFold={() => setFolded(true)}
          onRun={(run) => set({ tab: 'log', run })}
        />
      )}
    </div>
  )
}
