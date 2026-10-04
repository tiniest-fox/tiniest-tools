import { TabStrip } from '@tiniestfox/kit/ui/tabs'
import { useTooltip, type TipAnchor, type TipContent } from '@tiniestfox/kit/ui/tooltip'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { ExperimentView, PhaseView, TakeView } from '../experiment/model.ts'
import { ExhibitsTab, OpenedRowSide, type ExhibitRow } from './exhibits.tsx'
import { LogTab } from './log.tsx'
import { readBy, shortDate } from './lookups.ts'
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
 * of cards across the full width, then the open take's tabs across the full width, with a
 * panel beside them only while an exhibit row is open. The page is the window's height and
 * never scrolls: only the open take tab's body and that panel do, so the rail, the band and
 * the tabs stay put.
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
 * The take tabs, as the take-tab rounds settled them, with Notes after them: what was said
 * about the take, which took the place of a sidebar once the run tabs and the card tooltips
 * showed the rest of it. The open one is marked by an accent line on top. Each tab is the
 * rest of the page's height and scrolls only inside itself, so the page never does.
 */
const TABS = ['exhibits', 'method', 'log', 'notes'] as const
type Tab = (typeof TABS)[number]
const TAB_NAMES: Record<Tab, string> = {
  exhibits: 'Exhibits',
  method: 'Method',
  log: 'Log',
  notes: 'Notes',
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

/**
 * The tables the take reads from other takes, and the takes that read it, for the top of
 * Method: what the take's own files are run against.
 */
function Reads({ x, take }: { x: ExperimentView; take: TakeView }) {
  const by = readBy(x, take)
  return (
    <div className="sr-readsbar">
      <span className="sr-label">Reads</span>
      {take.reads.length === 0 ? none('no other take') : null}
      {take.reads.map((r) => (
        <span key={r} className="sr-mono">
          {benchLink(r)}
          <StaleMark take={take} read={r} />
        </span>
      ))}
      {by.length > 0 ? (
        <span className="sr-muted sr-readby">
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

/** Notes: what the take tries, what its latest run showed, then notes.md in full. */
function NotesTab({ take }: { take: TakeView }) {
  return (
    <div className="sr-notestab">
      <section className="sr-notessection">
        <span className="sr-label">Intent</span>
        {take.intent === null ? none('None written.') : <Prose text={take.intent} />}
      </section>
      <section className="sr-notessection">
        <span className="sr-label">
          Verdict
          {take.kind === null ? null : (
            <span className="sr-muted">
              {' '}
              · {take.kind} run{take.cut === null ? '' : ` on ${take.cut}`}
            </span>
          )}
        </span>
        {take.verdict === null ? (
          none(take.runs.length === 0 ? 'Not run yet.' : 'None written.')
        ) : (
          <Prose text={take.verdict} />
        )}
      </section>
      <section className="sr-notessection">
        <span className="sr-label">notes.md</span>
        {take.notes === null ? none('None written.') : <Prose text={take.notes} />}
      </section>
    </div>
  )
}

// ── the page ───────────────────────────────────────────────────────────────────────

/**
 * The open take's tab, the run Log shows and the exhibit row that is open. One owner, so that
 * an opened row can open a panel beside the tabs; tagged with the take, so that another take starts on Exhibits at its latest run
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
  if (s === undefined) return null
  const opened: Opened =
    take !== null && state.path === take.path
      ? state
      : { path: take?.path ?? '', tab: 'exhibits', run: null, row: null }
  const set = (o: Partial<Opened>): void => setState({ ...opened, ...o })
  return (
    // The tabs take the full width until a row opens beside them.
    <div className="sr-bench" data-side={take === null || opened.row === null ? 'none' : 'row'}>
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
              <MethodTab key={take.path} take={take} reads={<Reads x={x} take={take} />} />
            ) : opened.tab === 'notes' ? (
              <NotesTab take={take} />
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
      {take === null || opened.row === null ? null : (
        <OpenedRowSide take={take} opened={opened.row} onClose={() => set({ row: null })} />
      )}
    </div>
  )
}
