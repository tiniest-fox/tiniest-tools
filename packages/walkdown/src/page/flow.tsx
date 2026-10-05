import type { ReactNode, RefObject } from 'react'
import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { FlowView, LensPass, LensView, Stage, Step } from '../view/model.ts'
import { keptPlace, lensPasses } from '../view/model.ts'
import { hopKey } from '../record/flow.ts'
import type { SpanRun } from '../record/flow.ts'
import { Fan } from './fan.tsx'
import { Icon } from '@tiniestfox/kit/ui/icons'
import { LabelStep } from './label.tsx'
import type { Lensing } from './lens.tsx'
import {
  BackRef,
  EndTag,
  FADED,
  FlowBar,
  LensFoot,
  LensHead,
  LensPicker,
  litIn,
  shownSteps,
  StageBlock,
  useHeight,
} from './lens.tsx'
import type { MapLayout, Offset, Station } from './map.ts'
import { fitScale, layoutMap, panBounds, pinnedHeight, READING_LINE } from './map.ts'
import { Label, Rich, tintOf } from './rich.tsx'
import type { OpenPage } from './row.tsx'
import { ClaimRow } from './row.tsx'
import { nest, SpanBox, SpanTab, stepInset, stepPad } from './span.tsx'
import { useWidth } from '@tiniestfox/kit/ui/annotated'
import { StationLines, StepCodeBlocks } from './code.tsx'

/*
 * A flow block, as the flow round picked it (`.atelier/2026-09/flow/2026-09-25-final/
 * split-v5.tsx`). A flow that runs in a straight line is drawn as **Rail**: its steps as
 * numbered rows on a rule. Anything with a fork, a join or a loop is drawn as **Split**: a
 * map of stations pinned beside the steps, which follows the step being read. A start
 * with a hop to every other step and nothing further is drawn as a **Fan** (`fan.tsx`).
 *
 * Every claim step is a row that opens its claim's page, or shows a leaf's markdown in
 * place, as any row does. A label step (`label.tsx`) is words with no number, which open
 * a claim only when they name one. A span is a box around the steps it holds, on Rail,
 * the map, the reading column and the stop bar (`span.tsx`). The order, the numbers and
 * which hops are loops come from the view model, so `read` prints the same ones.
 *
 * Every shape reads a lens as the lens-scroll round settled it (`lens.tsx`): the lens
 * strip pinned over the flow, the steps it leaves out absent from the column and faded on
 * the map, and its payload read by scrolling, each stage under its step's row. A payload
 * that goes round a loop reads on as one list, as the second-run round picked it
 * (`.atelier/2026-09/second-run/2026-10-01-final/longer-flow-v6.tsx`): a step it reaches
 * again is a back-line with its stage and the lens's note, and the map lights only the run
 * being read. No pass is named anywhere: passes are internal, for the map's lighting and
 * the coral loop hop.
 *
 * The steps carry no hops. Hop labels are the map's, and a step about a choice says it in
 * its own words: rows of hops under each step read as a different kind of text from the
 * explanation round them.
 */

const addTo = (m: Map<string, Set<number>>, k: string, pass: number): void => {
  const set = m.get(k) ?? new Set<number>()
  set.add(pass)
  m.set(k, set)
}

/**
 * Which runs of a lens reach each step and take each hop, from its payload's stages. A lens
 * that never loops has one run, and the map lights the whole lens as it is written.
 */
function runsOf(lens: LensView): {
  steps: ReadonlyMap<string, ReadonlySet<number>>
  hops: ReadonlyMap<string, ReadonlySet<number>>
  loops: boolean
} {
  const stages = lens.payload?.stages ?? []
  const steps = new Map<string, Set<number>>()
  const hops = new Map<string, Set<number>>()
  for (const st of stages) {
    addTo(steps, st.step, st.pass)
    const from = st.from === 'in' ? undefined : stages[st.from]
    if (from === undefined) continue
    addTo(hops, hopKey(from.step, st.step), st.pass)
    // The hop back joins two runs, so it is lit under both.
    if (from.pass !== st.pass) addTo(hops, hopKey(from.step, st.step), from.pass)
  }
  return { steps, hops, loops: stages.some((st) => st.pass > 1) }
}

/**
 * Whether the lens lights a hop on the run being read. Under a lens that loops only that
 * run is lit: lighting both at once would draw every side its runs take as one path.
 */
function hopLit(lensing: Lensing, pass: number): (from: string, to: string) => boolean {
  const runs = runsOf(lensing.lens)
  return (from, to) =>
    runs.loops
      ? (runs.hops.get(hopKey(from, to))?.has(pass) ?? false)
      : lensing.lens.hops.has(hopKey(from, to))
}

/** Whether the lens lights a step on the run being read, as `hopLit` lights a hop. */
function stepLit(lensing: Lensing, pass: number): (id: string) => boolean {
  const runs = runsOf(lensing.lens)
  return (id) => (runs.loops ? (runs.steps.get(id)?.has(pass) ?? false) : litIn(lensing, id))
}

/**
 * A wheel over a map that pans moves the map, not the page. Listened for by hand, since
 * React's wheel listener is passive and cannot keep the page from scrolling too.
 */
function useWheelPan(
  pane: RefObject<HTMLDivElement | null>,
  fits: boolean,
  bound: (o: Offset) => Offset,
  setOff: (to: (o: Offset) => Offset) => void,
): void {
  const panBy = useRef(bound)
  panBy.current = bound
  useEffect(() => {
    const el = pane.current
    if (el === null || fits) return undefined
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      setOff((o) => panBy.current({ x: o.x - e.deltaX, y: o.y - e.deltaY }))
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [pane, fits, setOff])
}

const plural = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? '' : 's'}`

/** A flow with no lens resolved, for a record nothing checked: every step, no payload. */
const wholeFlow = (flow: FlowView): LensView => ({
  name: null,
  steps: flow.steps.map((s) => s.id),
  hops: new Set(flow.hops.map((h) => hopKey(h.from, h.to))),
  start: null,
  ends: [],
  payload: null,
  again: new Map(),
})

/**
 * Brings the flow's top back to the top of the window, and only when the reader is below
 * it: a lens switched with the flow's top in view moves nothing.
 */
function backToTop(el: HTMLElement | null): void {
  if (el === null) return
  const by = el.getBoundingClientRect().top
  if (by < 0) window.scrollBy({ top: by })
}

/** The step being read in a flow: the last whose top has passed the reading line. */
function readingIn(el: HTMLElement | null): string | null {
  if (el === null) return null
  const line = window.innerHeight * READING_LINE
  let at: string | null = null
  for (const step of el.querySelectorAll('[data-step]')) {
    if (step.getBoundingClientRect().top <= line) at = step.getAttribute('data-step')
  }
  return at
}

export function FlowBlock({
  flow,
  current,
  arrival,
  onOpen,
}: {
  flow: FlowView
  current: string | null
  arrival: number
  onOpen: OpenPage
}) {
  const box = useRef<HTMLDivElement>(null)
  const w = useWidth(box)
  const bounds = useBounds()
  /*
   * The first lens, unless a link landed on one of this flow's steps: then the first lens
   * that draws it, since a step outside the picked lens is not drawn and the link would
   * land on nothing. On every arrival, not only on open, since a link from this same page
   * keeps the flow mounted: the reader's own pick stands unless it hides the step. Set
   * while rendering rather than in an effect, so the row is there when the page scrolls
   * to it after this render.
   */
  const holding = (id: string | null): number =>
    id === null ? -1 : flow.lenses.findIndex((l) => l.steps.includes(id))
  const [picked, setPicked] = useState(() => Math.max(0, holding(current)))
  const [arrived, setArrived] = useState(arrival)
  if (arrived !== arrival) {
    setArrived(arrival)
    const holds = holding(current)
    const hidden = current !== null && flow.lenses.at(picked)?.steps.includes(current) === false
    if (holds >= 0 && hidden) setPicked(holds)
  }
  /*
   * Where a lens switch leaves the reader: the step where the two lenses part, set on the
   * pick and scrolled to once the new lens's column is drawn. Going back to the top instead
   * would make the reader read the steps the lenses share again, on every switch.
   */
  const landing = useRef<string | null>(null)
  useLayoutEffect(() => {
    const id = landing.current
    landing.current = null
    if (id !== null) scrollTo(box.current, id, 'instant')
  }, [picked])
  const lensing: Lensing = { lens: flow.lenses.at(picked) ?? wholeFlow(flow), named: flow.named }
  const phone = w > 0 && w < PHONE
  const labels = flow.steps.length - flow.numbered
  const lenses = flow.named
    ? ` · ${flow.lenses.length} ${flow.lenses.length === 1 ? 'lens' : 'lenses'}`
    : ''
  const head = (
    <>
      {/* A fan has no heading: its pinned start says what it is. */}
      {flow.shape !== 'fan' && (
        <Label>
          Flow · {plural(flow.numbered, 'step')}
          {labels > 0 && ` · ${plural(labels, 'label')}`}
          {lenses}
        </Label>
      )}
      <LensPicker
        flow={flow}
        picked={picked}
        onPick={(i) => {
          // The lens already picked: nothing changes, so nothing may be left for the next
          // lens change to scroll to.
          if (i === picked) return
          const from = flow.lenses.at(picked)
          const to = flow.lenses.at(i)
          const kept =
            from === undefined || to === undefined
              ? null
              : keptPlace(from, to, readingIn(box.current))
          landing.current = kept
          if (kept === null) backToTop(box.current)
          setPicked(i)
        }}
      />
    </>
  )
  const shape =
    flow.shape === 'fan' ? (
      <Fan flow={flow} current={current} onOpen={onOpen} lensing={lensing} head={head} />
    ) : flow.shape === 'rail' ? (
      <Rail flow={flow} current={current} onOpen={onOpen} lensing={lensing} head={head} />
    ) : (
      <Split
        // Keyed by lens, so the reading line starts over at the new lens's first step.
        key={picked}
        flow={flow}
        current={current}
        onOpen={onOpen}
        lensing={lensing}
        head={head}
        phone={phone}
        width={w}
        bounds={bounds}
      />
    )
  return (
    <section ref={box} data-flow={flow.shape}>
      {w === 0 ? null : shape}
    </section>
  )
}

/** The spans that hold a step of the column, cut to the steps shown. */
const shownSpans = (spans: readonly SpanRun[], steps: readonly Step[]): SpanRun[] =>
  spans
    .map((sp) => ({ ...sp, steps: sp.steps.filter((id) => steps.some((s) => s.id === id)) }))
    .filter((sp) => sp.steps.length > 0)

/** A lens's `END` row, after a step it ends at before the last one shown. */
function EndRow({ lens, id }: { lens: LensView; id: string }) {
  if (!lens.ends.includes(id)) return null
  return (
    <div className="relative z-10 flex py-1">
      <EndTag word="END" />
    </div>
  )
}

/** Room a box takes over the step it opens on, and under the one it closes on. */
const BOX_TOP = 24
const BOX_FOOT = 8

/** The stage the payload has at a step on its first pass, if any. */
const firstStage = (run: LensPass | undefined, id: string): Stage | null =>
  run?.steps.find((s) => s.step.id === id)?.stage ?? null

/**
 * A straight flow: the steps the lens shows in full on a numbered rail. A label step sits
 * on the rail with a small square and no number, and opens nothing unless it names a
 * claim. The rail's one rule runs from the first square to the last, straight through any
 * span's boxes. `START` and the input head it, and `END` and the outcome close it.
 */
function Rail({
  flow,
  current,
  onOpen,
  lensing,
  head,
}: {
  flow: FlowView
  current: string | null
  onOpen: OpenPage
  lensing: Lensing
  head: ReactNode
}) {
  const bar = useRef<HTMLDivElement>(null)
  const lens = lensing.lens
  const steps = shownSteps(flow, lensing)
  const spans = shownSpans(flow.spans, steps)
  const run = lensPasses(flow, lens).at(0)
  const first = steps[0]?.id
  const last = steps.at(-1)?.id
  const opens = spans.filter((sp) => sp.steps[0] === first).length
  const closes = spans.filter((sp) => sp.steps.at(-1) === last).length
  const pad = stepInset(flow.spans, 0)
  return (
    <div className="relative">
      <FlowBar bar={bar} pinned={flow.named}>
        {head}
      </FlowBar>
      <div className="flex max-w-measure flex-col gap-3">
        <LensHead lens={lens} start={lens.start !== null} />
        <div className="relative flex flex-col">
          <div
            className="absolute border-l border-rule-strong"
            style={{ left: pad + 16, top: 12 + BOX_TOP * opens, bottom: 12 + BOX_FOOT * closes }}
          />
          {nest(
            steps,
            spans,
            (sp, inner) => (
              <SpanBox key={sp.name} span={sp}>
                {inner}
              </SpanBox>
            ),
            (s, held) => (
              <Fragment key={s.id}>
                <div className="relative flex" style={stepPad(flow.spans, held)}>
                  <div className="flex w-8 shrink-0 flex-col items-center pt-3">
                    {s.n === null ? (
                      <span className="mt-2 h-2 w-2 border border-rule-strong bg-ground" />
                    ) : (
                      <span className="flex h-6 min-w-6 items-center justify-center border border-rule-strong bg-ground px-1 font-mono text-tag">
                        {s.n}
                      </span>
                    )}
                  </div>
                  <RailStepBody
                    step={s}
                    stage={firstStage(run, s.id)}
                    current={current}
                    onOpen={onOpen}
                  />
                </div>
                {s.id !== last && (
                  <div style={stepPad(flow.spans, held)}>
                    <EndRow lens={lens} id={s.id} />
                  </div>
                )}
              </Fragment>
            ),
          )}
        </div>
        <LensFoot lens={lens} end={last !== undefined && lens.ends.includes(last)} />
      </div>
    </div>
  )
}

/** A rail step's row or label, then its payload's stage, then its code in full. */
function RailStepBody({
  step: s,
  stage,
  current,
  onOpen,
}: {
  step: Step
  stage: Stage | null
  current: string | null
  onOpen: OpenPage
}) {
  return (
    <div data-step={s.id} className="flex min-w-0 flex-1 flex-col">
      <div className="flex min-w-0">
        {s.row !== null ? (
          <ClaimRow row={s.row} current={s.row.id === current} onOpen={onOpen} rule={false} />
        ) : (
          s.label !== null && (
            <LabelStep
              label={s.label}
              current={current}
              onOpen={onOpen}
              className="py-3 pr-2 pl-3"
            />
          )
        )}
      </div>
      {stage !== null && (
        <div className="pb-3 pl-3">
          <StageBlock stage={stage} />
        </div>
      )}
      {/* Its code in full, under the claim's line, inside the measure. */}
      {s.code !== null && (
        <div className="pb-3 pl-3">
          <StepCodeBlocks code={s.code} />
        </div>
      )}
    </div>
  )
}

/** The entry being read in Split's column: its step, and which pass of the lens. */
interface Reading {
  readonly id: string
  readonly pass: number
}

/**
 * Which entry is being read: the last whose top has passed a line a third of the way
 * down. Every entry carries `data-reading` and `data-pass`, so a step read again round a
 * loop is told from its first pass. Scroll is listened for on the document in the capture
 * phase, so a box scrolled inside the page moves the line as the window does.
 */
function useReading(first: string | null, column: RefObject<HTMLElement | null>): Reading | null {
  const [at, setAt] = useState<Reading | null>(first === null ? null : { id: first, pass: 1 })
  useEffect(() => {
    const on = () => {
      const el = column.current
      if (el === null) return
      const line = window.innerHeight * READING_LINE
      let best: Element | undefined
      for (const entry of el.querySelectorAll('[data-reading]')) {
        if (best === undefined || entry.getBoundingClientRect().top <= line) best = entry
      }
      const id = best?.getAttribute('data-reading') ?? null
      const pass = Number(best?.getAttribute('data-pass') ?? 1)
      setAt((was) =>
        id === null ? null : was?.id === id && was.pass === pass ? was : { id, pass },
      )
    }
    on()
    document.addEventListener('scroll', on, true)
    window.addEventListener('resize', on)
    return () => {
      document.removeEventListener('scroll', on, true)
      window.removeEventListener('resize', on)
    }
  }, [column])
  return at
}

interface Bounds {
  readonly l: number
  readonly t: number
  readonly w: number
  readonly h: number
}

const whole = (): Bounds => ({ l: 0, t: 0, w: window.innerWidth, h: window.innerHeight })

/** The box the map may fill, pinned or opened out: the window, kept current. */
function useBounds(): Bounds {
  const [box, setBox] = useState(whole)
  useEffect(() => {
    const on = () => setBox(whole())
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return box
}

/**
 * Scrolls a step's first pass to just above the reading line, so it becomes the step
 * being read. Scrolling it to the top instead would let a short step's successor pass the
 * line too, and the map would light the wrong station.
 */
function scrollTo(
  column: HTMLElement | null,
  id: string,
  behavior: ScrollBehavior = 'smooth',
): void {
  const step = column?.querySelector(`[data-step="${CSS.escape(id)}"]`)
  if (step === null || step === undefined) return
  const by = step.getBoundingClientRect().top - (window.innerHeight * READING_LINE - 8)
  window.scrollBy({ top: by, behavior })
}

/** A label is centred on its point, or ends at it. */
const ANCHOR = { middle: '-translate-x-1/2', end: '-translate-x-full' } as const

/**
 * The hops, as an SVG under the stations. The ones touching the step being read are ink.
 * Once the reader is past the first run, the lens's loop hops are coral at 3px: the
 * payload has come round them. `data-hop` and `data-hop-label` are what `walkdown audit`
 * finds them by.
 */
function Wires({
  map,
  lit,
  pass,
  lensing,
}: {
  map: MapLayout
  lit: string | null
  pass: number
  lensing: Lensing
}) {
  const id = useId()
  // Under a lens written, its hops are ink and the rest fade; with none, the hops touching
  // the step being read are ink.
  const lights = hopLit(lensing, pass)
  const inLens = (w: MapLayout['wires'][number]) => lights(w.from, w.to)
  const all = map.wires.map((w, i) => {
    const coral = pass > 1 && w.back && inLens(w)
    return {
      w,
      i,
      on: coral || (lensing.named ? inLens(w) : w.from === lit || w.to === lit),
      faded: lensing.named && !inLens(w),
      hot: coral,
    }
  })
  // Each hop is drawn once. Drawn again under its coral copy, its grey arrowhead would
  // show round the ink one, scaled by the wider stroke.
  const wires = [
    ...all.filter((x) => !x.on),
    ...all.filter((x) => x.on && !x.hot),
    ...all.filter((x) => x.hot),
  ]
  // A join draws one arrowhead for all its hops, ink when any of them is.
  const litEnds = new Set(wires.filter((x) => x.on).map((x) => x.w.end))
  return (
    <>
      <svg
        className="pointer-events-none absolute top-0 left-0 overflow-visible"
        width={1}
        height={1}
        aria-hidden="true"
      >
        <defs>
          {/* A marker scales with its wire's stroke, so the coral wire's, twice as wide as
              an ink one, is drawn at half the size to come out the same. */}
          {(['off', 'on', 'hot'] as const).map((k) => (
            <marker
              key={k}
              id={`${id}-${k}`}
              viewBox="0 0 8 8"
              refX="7"
              refY="4"
              markerWidth={k === 'hot' ? 3.5 : 7}
              markerHeight={k === 'hot' ? 3.5 : 7}
              orient="auto-start-reverse"
            >
              <path
                d="M0,0 L8,4 L0,8 z"
                className={k === 'off' ? 'fill-rule-strong' : 'fill-ink'}
              />
            </marker>
          ))}
        </defs>
        {/* Lit wires last, so a line into a join is not drawn over in grey. */}
        {wires.map(({ w, i, on, faded, hot: coral }) => (
          <path
            key={i}
            data-hop
            data-from={w.from}
            data-to={w.to}
            d={w.d}
            fill="none"
            className={coral ? 'stroke-coral' : on ? 'stroke-ink' : 'stroke-rule-strong'}
            strokeWidth={coral ? 3 : on ? 1.5 : 1}
            opacity={faded ? FADED : 1}
            strokeDasharray={w.back ? '4 3' : undefined}
            markerEnd={
              w.head
                ? `url(#${id}-${coral ? 'hot' : litEnds.has(w.end) ? 'on' : 'off'})`
                : undefined
            }
          />
        ))}
      </svg>
      {map.wires.map(
        (w, i) =>
          w.label !== null && (
            <span
              key={i}
              data-hop-label
              data-from={w.from}
              data-to={w.to}
              style={{ left: w.lx, top: w.ly }}
              className={`pointer-events-none absolute -translate-y-1/2 ${ANCHOR[w.anchor]} bg-ground px-1 font-mono text-tag whitespace-nowrap ${lensing.named && inLens(w) ? 'text-ink' : 'text-muted'}`}
            >
              {/* Only the words fade. A label sits on the bar a fork's hops share, and its
                  ground has to cover a lit wire there as it does with no lens picked; faded
                  whole, it would let the wire through and read as naming it. */}
              <span style={{ opacity: lensing.named && !inLens(w) ? FADED : 1 }}>{w.label}</span>
            </span>
          ),
      )}
    </>
  )
}

/**
 * The spans' boxes, under the hops and stations: an outline with no fill, and a tab with
 * the name only, cut short before it reaches a hop into the span.
 */
function Frames({ map }: { map: MapLayout }) {
  return map.frames.map((f) => (
    <div
      key={f.name}
      data-span={f.name}
      style={{ left: f.x, top: f.y, width: f.w, height: f.h }}
      className="pointer-events-none absolute border border-ink"
    >
      <div className="absolute -top-2 left-2 flex" style={{ maxWidth: f.tab }}>
        <SpanTab name={f.name} line={null} />
      </div>
    </div>
  ))
}

/** A square button in a corner of the map's window. */
function MapButton({
  label,
  corner,
  onClick,
  icon,
}: {
  label: string
  corner: 'top' | 'bottom'
  onClick: () => void
  icon: 'expand' | 'collapse' | 'locate'
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`absolute right-1.5 flex h-8 w-8 cursor-pointer items-center justify-center border border-rule bg-ground text-ink hover:bg-raised ${corner === 'top' ? 'top-1.5' : 'bottom-1.5'}`}
    >
      <Icon name={icon} />
    </button>
  )
}

/**
 * How the map sits in a window `vw` × `vh`: the scale that fits its width, whether it pans
 * either way, where a pan may take it, and the offset that centres a station.
 */
function framing(map: MapLayout, vw: number, vh: number) {
  const k = fitScale(map, vw)
  const { fitsX, fitsY, bound } = panBounds(withEnds(map), vw, vh, k)
  const centreOn = (id: string | null): Offset => {
    const s = map.stations.find((x) => x.id === id)
    return s === undefined
      ? bound({ x: 0, y: 0 })
      : bound({ x: vw / 2 - k * (s.x + s.w / 2), y: vh / 2 - k * (s.y + ENDS.top + s.h / 2) })
  }
  return { k, fitsX, fits: fitsX && fitsY, bound, centreOn }
}

/**
 * The map in its window, drawn smaller to fit a tree wider than it, but never so small that
 * a station is narrower than it reads at. Drag or wheel to pan, up to a buffer past the
 * map's edge; the window glides to centre the station being read, and a click on a station
 * scrolls its step into view. Locate centres it again after a drag.
 */
function FlowMap({
  flow,
  map,
  reading,
  lensing,
  vw,
  vh,
  open,
  onGo,
  onToggle,
}: {
  flow: FlowView
  map: MapLayout
  reading: Reading | null
  lensing: Lensing
  vw: number
  vh: number
  open: boolean
  onGo: (id: string) => void
  onToggle: () => void
}) {
  const lit = reading?.id ?? null
  const pass = reading?.pass ?? 1
  const shown = stepLit(lensing, pass)
  const { k, fitsX, fits, bound, centreOn } = framing(map, vw, vh)
  const [off, setOff] = useState(() => centreOn(lit))
  const pane = useRef<HTMLDivElement>(null)
  useWheelPan(pane, fits, bound, setOff)
  const [drag, setDrag] = useState<{ x: number; y: number; ox: number; oy: number } | null>(null)
  // A drag that moved is not a click on the station it ended over.
  const moved = useRef(false)
  const follow = `${lit ?? ''} ${vw} ${vh}`
  const code = new Map(flow.steps.map((s) => [s.id, s.code]))
  useEffect(() => setOff(centreOn(lit)), [follow])
  return (
    <div
      ref={pane}
      data-map
      data-pans={fitsX ? undefined : ''}
      style={{ width: vw, height: vh, touchAction: 'none' }}
      className={`relative overflow-hidden border border-rule bg-ground select-none ${fits ? '' : drag === null ? 'cursor-grab' : 'cursor-grabbing'}`}
      onPointerDown={(e) => {
        if (fits) return
        moved.current = false
        setDrag({ x: e.clientX, y: e.clientY, ox: off.x, oy: off.y })
      }}
      onPointerMove={(e) => {
        if (drag === null) return
        const dx = e.clientX - drag.x
        const dy = e.clientY - drag.y
        if (!moved.current && Math.hypot(dx, dy) < 4) return
        if (!moved.current) e.currentTarget.setPointerCapture(e.pointerId)
        moved.current = true
        setOff(bound({ x: drag.ox + dx, y: drag.oy + dy }))
      }}
      onPointerUp={() => setDrag(null)}
      onPointerCancel={() => setDrag(null)}
    >
      <div
        style={{
          transform: `translate(${off.x}px, ${off.y + k * ENDS.top}px) scale(${k})`,
          width: map.w,
          height: map.h,
        }}
        className={`absolute top-0 left-0 origin-top-left ${drag === null ? 'transition-transform duration-300 ease-out' : ''}`}
      >
        <Frames map={map} />
        <Wires map={map} lit={lit} pass={pass} lensing={lensing} />
        {map.stations.map((s) => (
          <StationBox
            key={s.id}
            station={s}
            code={code.get(s.id) ?? null}
            lit={s.id === lit}
            faded={!shown(s.id)}
            moved={moved}
            onGo={onGo}
          />
        ))}
        <Ends map={map} lens={lensing.lens} />
      </div>
      <MapButton
        label={open ? 'Close the map' : 'Open the map out'}
        corner="top"
        icon={open ? 'collapse' : 'expand'}
        onClick={onToggle}
      />
      {!fits && (
        <MapButton
          label="Centre on the step being read"
          corner="bottom"
          icon="locate"
          onClick={() => setOff(centreOn(lit))}
        />
      )}
    </div>
  )
}

/**
 * Room the map keeps over its first rank for `START` and the stub down from it, and under
 * its last for the half of `END` that hangs below a station's foot.
 */
const ENDS = { top: 42, bottom: 12, tag: 20 } as const

/** The map with that room, for the pan and the pinned height. */
const withEnds = (map: MapLayout): MapLayout => ({ ...map, h: map.h + ENDS.top + ENDS.bottom })

/**
 * The lens's `START` over its first station, with a stub down into it, and `END` as a tag
 * breaking the foot of each station it ends at, at its right, as a span's tab breaks a
 * top edge. A stub down to `END` would run into the rank below, where another lens's next
 * station sits.
 */
function Ends({ map, lens }: { map: MapLayout; lens: LensView }) {
  const id = useId()
  const start = map.stations.find((s) => s.id === lens.start)
  const ends = map.stations.filter((s) => lens.ends.includes(s.id))
  return (
    <>
      {start !== undefined && (
        <svg
          className="pointer-events-none absolute top-0 left-0 overflow-visible"
          width={1}
          height={1}
          aria-hidden="true"
        >
          <defs>
            <marker
              id={id}
              viewBox="0 0 8 8"
              refX="7"
              refY="4"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M0,0 L8,4 L0,8 z" className="fill-ink" />
            </marker>
          </defs>
          <path
            d={`M${start.x + start.w / 2},${start.y - ENDS.top + ENDS.tag} V${start.y - 1}`}
            fill="none"
            className="stroke-ink"
            strokeWidth={1.5}
            markerEnd={`url(#${id})`}
          />
        </svg>
      )}
      {start !== undefined && (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2"
          style={{ left: start.x + start.w / 2, top: start.y - ENDS.top }}
        >
          <EndTag word="START" />
        </div>
      )}
      {ends.map((s) => (
        <div
          key={s.id}
          className="pointer-events-none absolute z-10 -translate-x-full"
          style={{ left: s.x + s.w - 8, top: s.y + s.h - 10 }}
        >
          <EndTag word="END" />
        </div>
      ))}
    </>
  )
}

/**
 * A station: its number, address and title, or a label's words, then its step's key lines
 * when it has some. The station being read is ink, its lines in the ground's colour.
 */
function StationBox({
  station,
  code,
  lit,
  faded,
  moved,
  onGo,
}: {
  station: Station
  code: Step['code']
  lit: boolean
  faded: boolean
  moved: RefObject<boolean>
  onGo: (id: string) => void
}) {
  return (
    <button
      type="button"
      data-station={station.id}
      aria-current={lit ? 'step' : undefined}
      onClick={() => {
        if (!moved.current) onGo(station.id)
      }}
      style={{
        left: station.x,
        top: station.y,
        width: station.w,
        height: station.h,
        opacity: faded ? FADED : 1,
      }}
      className={`absolute flex cursor-pointer flex-col overflow-hidden border px-2 py-1.5 text-left ${lit ? 'border-ink bg-ink text-ground' : 'border-rule-strong bg-ground hover:bg-raised'}`}
    >
      {station.n === null ? (
        // A label step's station has no address: its words, in mono as on its step.
        <span className="line-clamp-3 font-mono text-tag [overflow-wrap:anywhere]">
          {station.title}
        </span>
      ) : (
        <>
          <span
            className={`flex items-baseline gap-1.5 font-mono text-tag ${lit ? 'text-ground' : 'text-muted'}`}
          >
            <span className={lit ? '' : 'text-ink'}>{station.n}</span>
            <span className="truncate">{station.id}</span>
          </span>
          <span className="mt-0.5 line-clamp-2 text-meta leading-[1.3] font-medium">
            <Rich text={station.title} />
          </span>
        </>
      )}
      <StationLines code={code} reading={lit} />
    </button>
  )
}

/**
 * An entry of the column: the one being read is whole, and the others fade. No rule down
 * its left: opacity and the map say which step is being read.
 */
const entryClass = (reading: boolean): string => `py-1 ${reading ? '' : 'opacity-45'}`

/**
 * A step in Split's reading column: the claim row, its address line led by "Step n of N",
 * then its payload's stage and its code. The others fade while it is read. A typed step
 * sits on its kind's tint whole.
 */
function StepView({
  step,
  of,
  stage,
  reading,
  current,
  onOpen,
}: {
  step: Step
  of: number
  stage: Stage | null
  reading: boolean
  current: string | null
  onOpen: OpenPage
}) {
  const r = step.row
  return (
    <article
      data-step={step.id}
      data-kind={r?.kind ?? 'plain'}
      className={`${entryClass(reading)} ${tintOf(r?.kind ?? null)}`}
    >
      {r !== null ? (
        <div className="flex">
          <ClaimRow
            row={r}
            current={r.id === current}
            onOpen={onOpen}
            rule={false}
            step={{ n: step.n, of }}
          />
        </div>
      ) : (
        step.label !== null && (
          <LabelStep label={step.label} current={current} onOpen={onOpen} className="mt-1 pr-2" />
        )
      )}
      {stage !== null && (
        <div className="mt-2">
          <StageBlock stage={stage} />
        </div>
      )}
      {step.code !== null && (
        <div className="mt-2">
          <StepCodeBlocks code={step.code} />
        </div>
      )}
    </article>
  )
}

/**
 * On a phone the map gives way to a bar of step numbers, pinned over the column in the
 * flow's bar. A span is a box around its squares, and a line under the caption names the
 * spans holding the step being read, outermost first.
 */
function StopBar({
  flow,
  lanes,
  reading,
  lensing,
  onGo,
}: {
  flow: FlowView
  lanes: ReadonlyMap<string, number>
  reading: Reading | null
  lensing: Lensing
  onGo: (id: string) => void
}) {
  const lit = reading?.id ?? null
  const at = flow.steps.find((s) => s.id === lit)
  const within = flow.spans.filter((sp) => lit !== null && sp.steps.includes(lit))
  return (
    <div data-stop-bar className="mt-2">
      <div className="flex flex-wrap items-center gap-1">
        {nest(
          flow.steps,
          flow.spans,
          (sp, inner) => (
            <span
              key={sp.name}
              data-span={sp.name}
              className="flex flex-wrap items-center gap-1 border border-ink p-0.5"
            >
              {inner}
            </span>
          ),
          (s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => onGo(s.id)}
              aria-label={s.n === null ? s.id : `Step ${s.n}, ${s.id}`}
              style={litIn(lensing, s.id) ? undefined : { opacity: FADED }}
              className={`flex h-7 min-w-7 cursor-pointer items-center justify-center border font-mono text-tag ${s.id === lit ? 'border-ink bg-ink text-ground' : (lanes.get(s.id) ?? 0) > 0 ? 'border-dashed border-rule-strong' : 'border-rule-strong'}`}
            >
              {s.n ?? '·'}
            </button>
          ),
        )}
      </div>
      {at !== undefined && (
        <div className="mt-1.5 truncate font-mono text-tag text-muted">
          {at.n === null ? at.id : `${at.n} of ${flow.numbered} · ${at.id}`}
        </div>
      )}
      {within.length > 0 && (
        <div className="truncate font-mono text-tag text-muted">
          in {within.map((sp) => sp.name).join(' › ')}
        </div>
      )}
      {/* No map on a phone, so the key lines of the step being read sit under the bar. */}
      {at !== undefined && (at.code?.key.length ?? 0) > 0 && (
        <div data-stop-code className="-mx-4 mt-2 -mb-3 bg-ink px-4 py-2 text-ground">
          <div className="truncate text-meta font-medium">
            {at.row === null ? (at.label?.text ?? at.id) : <Rich text={at.row.title} />}
          </div>
          <StationLines code={at.code} reading />
        </div>
      )}
    </div>
  )
}

/**
 * The map's pinned pane on a desk: half the flow's width, up to 480px, as the second-run
 * round settled it. A share rather than a fixed width, so a wide flow gives a wide tree
 * room; capped, so the reading column keeps its measure.
 */
const MAP_PANE = { share: 0.5, most: 480 } as const
/** Under this width the flow's own box is a phone: no map, the stop bar instead. */
const PHONE = 640

/**
 * Split's reading column under a lens. `START` and the input head it, then every step the
 * lens shows, each span's run in its box. Round a loop it reads on as one list, with nothing
 * where the loop comes round: a step the payload reaches again is a line back to it, with
 * the lens's note and its stage, and no code repeated; a step first reached on a later run
 * is drawn in full. `END` and the outcome close it.
 */
function Column({
  flow,
  column,
  runs,
  reading,
  lensing,
  current,
  onOpen,
  onGo,
}: {
  flow: FlowView
  column: RefObject<HTMLDivElement | null>
  runs: readonly LensPass[]
  reading: Reading | null
  lensing: Lensing
  current: string | null
  onOpen: OpenPage
  onGo: (id: string) => void
}) {
  const lens = lensing.lens
  const isReading = (id: string, pass: number) => reading?.id === id && reading.pass === pass
  return (
    <div ref={column} className="flex min-w-0 flex-1 flex-col gap-8 pb-[30vh]">
      <LensHead lens={lens} start={lens.start !== null} />
      {runs.map((run) => {
        const steps = run.steps.map((x) => x.step)
        const at = (id: string) => run.steps.find((x) => x.step.id === id)
        const pass = run.pass
        return (
          <Fragment key={pass}>
            {nest(
              steps,
              shownSpans(flow.spans, steps),
              (sp, inner) => (
                <SpanBox key={sp.name} span={sp} gap="gap-8">
                  {inner}
                </SpanBox>
              ),
              (s, held) => (
                <div
                  key={s.id}
                  data-reading={s.id}
                  data-pass={pass}
                  style={stepPad(flow.spans, held)}
                >
                  {at(s.id)?.again === true ? (
                    <Again
                      step={s}
                      stage={at(s.id)?.stage ?? null}
                      note={lens.again.get(s.id) ?? null}
                      reading={isReading(s.id, pass)}
                      onGo={onGo}
                    />
                  ) : (
                    <StepView
                      step={s}
                      of={flow.numbered}
                      stage={at(s.id)?.stage ?? null}
                      reading={isReading(s.id, pass)}
                      current={current}
                      onOpen={onOpen}
                    />
                  )}
                </div>
              ),
            )}
          </Fragment>
        )
      })}
      <LensFoot lens={lens} end={lens.ends.length > 0} />
    </div>
  )
}

/**
 * A step a later run reaches again: the line back to the step, what the lens's note says it
 * does differently this time, in body type, and its stage.
 */
function Again({
  step,
  stage,
  note,
  reading,
  onGo,
}: {
  step: Step
  stage: Stage | null
  note: string | null
  reading: boolean
  onGo: (id: string) => void
}) {
  return (
    <div className={entryClass(reading)}>
      <BackRef step={step} onGo={onGo} />
      {note !== null && (
        <div data-note className="mt-0.5 text-sentence text-ink">
          <Rich text={note} />
        </div>
      )}
      {stage !== null && (
        <div className="mt-1">
          <StageBlock stage={stage} />
        </div>
      )}
    </div>
  )
}

/**
 * A branching flow: the map pinned beside the steps, under the flow's bar, or the stop bar
 * pinned in the bar over them on a phone.
 */
function Split({
  flow,
  current,
  onOpen,
  lensing,
  head,
  phone,
  width,
  bounds,
}: {
  flow: FlowView
  current: string | null
  onOpen: OpenPage
  lensing: Lensing
  head: ReactNode
  phone: boolean
  /** The flow's own width, which the map's pane is a share of. */
  width: number
  bounds: Bounds
}) {
  const column = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const runs = lensPasses(flow, lensing.lens)
  const reading = useReading(runs[0]?.steps[0]?.step.id ?? null, column)
  const pinned = flow.named || phone
  const height = useHeight(bar)
  const pin = pinned ? height : 0
  const [expanded, setExpanded] = useState(false)
  const map = layoutMap(flow)
  const vw = Math.min(MAP_PANE.most, Math.round(width * MAP_PANE.share))
  const vh = pinnedHeight(withEnds(map), bounds.h - pin - 32, fitScale(map, vw))
  const onGo = (id: string) => scrollTo(column.current, id)
  const steps = (
    <Column
      flow={flow}
      column={column}
      runs={runs}
      reading={reading}
      lensing={lensing}
      current={current}
      onOpen={onOpen}
      onGo={onGo}
    />
  )
  return (
    <div className="relative">
      <FlowBar bar={bar} pinned={pinned}>
        {head}
        {phone && (
          <StopBar
            flow={flow}
            lanes={new Map(map.stations.map((s) => [s.id, s.lane]))}
            reading={reading}
            lensing={lensing}
            onGo={onGo}
          />
        )}
      </FlowBar>
      {/* A pinned bar draws its own rule under it. */}
      <div className={pinned ? '' : 'border-t border-rule-strong pt-5'}>
        {phone ? (
          <div>{steps}</div>
        ) : (
          <div className="flex items-start gap-8">
            <aside className="sticky shrink-0 self-start" style={{ top: pin + 16 }}>
              <FlowMap
                flow={flow}
                map={map}
                reading={reading}
                lensing={lensing}
                vw={vw}
                vh={vh}
                open={false}
                onGo={onGo}
                onToggle={() => setExpanded(true)}
              />
            </aside>
            <div className="max-w-measure min-w-0 flex-1">{steps}</div>
          </div>
        )}
      </div>
      {expanded && !phone && (
        <Expanded
          flow={flow}
          map={map}
          reading={reading}
          lensing={lensing}
          bounds={bounds}
          onGo={(id) => {
            setExpanded(false)
            onGo(id)
          }}
          onClose={() => setExpanded(false)}
        />
      )}
    </div>
  )
}

/** The map opened out over the whole window. */
function Expanded({
  flow,
  map,
  reading,
  lensing,
  bounds,
  onGo,
  onClose,
}: {
  flow: FlowView
  map: MapLayout
  reading: Reading | null
  lensing: Lensing
  bounds: Bounds
  onGo: (id: string) => void
  onClose: () => void
}) {
  const at = flow.steps.find((s) => s.id === reading?.id)
  return (
    <div
      data-map-expanded
      style={{ left: bounds.l, top: bounds.t, width: bounds.w, height: bounds.h }}
      className="fixed z-40 flex flex-col bg-ground"
    >
      <div className="flex h-11 shrink-0 items-center gap-2 border-b border-rule px-4 font-mono text-tag text-muted">
        <span className="text-ink">Flow · {plural(flow.numbered, 'step')}</span>
        {at !== undefined && (
          <span>· reading {at.n === null ? at.id : `step ${at.n}, ${at.id}`}</span>
        )}
      </div>
      <div className="flex-1 p-4">
        <FlowMap
          flow={flow}
          map={map}
          reading={reading}
          lensing={lensing}
          vw={bounds.w - 32}
          vh={bounds.h - 44 - 32}
          open
          onGo={onGo}
          onToggle={onClose}
        />
      </div>
    </div>
  )
}
