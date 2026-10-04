import { Icon, type IconName } from '@tiniestfox/kit/ui/icons'
import { TabStrip } from '@tiniestfox/kit/ui/tabs'
import { useTooltip, type TipAnchor, type TipContent } from '@tiniestfox/kit/ui/tooltip'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { ExperimentView, PhaseView, TakeView } from '../experiment/model.ts'
import { ExhibitsTab, OpenedRowSide, type ExhibitRow } from './exhibits.tsx'
import { LogTab } from './log.tsx'
import { duration, readBy, runsNewestFirst, shortDate } from './lookups.ts'
import { Prose } from './marks.tsx'
import { hrefOf } from './route.ts'
import { RunWord } from './stage.tsx'
import { MethodTab } from './method.tsx'
import {
  bandOf,
  deltaOf,
  ledgerOf,
  measureBar,
  measureShare,
  measureText,
  noneKeptText,
  shareText,
  stagesOf,
  type Stage,
} from './stages.ts'

/*
 * The bench, as the bench-directions round settled it
 * (`.atelier/2026-10/stillroom-bench-directions/2026-10-02-final/`) and the takes round moved
 * its takes: the phases as a tab rail under the header, then the open phase's takes as a band
 * of cards across the full width, then the open take's data on the left, beside a sidebar of
 * everything said about the take. No left sidebar: the round found three columns too busy.
 * The page is the window's height and never scrolls: only the open take tab's body and the
 * sidebar do, so the rail, the band and the tabs stay put.
 */

/** What a phase's tab opens: its kept take, else its newest take, else the phase alone. */
const phaseHref = (s: Stage): string => {
  const first = ledgerOf(s).at(0)
  return hrefOf({
    screen: 'bench',
    take: first?.path ?? null,
    phase: first ? null : s.p.id,
  })
}

/** A share or a score as a short bar, under a phase tab's measure or a card's, at true scale. */
function MeasureBar({ v }: { v: number }) {
  return (
    <span className="sr-cardbar" aria-hidden="true">
      <span style={{ width: `${Math.max(2, Math.min(100, v * 100))}%` }} />
    </span>
  )
}

/*
 * The phase rail, as the phase-rail round settled it
 * (`.atelier/2026-10/stillroom-phase-rail/2026-10-03-final/`): each phase a fixed 240px tab
 * of three lines, laid out like a take card, so the rail reads as the experiment's summary.
 * The step and title, then the kept take's measure name, then its measure as the card
 * writes it. The name is said once here, so the cards below leave it out. The purpose is the
 * tooltip. Tabs never shrink: the rail scrolls sideways inside itself, and the open tab is
 * sticky at both edges and scrolled into view, so it never leaves the window.
 */
function PhaseTab({ s, open, tip }: { s: Stage; open: boolean; tip: TipAnchor }) {
  const m = s.kept?.measure ?? null
  const share = m === null ? null : measureShare(m)
  const bar = m === null ? null : measureBar(m)
  return (
    <a {...tip} className="sr-phasetab" href={phaseHref(s)} aria-current={open}>
      <span className="sr-phasetop">
        <span className="sr-mono sr-phaseno">{s.no}</span>
        <span className="sr-phasetitle">{s.p.title}</span>
      </span>
      {/* Blank rather than absent, so every tab is one height and its lines sit level. */}
      <span className="sr-phasename">{m === null ? '\u00a0' : m.label}</span>
      <span className="sr-phasemeasure">
        {s.kept === null ? (
          <span className="sr-phasenone">{noneKeptText(s)}</span>
        ) : m === null ? null : (
          <>
            <span className="sr-mono sr-phasevalue">{measureText(m, true)}</span>
            {share === null ? null : <span className="sr-mono">{shareText(share)}</span>}
            {bar === null ? null : <MeasureBar v={bar} />}
          </>
        )}
      </span>
    </a>
  )
}

/**
 * A phase's purpose, then which run its kept take stands on, so a phase whose kept take
 * is only a trial reads as one without opening it.
 */
function phaseTipOf(s: Stage): TipContent {
  const r = s.kept
  return {
    title: s.p.title,
    body: (
      <span className="sr-cardtip">
        {s.p.purpose === null ? null : <span>{s.p.purpose}</span>}
        <span className="sr-mono sr-muted">
          {r === null
            ? 'no kept take'
            : r.kind === null
              ? `kept take ${r.id}, not run`
              : `kept take ${r.id}, ${r.kind} run${r.cut === null ? '' : ` on ${r.cut}`}`}
        </span>
      </span>
    ),
  }
}

function PhaseRail({ stages, open }: { stages: readonly Stage[]; open: PhaseView }) {
  const rail = useRef<HTMLElement>(null)
  const { anchor, tooltip } = useTooltip()
  // Sticky keeps the open tab at an edge, but scrolling it into view puts it in its own place.
  useLayoutEffect(() => {
    rail.current
      ?.querySelector("[aria-current='true']")
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [open.id])
  return (
    <nav className="sr-phaserail" ref={rail} aria-label="Phases">
      {stages.map((s) => (
        <PhaseTab
          key={s.p.id}
          s={s}
          open={s.p.id === open.id}
          tip={anchor(s.p.id, phaseTipOf(s))}
        />
      ))}
      {tooltip}
    </nav>
  )
}

// ── the take cards ─────────────────────────────────────────────────────────────────

/*
 * A phase's takes as a band of cards, as the takes round settled it
 * (`.atelier/2026-10/stillroom-takes/2026-10-03-final/`): oldest on the left, each a fixed
 * cell with its id and date, then the measure drawn by its kind; the phase rail above names
 * the measure, as the phase-rail round moved it. The band is one fixed height and scrolls
 * sideways inside itself, so the page never does. A take's words are not on its card:
 * intent, then verdict, are its tooltip.
 */

function TakeCard({
  t,
  kept,
  open,
  tip,
}: {
  t: TakeView
  /** The phase's kept take, which every other card's delta is against. */
  kept: TakeView | null
  open: boolean
  tip: TipAnchor
}) {
  const m = t.measure
  const share = m === null ? null : measureShare(m)
  const bar = m === null ? null : measureBar(m)
  const delta = t === kept || kept === null ? null : deltaOf(m, kept.measure)
  const tone =
    delta === null || !delta.better || delta.sign === 0
      ? 'sr-muted'
      : delta.sign > 0
        ? 'sr-ok'
        : 'sr-bad'
  return (
    <a
      {...tip}
      className="sr-takecard"
      href={hrefOf({ screen: 'bench', take: t.path, phase: null })}
      aria-current={open}
    >
      <span className="sr-cardhead">
        <span className="sr-mono sr-cardid">{t.id}</span>
        {t === kept ? <span className="sr-keptdot">●</span> : null}
        <RunWord t={t} />
        <span className="sr-cardwhen">{shortDate(t.created)}</span>
      </span>
      {/* No measure leaves the card's lower line empty rather than dashed: the id carries it. */}
      {m === null ? null : (
        <span className="sr-cardmeasure" data-kind={m.kind}>
          <span className="sr-mono sr-cardvalue">{measureText(m, true)}</span>
          {share === null ? null : <span className="sr-mono">{shareText(share)}</span>}
          {bar === null ? null : <MeasureBar v={bar} />}
          <span className={`sr-mono sr-carddelta ${tone}`}>{delta?.text ?? ''}</span>
        </span>
      )}
    </a>
  )
}

/**
 * Intent or verdict as one line of plain words. Only emphasis and code marks go: `plainOf`
 * also takes out underscores, which here are mostly inside names such as thin_wrapper.
 */
const tipText = (md: string): string => md.replaceAll(/[*`]+/g, '').replaceAll(/\s+/g, ' ').trim()

/**
 * What a card leaves out: intent, then verdict, the latest run's kind, and the full measure where
 * the card cut it.
 */
function tipOf(t: TakeView, kept: boolean): TipContent {
  const m = t.measure
  const cut = m !== null && measureText(m) !== measureText(m, true)
  return {
    title: `${t.id}${kept ? ' · kept take' : ''}`,
    body: (
      <span className="sr-cardtip">
        <span>{t.intent === null ? 'No intent written.' : tipText(t.intent)}</span>
        {t.verdict === null ? null : <span className="sr-muted">{tipText(t.verdict)}</span>}
        {/* The card leaves the kind out for room, so a trial's measure is said here. */}
        {t.kind === null ? null : (
          <span className="sr-mono sr-muted">
            {t.cut === null ? `${t.kind} run` : `${t.kind} run on ${t.cut}`}
          </span>
        )}
        {m === null || !cut ? null : (
          <span className="sr-mono sr-muted">
            {measureText(m)} {m.label}
          </span>
        )}
      </span>
    ),
  }
}

function TakeCards({ s, open }: { s: Stage; open: TakeView | null }) {
  const takes = bandOf(s)
  const band = useRef<HTMLDivElement>(null)
  const { anchor, tooltip } = useTooltip()
  // Newest is on the right, so the band opens at its end, and again on each phase.
  useLayoutEffect(() => {
    const el = band.current
    if (el !== null) el.scrollLeft = el.scrollWidth
  }, [s.p.id, takes.length])
  if (takes.length === 0)
    return (
      <div className="sr-takecards sr-takesempty">
        Nothing has run in this phase yet. A take filed under it appears here.
      </div>
    )
  return (
    <nav className="sr-takecards" ref={band} aria-label="Takes">
      {takes.map((t) => (
        <TakeCard
          key={t.id}
          t={t}
          kept={s.kept}
          open={t.path === open?.path}
          tip={anchor(t.path, tipOf(t, t === s.kept))}
        />
      ))}
      {tooltip}
    </nav>
  )
}

// ── the take's tabs ────────────────────────────────────────────────────────────────

/*
 * The take tabs, as the take-tab rounds settled them: Exhibits, Method and Log, the open one
 * marked by an accent line on top. Each tab is the rest of the column's height and scrolls
 * only inside itself, so the page never does.
 */
const TABS = ['exhibits', 'method', 'log'] as const
type Tab = (typeof TABS)[number]
const TAB_NAMES: Record<Tab, string> = { exhibits: 'Exhibits', method: 'Method', log: 'Log' }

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
    method: take.files.length,
    log: take.runs.length,
  }
  return (
    <>
      <TabStrip
        label="The take"
        className="sr-taketabs"
        controls="take-tab"
        selected={tab}
        onSelect={(t) => onTab(TABS.find((x) => x === t) ?? 'exhibits')}
        items={TABS.map((t) => ({ id: t, label: TAB_NAMES[t], count: counts[t] }))}
      />
      <div className="sr-takebody" id="take-tab" role="tabpanel">
        {children}
      </div>
    </>
  )
}

// ── the sidebar ────────────────────────────────────────────────────────────────────

// Intent first: what the take tries is what its verdict answers.
const SECTIONS: readonly { id: string; name: string; icon: IconName }[] = [
  { id: 'intent', name: 'Intent', icon: 'claim' },
  { id: 'verdict', name: 'Verdict', icon: 'check' },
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
      <Section id="intent" name="Intent">
        {take.intent === null ? none('None written.') : <Prose text={take.intent} />}
      </Section>
      <Section id="verdict" name="Verdict">
        {take.verdict === null ? (
          none(take.runs.length === 0 ? 'Not run yet.' : 'None written.')
        ) : (
          <Prose text={take.verdict} />
        )}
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

/*
 * Whether Details is folded is the person's preference, kept in their browser rather than in
 * the experiment: the page only reads the folder, and one person's layout is not something
 * the agent filed. `open` serves each experiment on its own port, so each keeps its own.
 */
const FOLDED_KEY = 'stillroom:details-folded'

const loadFolded = (): boolean => {
  try {
    return localStorage.getItem(FOLDED_KEY) === 'true'
  } catch {
    // Storage refused, as in some private windows: Details starts open, as it always did.
    return false
  }
}

const storeFolded = (folded: boolean): void => {
  try {
    localStorage.setItem(FOLDED_KEY, String(folded))
  } catch {
    // Folding still works; it just will not survive a reload.
  }
}

/**
 * The open take's tab, the run Log shows and the exhibit row that is open. One owner, so that
 * a run clicked in the sidebar can open Log at it and an opened row can take the sidebar's
 * place; tagged with the take, so that another take starts on Exhibits at its latest run
 * without remounting the band above, whose scroll a remount would lose.
 */
interface Opened {
  readonly path: string
  readonly tab: Tab
  readonly run: number | null
  readonly row: ExhibitRow | null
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
  const [state, setState] = useState<Opened>({ path: '', tab: 'exhibits', run: null, row: null })
  const [folded, setFoldedState] = useState(loadFolded)
  const setFolded = (f: boolean): void => {
    setFoldedState(f)
    storeFolded(f)
  }
  const [start, setStart] = useState<string | null>(null)
  if (s === undefined) return null
  const opened: Opened =
    take !== null && state.path === take.path
      ? state
      : { path: take?.path ?? '', tab: 'exhibits', run: null, row: null }
  const set = (o: Partial<Opened>): void => setState({ ...opened, ...o })
  return (
    // An opened row takes the full sidebar whether Details is folded or not, and closing it
    // gives the place back to Details as the person left it.
    <div
      className="sr-bench"
      data-side={take === null ? 'none' : folded && opened.row === null ? 'folded' : 'open'}
    >
      <PhaseRail stages={stages} open={phase} />
      <TakeCards s={s} open={take} />
      <main className="sr-benchmain">
        {take === null ? null : (
          <TakeTabs take={take} tab={opened.tab} onTab={(tab) => set({ tab, row: null })}>
            {opened.tab === 'exhibits' ? (
              <ExhibitsTab
                key={take.path}
                take={take}
                opened={opened.row}
                onOpen={(row) => set({ row })}
              />
            ) : opened.tab === 'method' ? (
              <MethodTab key={take.path} take={take} />
            ) : (
              <LogTab
                experiment={x.name}
                take={take}
                shown={opened.run}
                onRun={(run) => set({ run })}
              />
            )}
          </TakeTabs>
        )}
      </main>
      {take === null ? null : opened.row !== null ? (
        <OpenedRowSide take={take} opened={opened.row} onClose={() => set({ row: null })} />
      ) : folded ? (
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
          onRun={(run) => set({ tab: 'log', run, row: null })}
        />
      )}
    </div>
  )
}
