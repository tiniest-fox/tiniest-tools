import { TabStrip } from '@tiniestfox/kit/ui/tabs'
import { useTooltip, type TipAnchor, type TipContent } from '@tiniestfox/kit/ui/tooltip'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  statusOf,
  type ExperimentView,
  type StageView,
  type TakeView,
} from '../experiment/model.ts'
import { OverviewTab } from './cards.tsx'
import { ExhibitsTab, type ExhibitRow } from './exhibits.tsx'
import { LogTab } from './log.tsx'
import { shortDate } from './lookups.ts'
import { Prose } from './marks.tsx'
import { hrefOf, type ExhibitAt } from './route.ts'
import { MethodTab } from './method.tsx'
import { StageTag } from './parts.tsx'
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
  timeSpanOf,
  type StageState,
  type TimeSpan,
} from './stages.ts'

/*
 * The bench, as the bench-directions round settled it
 * (`.atelier/2026-10/stillroom-bench-directions/2026-10-02-final/`) and the takes round moved
 * its takes: the stages as a tab rail under the header, then the open stage's takes as a band
 * of cards across the full width, then the open take's tabs across the full width. The page is
 * the window's height and never scrolls: only the open take tab's body does, so the rail, the band and
 * the tabs stay put.
 */

/**
 * What a stage's tab opens: its kept take, else its newest take, else the stage alone; on the
 * take's Overview when it has one, so a stage opens on its kept take's Overview.
 */
const stageHref = (s: StageState): string => {
  const first = ledgerOf(s).at(0)
  return hrefOf({
    screen: 'bench',
    take: first?.path ?? null,
    stage: first ? null : s.p.id,
  })
}

/**
 * A share or a score as a short bar, under a stage tab's measure or a card's, at true scale;
 * a time against the stage's slowest.
 */
function MeasureBar({ v }: { v: number }) {
  return (
    <span className="sr-cardbar" aria-hidden="true">
      <span style={{ width: `${Math.max(2, Math.min(100, v * 100))}%` }} />
    </span>
  )
}

/*
 * The stage rail, as the phase-rail round settled it
 * (`.atelier/2026-10/stillroom-phase-rail/2026-10-03-final/`): each stage a fixed 240px tab
 * of three lines, laid out like a take card, so the rail reads as the experiment's summary.
 * The step and title, then the kept take's measure name, then its measure as the card
 * writes it. The name is said once here, so the cards below leave it out. The purpose is the
 * tooltip. Tabs never shrink: the rail scrolls sideways inside itself, and the open tab is
 * sticky at both edges and scrolled into view, so it never leaves the window. A time has no
 * ratio here, as the time-ratio round settled it
 * (`.atelier/2026-10/stillroom-time-ratio/2026-10-04-final/`): the kept take is what the
 * cards' ratios are against, so it has nothing to be against itself.
 */
function StageTab({ s, open, tip }: { s: StageState; open: boolean; tip: TipAnchor }) {
  const m = s.kept?.measure ?? null
  const share = m === null ? null : measureShare(m)
  const bar = m === null ? null : measureBar(m, timeSpanOf(s.p.takes))
  return (
    <a {...tip} className="sr-stagetab" href={stageHref(s)} aria-current={open}>
      <span className="sr-stagetop">
        <span className="sr-mono sr-stageno">{s.no}</span>
        <span className="sr-stagetitle">{s.p.title}</span>
        <StageTag id={s.p.id} />
      </span>
      {/* Blank rather than absent, so every tab is one height and its lines sit level. */}
      <span className="sr-stagename">{m === null ? '\u00a0' : m.label}</span>
      <span className="sr-stagemeasure">
        {s.kept === null ? (
          <span className="sr-stagenone">{noneKeptText(s)}</span>
        ) : m === null ? null : (
          <>
            <span className="sr-mono sr-stagevalue">{measureText(m, true)}</span>
            {share === null ? null : <span className="sr-mono">{shareText(share)}</span>}
            {bar === null ? null : <MeasureBar v={bar} />}
          </>
        )}
      </span>
    </a>
  )
}

/**
 * A stage's purpose, then which run its kept take stands on, so a stage whose kept take
 * is only a trial reads as one without opening it.
 */
function stageTipOf(s: StageState): TipContent {
  const r = s.kept
  return {
    title: (
      <>
        {s.p.title}
        <StageTag id={s.p.id} />
      </>
    ),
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

function StageRail({ stages, open }: { stages: readonly StageState[]; open: StageView }) {
  const rail = useRef<HTMLElement>(null)
  const { anchor, tooltip } = useTooltip()
  // Sticky keeps the open tab at an edge, but scrolling it into view puts it in its own place.
  useLayoutEffect(() => {
    rail.current
      ?.querySelector("[aria-current='true']")
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [open.id])
  return (
    <nav className="sr-stagerail" ref={rail} aria-label="Stages">
      {stages.map((s) => (
        <StageTab
          key={s.p.id}
          s={s}
          open={s.p.id === open.id}
          tip={anchor(s.p.id, stageTipOf(s))}
        />
      ))}
      {tooltip}
    </nav>
  )
}

// ── the take cards ─────────────────────────────────────────────────────────────────

/*
 * A stage's takes as a band of cards, as the takes round settled it
 * (`.atelier/2026-10/stillroom-takes/2026-10-03-final/`): oldest on the left, each a fixed
 * cell with its id and date, then the measure drawn by its kind; the stage rail above names
 * the measure, as the phase-rail round moved it. The band is one fixed height and scrolls
 * sideways inside itself, so the page never does. A take's words are not on its card:
 * intent, then verdict, are its tooltip.
 *
 * A time, as the time-ratio round drew it, keeps the card's shape: its milliseconds, a bar
 * against the stage's slowest, and in the delta slot how many times faster or slower than the
 * kept take, coloured by speed. A take of another kind in the stage draws its own measure with
 * no ratio, and in a stage of times a take with none shows a dash, so it reads as missing
 * rather than as a card still loading.
 */

function TakeCard({
  t,
  kept,
  span,
  open,
  tip,
}: {
  t: TakeView
  /** The stage's kept take, which every other card's delta is against. */
  kept: TakeView | null
  /** The stage's times, when its takes file any. */
  span: TimeSpan | null
  open: boolean
  tip: TipAnchor
}) {
  const m = t.measure
  const share = m === null ? null : measureShare(m)
  const bar = m === null ? null : measureBar(m, span)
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
      href={hrefOf({ screen: 'bench', take: t.path, stage: null })}
      aria-current={open}
    >
      <span className="sr-cardhead">
        <span className="sr-mono sr-cardid">{t.id}</span>
        {t === kept ? <span className="sr-keptdot">●</span> : null}
        <RunWord t={t} />
        <span className="sr-cardwhen">{shortDate(t.created)}</span>
      </span>
      {/* No measure leaves the card's lower line empty, the id carrying it, but in a stage of times. */}
      {m === null ? (
        span === null ? null : (
          <span className="sr-cardmeasure">
            <span className="sr-mono sr-muted">—</span>
          </span>
        )
      ) : (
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

function TakeCards({ s, open }: { s: StageState; open: TakeView | null }) {
  const takes = bandOf(s)
  const span = timeSpanOf(takes)
  const band = useRef<HTMLDivElement>(null)
  const { anchor, tooltip } = useTooltip()
  // Newest is on the right, so the band opens at its end, and again on each stage.
  useLayoutEffect(() => {
    const el = band.current
    if (el !== null) el.scrollLeft = el.scrollWidth
  }, [s.p.id, takes.length])
  if (takes.length === 0)
    return (
      <div className="sr-takecards sr-takesempty">
        Nothing has run in this stage yet. A take filed under it appears here.
      </div>
    )
  return (
    <nav className="sr-takecards" ref={band} aria-label="Takes">
      {takes.map((t) => (
        <TakeCard
          key={t.id}
          t={t}
          kept={s.kept}
          span={span}
          open={t.path === open?.path}
          tip={anchor(t.path, tipOf(t, t === s.kept))}
        />
      ))}
      {tooltip}
    </nav>
  )
}

/** A take's run state as a small word, only when it needs a look. */
function RunWord({ t }: { t: TakeView }) {
  const s = statusOf(t)
  if (s === 'ok') return null
  return (
    <span className="sr-runword" data-k={s}>
      {s === 'no finish recorded' ? 'unfinished' : s}
    </span>
  )
}

// ── the take's tabs ────────────────────────────────────────────────────────────────

/*
 * The take tabs, as the take-tab rounds settled them, with Notes after them: what was said
 * about the take, which took the place of a sidebar once the run tabs and the card tooltips
 * showed the rest of it. The open one is marked by an accent line on top. Each tab is the
 * rest of the page's height and scrolls only inside itself, so the page never does.
 */
const TABS = ['overview', 'exhibits', 'method', 'log', 'notes'] as const
type Tab = (typeof TABS)[number]
const TAB_NAMES: Record<Tab, string> = {
  overview: 'Overview',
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
    notes: take.notes.length,
  }
  return (
    <>
      <TabStrip
        label="The take"
        className="sr-taketabs"
        controls="take-tab"
        selected={tab}
        onSelect={(t) => onTab(TABS.find((x) => x === t) ?? 'exhibits')}
        // A take with no overview.yaml has no Overview: a default one would be numbers the
        // agent never chose, in a design nobody drew.
        items={TABS.filter((t) => t !== 'overview' || take.overview).map((t) => ({
          id: t,
          label: TAB_NAMES[t],
          count: counts[t],
        }))}
      />
      <div className="sr-takebody" id="take-tab" role="tabpanel">
        {children}
      </div>
    </>
  )
}

const none = (text: string): ReactNode => <span className="sr-muted">{text}</span>

/**
 * Notes: what `stillroom note` appended, oldest first, so the take reads as a notebook from
 * its first note to its latest, each dated and placed after the run it followed. Intent and
 * verdict are left to the take card's tip, so this is the agent's longer word only.
 */
function NotesTab({ take }: { take: TakeView }) {
  return (
    <div className="sr-notestab">
      {take.notes.length === 0 ? (
        <div className="sr-notessection">{none('No notes yet.')}</div>
      ) : (
        take.notes.map((n, i) => (
          <section key={i} className="sr-notessection">
            <span className="sr-label sr-notewhen" title={n.at}>
              {shortDate(n.at)}
              <span className="sr-muted">
                {' · '}
                {n.run === null ? 'before any run' : `after run #${n.run}`}
              </span>
            </span>
            <Prose text={n.text} />
          </section>
        ))
      )}
    </div>
  )
}

// ── the page ───────────────────────────────────────────────────────────────────────

/**
 * The open take's tab, the run Log shows and the exhibit row that is open. One owner, so that
 * changing tab closes an opened row; tagged with the address, so that another take, or a
 * card's link to an exhibit, starts afresh — on the take's Overview when it has one, else on
 * Exhibits, at its latest run — without remounting the band above, whose scroll a remount
 * would lose.
 */
interface Opened {
  /** The address it was opened at: the take, and the exhibit a card's link named. */
  readonly path: string
  readonly tab: Tab
  readonly run: number | null
  readonly row: ExhibitRow | null
}

export function Bench({
  x,
  stage,
  take,
  exhibit,
}: {
  x: ExperimentView
  stage: StageView
  /** `null` for a stage with no takes. */
  take: TakeView | null
  /** The exhibit a card's link opened, on Exhibits; not asked for, the take's first tab. */
  exhibit?: ExhibitAt | undefined
}) {
  const stages = stagesOf(x)
  const s = stages.find((st) => st.p.id === stage.id)
  const [state, setState] = useState<Opened>({ path: '', tab: 'exhibits', run: null, row: null })
  if (s === undefined) return null
  const at = `${take?.path ?? ''}\0${exhibit?.name ?? ''}\0${exhibit?.lens ?? ''}`
  const first: Tab = exhibit === undefined && take?.overview === true ? 'overview' : 'exhibits'
  const opened: Opened =
    take !== null && state.path === at ? state : { path: at, tab: first, run: null, row: null }
  const set = (o: Partial<Opened>): void => setState({ ...opened, ...o })
  const keptPaths = new Set(x.stages.flatMap((p) => (p.kept === null ? [] : [`${p.id}/${p.kept}`])))
  return (
    <div className="sr-bench">
      <StageRail stages={stages} open={stage} />
      <TakeCards s={s} open={take} />
      <main className="sr-benchmain">
        {take === null ? null : (
          <TakeTabs take={take} tab={opened.tab} onTab={(tab) => set({ tab, row: null })}>
            {opened.tab === 'overview' && take.overview ? (
              <OverviewTab key={take.path} take={take} />
            ) : opened.tab === 'exhibits' || opened.tab === 'overview' ? (
              <ExhibitsTab
                key={at}
                take={take}
                initial={exhibit ?? null}
                opened={opened.row}
                onOpen={(row) => set({ row })}
              />
            ) : opened.tab === 'method' ? (
              <MethodTab key={take.path} take={take} kept={keptPaths} />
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
    </div>
  )
}
