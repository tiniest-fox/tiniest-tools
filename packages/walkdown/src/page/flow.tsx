import type { ReactNode, RefObject } from 'react'
import { Fragment, useEffect, useId, useRef, useState } from 'react'
import type { FlowView, LensView, Step } from '../view/model.ts'
import { hopKey } from '../record/flow.ts'
import { Fan } from './fan.tsx'
import { Icon } from './glyphs.tsx'
import { LabelStep } from './label.tsx'
import type { Lensing, SheetAt } from './lens.tsx'
import {
  DIMMED,
  EndTag,
  FADED,
  hotHop,
  InputMark,
  LensPicker,
  litIn,
  PayloadSheet,
  StepMark,
} from './lens.tsx'
import type { MapLayout, Offset, Station } from './map.ts'
import { hasStationCode, layoutMap, panBounds, pinnedHeight } from './map.ts'
import { Label, Rich, tintOf } from './rich.tsx'
import type { OpenPage } from './row.tsx'
import { ClaimRow } from './row.tsx'
import { nest, SpanBox, SpanTab, stepInset, stepPad } from './span.tsx'
import { StationLines, StepCodeBlocks, useWidth } from './code.tsx'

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
 * Every shape takes the lens strip over it, the fading, `START` and `END`, and the `{ }`
 * marks that open a payload's sheet (`lens.tsx`). The sheet covers the right half of the
 * flow, pinned as the map is, and the steps under it dim; on a phone it rises from the
 * foot of the screen.
 */

const plural = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? '' : 's'}`

/** A flow with no lens resolved, for a record nothing checked: every step, no payload. */
const wholeFlow = (flow: FlowView): LensView => ({
  name: null,
  steps: flow.steps.map((s) => s.id),
  hops: new Set(flow.hops.map((h) => hopKey(h.from, h.to))),
  start: null,
  ends: [],
  payload: null,
})

export function FlowBlock({
  flow,
  current,
  onOpen,
}: {
  flow: FlowView
  current: string | null
  onOpen: OpenPage
}) {
  const box = useRef<HTMLDivElement>(null)
  const w = useWidth(box)
  const bounds = useBounds(box)
  const [picked, setPicked] = useState(0)
  const [at, setAt] = useState<SheetAt | null>(null)
  const lensing: Lensing = {
    lens: flow.lenses.at(picked) ?? wholeFlow(flow),
    named: flow.named,
    at,
    open: setAt,
  }
  const phone = w > 0 && w < PHONE
  const labels = flow.steps.length - flow.numbered
  const lenses = flow.named
    ? ` · ${flow.lenses.length} ${flow.lenses.length === 1 ? 'lens' : 'lenses'}`
    : ''
  const sheet = (top: number, height: number) => (
    <SheetFrame lensing={lensing} phone={phone} bounds={bounds} top={top} height={height} />
  )
  const shape =
    flow.shape === 'fan' ? (
      <Fan
        flow={flow}
        current={current}
        onOpen={onOpen}
        lensing={lensing}
        sheet={sheet(0, room(bounds))}
      />
    ) : flow.shape === 'rail' ? (
      <Rail
        flow={flow}
        current={current}
        onOpen={onOpen}
        lensing={lensing}
        sheet={sheet(0, room(bounds))}
      />
    ) : (
      <Split
        flow={flow}
        current={current}
        onOpen={onOpen}
        lensing={lensing}
        sheet={sheet}
        phone={phone}
        bounds={bounds}
      />
    )
  return (
    <section ref={box} data-flow={flow.shape}>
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
          setPicked(i)
          setAt(null)
        }}
      />
      {/* A sheet taller than a short Rail or fan would cover what follows it. */}
      <div
        style={
          lensing.at !== null && !phone && flow.shape !== 'split'
            ? { minHeight: room(bounds) }
            : undefined
        }
      >
        {w === 0 ? null : shape}
      </div>
    </section>
  )
}

/** How tall a sheet beside Rail or a fan stands: the room it has, up to the round's 760px. */
const room = (bounds: Bounds): number => Math.max(320, Math.min(760, bounds.h - 32))

/**
 * Where the sheet goes: over the right half of the flow, from `top`, pinned `height` tall
 * as the map is while the steps scroll under it; on a phone, up from the foot of the
 * drawer or the window, over most of it.
 */
function SheetFrame({
  lensing,
  phone,
  bounds,
  top,
  height,
}: {
  lensing: Lensing
  phone: boolean
  bounds: Bounds
  top: number
  height: number
}) {
  const payload = lensing.lens.payload
  const at = lensing.at
  if (payload === null || at === null) return null
  const sheet = (
    <PayloadSheet
      payload={payload}
      at={at}
      onGo={lensing.open}
      onClose={() => lensing.open(null)}
      phone={phone}
    />
  )
  if (phone) {
    return (
      <div
        className="fixed bottom-0 z-30"
        style={{ left: bounds.l, width: bounds.w, height: Math.round(bounds.h * 0.72) }}
      >
        {sheet}
      </div>
    )
  }
  return (
    <div className="absolute right-0 bottom-0 z-20" style={{ top, left: '50%' }}>
      <div className="sticky top-4" style={{ height }}>
        {sheet}
      </div>
    </div>
  )
}

/** A lens's `START` row, before its first step on Rail and in the phone's column. */
function StartRow({ lensing, id }: { lensing: Lensing; id: string }) {
  if (lensing.lens.start !== id) return null
  return (
    <div data-lens-start className="relative z-10 flex items-center gap-2 py-1">
      <EndTag word="START" />
      <InputMark lensing={lensing} />
    </div>
  )
}

/** A lens's `END` row, after each step it ends at. */
function EndRow({ lensing, id }: { lensing: Lensing; id: string }) {
  if (!lensing.lens.ends.includes(id)) return null
  return (
    <div className="relative z-10 flex py-1">
      <EndTag word="END" />
    </div>
  )
}

/** Room a box takes over the step it opens on, and under the one it closes on. */
const BOX_TOP = 24
const BOX_FOOT = 8

/**
 * A straight flow: every step in full on a numbered rail. A label step sits on the rail
 * with a small square and no number, and opens nothing unless it names a claim. The rail's
 * one rule runs from the first square to the last, straight through any span's boxes.
 */
function Rail({
  flow,
  current,
  onOpen,
  lensing,
  sheet,
}: {
  flow: FlowView
  current: string | null
  onOpen: OpenPage
  lensing: Lensing
  sheet: ReactNode
}) {
  const first = flow.steps[0]?.id
  const last = flow.steps.at(-1)?.id
  const opens = flow.spans.filter((sp) => sp.steps[0] === first).length
  const closes = flow.spans.filter((sp) => sp.steps.at(-1) === last).length
  const pad = stepInset(flow.spans, 0)
  // START and END are rows of their own, over the first square and under the last, and
  // the rule runs between the squares.
  const starts = lensing.lens.start === first ? START_ROW : 0
  const ends = last !== undefined && lensing.lens.ends.includes(last) ? START_ROW : 0
  return (
    <div className="relative">
      <div
        className="relative flex max-w-measure flex-col"
        style={{ opacity: lensing.at === null ? 1 : DIMMED }}
      >
        <div
          className="absolute border-l border-rule-strong"
          style={{
            left: pad + 16,
            top: 12 + starts + BOX_TOP * opens,
            bottom: 12 + ends + BOX_FOOT * closes,
          }}
        />
        {nest(
          flow.steps,
          flow.spans,
          (sp, inner) => (
            <SpanBox key={sp.name} span={sp}>
              {inner}
            </SpanBox>
          ),
          (s, held) => (
            <Fragment key={s.id}>
              <div style={stepPad(flow.spans, held)}>
                <StartRow lensing={lensing} id={s.id} />
              </div>
              <div
                className="relative flex"
                style={{ ...stepPad(flow.spans, held), opacity: litIn(lensing, s.id) ? 1 : FADED }}
              >
                {/* A payload's mark hangs under the step's number, in the rail's own gutter. */}
                <div className="flex w-8 shrink-0 flex-col items-center gap-1.5 pt-3">
                  {s.n === null ? (
                    <span className="mt-2 h-2 w-2 border border-rule-strong bg-ground" />
                  ) : (
                    <span className="flex h-6 min-w-6 items-center justify-center border border-rule-strong bg-ground px-1 font-mono text-tag">
                      {s.n}
                    </span>
                  )}
                  <span className="relative z-10">
                    <StepMark lensing={lensing} id={s.id} />
                  </span>
                </div>
                <RailStepBody step={s} current={current} onOpen={onOpen} />
              </div>
              <div style={stepPad(flow.spans, held)}>
                <EndRow lensing={lensing} id={s.id} />
              </div>
            </Fragment>
          ),
        )}
      </div>
      {sheet}
    </div>
  )
}

/** A rail step's row or label, then its code in full under the claim's line. */
function RailStepBody({
  step: s,
  current,
  onOpen,
}: {
  step: Step
  current: string | null
  onOpen: OpenPage
}) {
  return (
    <div data-step={s.id} className="flex min-w-0 flex-1 flex-col">
      <div className="flex min-w-0">
        {s.row !== null ? (
          <ClaimRow
            row={s.row}
            current={s.row.opens !== null && s.row.opens === current}
            onOpen={onOpen}
            rule={false}
          />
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
      {/* Its code in full, under the claim's line, inside the measure. */}
      {s.code !== null && (
        <div className="pb-3 pl-3">
          <StepCodeBlocks code={s.code} />
        </div>
      )}
    </div>
  )
}

/** The height of a `START` or `END` row, which the rule runs past. */
const START_ROW = 28

/** How far down the window the reading line sits. */
const READING_LINE = 0.33

/**
 * Which step is being read: the last one whose top has passed a line a third of the way
 * down. Scroll is listened for on the document in the capture phase, so the same hook
 * follows the window on the top page and a drawer's own scroll container inside a drawer.
 */
function useReading(ids: readonly string[], column: RefObject<HTMLElement | null>): string | null {
  const [at, setAt] = useState<string | null>(ids[0] ?? null)
  const key = ids.join('\n')
  useEffect(() => {
    const list = key.split('\n')
    const on = () => {
      const el = column.current
      if (el === null) return
      const line = window.innerHeight * READING_LINE
      let best = list[0] ?? null
      for (const id of list) {
        const step = el.querySelector(`[data-step="${CSS.escape(id)}"]`)
        if (step !== null && step.getBoundingClientRect().top <= line) best = id
      }
      setAt(best)
    }
    on()
    document.addEventListener('scroll', on, true)
    window.addEventListener('resize', on)
    return () => {
      document.removeEventListener('scroll', on, true)
      window.removeEventListener('resize', on)
    }
  }, [key, column])
  return at
}

interface Bounds {
  readonly l: number
  readonly t: number
  readonly w: number
  readonly h: number
}

/** A drawer's header, which the expanded map stops under. */
const DRAWER_HEAD = 48

const whole = (): Bounds => ({ l: 0, t: 0, w: window.innerWidth, h: window.innerHeight })

/** The box the map may fill: the drawer it sits in, under its header, or the window. */
function useBounds(ref: RefObject<HTMLElement | null>): Bounds {
  const [box, setBox] = useState(whole)
  useEffect(() => {
    const on = () => {
      const r = ref.current?.closest('[data-drawer]')?.getBoundingClientRect()
      setBox(
        r === undefined
          ? whole()
          : { l: r.left, t: r.top + DRAWER_HEAD, w: r.width, h: r.height - DRAWER_HEAD },
      )
    }
    on()
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [ref])
  return box
}

/**
 * Scrolls a step to just above the reading line, so it becomes the step being read.
 * Scrolling it to the top instead would let a short step's successor pass the line too,
 * and the map would light the wrong station. The scroll root is the drawer's own scroll
 * container inside a drawer, and the window on the top page.
 */
function scrollTo(column: HTMLElement | null, id: string): void {
  const step = column?.querySelector(`[data-step="${CSS.escape(id)}"]`)
  if (step === null || step === undefined) return
  const by = step.getBoundingClientRect().top - (window.innerHeight * READING_LINE - 8)
  const root = step.closest('[data-scroll-root]')
  if (root === null) window.scrollBy({ top: by, behavior: 'smooth' })
  else root.scrollBy({ top: by, behavior: 'smooth' })
}

/** A label is centred on its point, or ends at it. */
const ANCHOR = { middle: '-translate-x-1/2', end: '-translate-x-full' } as const

/**
 * The hops, as an SVG under the stations. The ones touching the step being read are ink.
 * `data-hop` and `data-hop-label` are what `walkdown audit` finds them by.
 */
function Wires({ map, lit, lensing }: { map: MapLayout; lit: string | null; lensing: Lensing }) {
  const id = useId()
  const hot = hotHop(lensing)
  // Under a lens written, its hops are ink and the rest fade; with none, the hops touching
  // the step being read are ink.
  const inLens = (w: MapLayout['wires'][number]) => lensing.lens.hops.has(hopKey(w.from, w.to))
  const all = map.wires.map((w, i) => {
    const coral = hot !== null && hot !== 'in' && hot.from === w.from && hot.to === w.to
    // The hop the open stage leaves by is lit whatever is being read: the whole-flow lens
    // lights only the hops touching the step being read, and the stage need not be it.
    return {
      w,
      i,
      on: coral || (lensing.named ? inLens(w) : w.from === lit || w.to === lit),
      faded: lensing.named && !inLens(w) && !coral,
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
 * The map in its window. Drag to pan, up to a buffer past the map's edge; the window
 * glides to centre the station being read, and a click on a station scrolls its step
 * into view. Locate centres it again after a drag.
 */
function FlowMap({
  flow,
  map,
  lit,
  lensing,
  vw,
  vh,
  open,
  onGo,
  onToggle,
}: {
  flow: FlowView
  map: MapLayout
  lit: string | null
  lensing: Lensing
  vw: number
  vh: number
  open: boolean
  onGo: (id: string) => void
  onToggle: () => void
}) {
  const { fitsX, fitsY, bound } = panBounds(withEnds(map), vw, vh)
  const fits = fitsX && fitsY
  const centreOn = (id: string | null): Offset => {
    const s = map.stations.find((x) => x.id === id)
    return s === undefined
      ? bound({ x: 0, y: 0 })
      : bound({ x: vw / 2 - (s.x + s.w / 2), y: vh / 2 - (s.y + ENDS.top + s.h / 2) })
  }
  const [off, setOff] = useState(() => centreOn(lit))
  const [drag, setDrag] = useState<{ x: number; y: number; ox: number; oy: number } | null>(null)
  // A drag that moved is not a click on the station it ended over.
  const moved = useRef(false)
  const follow = `${lit ?? ''} ${vw} ${vh}`
  const code = new Map(flow.steps.map((s) => [s.id, s.code]))
  useEffect(() => setOff(centreOn(lit)), [follow])
  return (
    <div
      data-map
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
          transform: `translate(${off.x}px, ${off.y + ENDS.top}px)`,
          width: map.w,
          height: map.h,
        }}
        className={`absolute top-0 left-0 ${drag === null ? 'transition-transform duration-300 ease-out' : ''}`}
      >
        <Frames map={map} />
        <Wires map={map} lit={lit} lensing={lensing} />
        <Ends map={map} lensing={lensing} />
        {map.stations.map((s) => (
          <StationBox
            key={s.id}
            station={s}
            code={code.get(s.id) ?? null}
            lit={s.id === lit}
            faded={!litIn(lensing, s.id)}
            moved={moved}
            onGo={onGo}
          />
        ))}
        <StationMarks map={map} lensing={lensing} />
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
 * its last for the stub down to `END`.
 */
const ENDS = { top: 42, bottom: 34, tag: 20, stub: 12 } as const

/** The map with that room, for the pan and the pinned height. */
const withEnds = (map: MapLayout): MapLayout => ({ ...map, h: map.h + ENDS.top + ENDS.bottom })

/**
 * The lens's `START` over its first station, with a stub down into it and the input's mark
 * beside it, and `END` on a stub under each station it ends at. The stub the open input
 * leaves by is coral, as a hop out of an open stage is.
 */
function Ends({ map, lensing }: { map: MapLayout; lensing: Lensing }) {
  const id = useId()
  const start = map.stations.find((s) => s.id === lensing.lens.start)
  const ends = map.stations.filter((s) => lensing.lens.ends.includes(s.id))
  const hot = hotHop(lensing) === 'in'
  return (
    <>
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
        {start !== undefined && (
          <path
            d={`M${start.x + start.w / 2},${start.y - ENDS.top + ENDS.tag} V${start.y - 1}`}
            fill="none"
            className={hot ? 'stroke-coral' : 'stroke-ink'}
            strokeWidth={hot ? 3 : 1.5}
            markerEnd={`url(#${id})`}
          />
        )}
        {ends.map((s) => (
          <path
            key={s.id}
            d={`M${s.x + s.w / 2},${s.y + s.h} V${s.y + s.h + ENDS.stub}`}
            fill="none"
            className="stroke-ink"
            strokeWidth={1.5}
          />
        ))}
      </svg>
      {start !== undefined && (
        // START is centred on its stub; the input's mark hangs beside it.
        <div
          className="absolute z-10 flex -translate-x-1/2"
          style={{ left: start.x + start.w / 2, top: start.y - ENDS.top }}
        >
          <EndTag word="START" />
          <span className="absolute top-0 left-full ml-1">
            <InputMark lensing={lensing} />
          </span>
        </div>
      )}
      {ends.map((s) => (
        <div
          key={s.id}
          className="absolute z-10 -translate-x-1/2"
          style={{ left: s.x + s.w / 2, top: s.y + s.h + ENDS.stub }}
        >
          <EndTag word="END" />
        </div>
      ))}
    </>
  )
}

/** Each lit station's `{ }` mark, hung off its top-right corner. */
function StationMarks({ map, lensing }: { map: MapLayout; lensing: Lensing }) {
  return map.stations.map((s) => (
    <div
      key={s.id}
      className="absolute z-10 -translate-y-1/2"
      style={{ left: s.x + s.w - 22, top: s.y }}
    >
      <StepMark lensing={lensing} id={s.id} />
    </div>
  ))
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
 * A step in Split's reading column: the claim row, its address line led by "Step n of N"
 * and ending in the branch it is reached by, then where it goes next. The step being read
 * has an ink rule down its left, and the others fade. A typed step sits on its kind's tint
 * whole. A label step has no number, so its branch sits alone over its words.
 */
function StepView({
  step,
  of,
  joins,
  reading,
  lensing,
  phone,
  current,
  onOpen,
  onGo,
}: {
  step: Step
  of: number
  joins: ReadonlySet<string>
  reading: boolean
  lensing: Lensing
  phone: boolean
  current: string | null
  onOpen: OpenPage
  onGo: (id: string) => void
}) {
  const r = step.row
  // A step outside the lens fades further than one that is only not being read.
  const off = !litIn(lensing, step.id)
  return (
    <article
      data-step={step.id}
      data-kind={r?.kind ?? 'plain'}
      style={off ? { opacity: FADED } : undefined}
      className={`border-l-2 py-1 pl-4 ${tintOf(r?.kind ?? null)} ${reading ? 'border-ink' : `border-transparent ${off ? '' : 'opacity-45'}`}`}
    >
      {r !== null ? (
        <div className="flex">
          <ClaimRow
            row={r}
            current={r.opens !== null && r.opens === current}
            onOpen={onOpen}
            rule={false}
            step={{ n: step.n, of, branch: step.branch }}
          />
        </div>
      ) : (
        step.label !== null && (
          <>
            {step.branch !== null && (
              <div className="flex items-center gap-1 font-mono text-tag text-muted">
                <Icon name="branch" size={11} />
                {step.branch}
              </div>
            )}
            <LabelStep label={step.label} current={current} onOpen={onOpen} className="mt-1 pr-2" />
          </>
        )
      )}
      {step.code !== null && (
        <div className="mt-2">
          <StepCodeBlocks code={step.code} />
        </div>
      )}
      {/* On a phone there is no map to hang the payload's mark on, so it sits in the step. */}
      {phone && (
        <div className="mt-2 flex">
          <StepMark lensing={lensing} id={step.id} />
        </div>
      )}
      <Onward step={step} joins={joins} onGo={onGo} />
    </article>
  )
}

/**
 * Where a step goes next: each hop out, by label and step number. A hop into a join is
 * marked as one, and a loop says "back to".
 */
function Onward({
  step,
  joins,
  onGo,
}: {
  step: Step
  joins: ReadonlySet<string>
  onGo: (id: string) => void
}) {
  if (step.next.length === 0) return null
  return (
    <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 font-mono text-tag text-muted">
      {step.next.map((h) => (
        <button
          key={h.to}
          type="button"
          onClick={() => onGo(h.to)}
          className="inline-flex cursor-pointer items-center gap-1 hover:text-ink"
        >
          <Icon name={h.back ? 'loop' : joins.has(h.to) ? 'join' : 'hop'} size={11} />
          {h.label !== null && <span className="text-ink">{h.label}</span>}
          <span>
            {h.back ? 'back to' : 'to'} {h.n === null ? h.to : `step ${h.n}`}
          </span>
        </button>
      ))}
    </div>
  )
}

/**
 * On a phone the map gives way to a bar of step numbers pinned over the column. A span is
 * a box around its squares, and a line under the caption names the spans holding the step
 * being read, outermost first.
 */
function StopBar({
  flow,
  lanes,
  lit,
  lensing,
  onGo,
}: {
  flow: FlowView
  lanes: ReadonlyMap<string, number>
  lit: string | null
  lensing: Lensing
  onGo: (id: string) => void
}) {
  const at = flow.steps.find((s) => s.id === lit)
  const within = flow.spans.filter((sp) => lit !== null && sp.steps.includes(lit))
  return (
    <div data-stop-bar className="sticky top-0 z-10 -mx-4 border-b border-rule bg-ground px-4 py-2">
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
        <div data-stop-code className="-mx-4 mt-2 -mb-2 bg-ink px-4 py-2 text-ground">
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
 * The map's pinned width, as the flow round settled it, and as the code-forms round
 * widened it for a map whose stations carry code.
 */
const MAP_WIDTH = { plain: 420, code: 540 } as const
/** Under this width the flow's own box is a phone: no map, the stop bar instead. */
const PHONE = 640

/** Split's reading column: the stop bar on a phone, then every step in its boxes. */
function Column({
  flow,
  column,
  lanes,
  lit,
  lensing,
  phone,
  current,
  onOpen,
  onGo,
}: {
  flow: FlowView
  column: RefObject<HTMLDivElement | null>
  lanes: ReadonlyMap<string, number>
  lit: string | null
  lensing: Lensing
  phone: boolean
  current: string | null
  onOpen: OpenPage
  onGo: (id: string) => void
}) {
  const into = (id: string) => flow.hops.filter((h) => h.to === id && !h.back).length
  const joins = new Set(flow.steps.map((s) => s.id).filter((id) => into(id) > 1))
  return (
    <div ref={column} className="flex min-w-0 flex-1 flex-col gap-8 pb-[30vh]">
      {phone && <StopBar flow={flow} lanes={lanes} lit={lit} lensing={lensing} onGo={onGo} />}
      {nest(
        flow.steps,
        flow.spans,
        (sp, inner) => (
          <SpanBox key={sp.name} span={sp} gap="gap-8">
            {inner}
          </SpanBox>
        ),
        (s, held) => (
          <div key={s.id} style={stepPad(flow.spans, held)}>
            {/* The map carries START and END; on a phone the column does. */}
            {phone && <StartRow lensing={lensing} id={s.id} />}
            <StepView
              step={s}
              of={flow.numbered}
              joins={joins}
              reading={s.id === lit}
              lensing={lensing}
              phone={phone}
              current={current}
              onOpen={onOpen}
              onGo={onGo}
            />
            {phone && <EndRow lensing={lensing} id={s.id} />}
          </div>
        ),
      )}
    </div>
  )
}

/** A branching flow: the map pinned beside the steps, or the stop bar over them on a phone. */
function Split({
  flow,
  current,
  onOpen,
  lensing,
  sheet,
  phone,
  bounds,
}: {
  flow: FlowView
  current: string | null
  onOpen: OpenPage
  lensing: Lensing
  sheet: (top: number, height: number) => ReactNode
  phone: boolean
  bounds: Bounds
}) {
  const column = useRef<HTMLDivElement>(null)
  const lit = useReading(
    flow.steps.map((s) => s.id),
    column,
  )
  const [expanded, setExpanded] = useState(false)
  const map = layoutMap(flow)
  const vh = pinnedHeight(withEnds(map), bounds.h - 32)
  const onGo = (id: string) => scrollTo(column.current, id)
  const steps = (
    <Column
      flow={flow}
      column={column}
      lanes={new Map(map.stations.map((s) => [s.id, s.lane]))}
      lit={lit}
      lensing={lensing}
      phone={phone}
      current={current}
      onOpen={onOpen}
      onGo={onGo}
    />
  )
  // The explanation under an open sheet dims; the map beside it does not.
  const dim = { opacity: lensing.at === null ? 1 : DIMMED }
  return (
    <div className="relative border-t border-rule-strong pt-5">
      {phone ? (
        <div style={dim}>{steps}</div>
      ) : (
        <div className="flex items-start gap-8">
          <aside className="sticky top-4 shrink-0 self-start">
            <FlowMap
              flow={flow}
              map={map}
              lit={lit}
              lensing={lensing}
              vw={hasStationCode(flow) ? MAP_WIDTH.code : MAP_WIDTH.plain}
              vh={vh}
              open={false}
              onGo={onGo}
              onToggle={() => setExpanded(true)}
            />
          </aside>
          <div className="max-w-measure min-w-0 flex-1" style={dim}>
            {steps}
          </div>
        </div>
      )}
      {/* Level with the map, and as tall: the column scrolls under it. */}
      {sheet(20, vh)}
      {expanded && !phone && (
        <Expanded
          flow={flow}
          map={map}
          lit={lit}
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

/** The map opened out over the whole page, or the whole drawer under its header. */
function Expanded({
  flow,
  map,
  lit,
  lensing,
  bounds,
  onGo,
  onClose,
}: {
  flow: FlowView
  map: MapLayout
  lit: string | null
  lensing: Lensing
  bounds: Bounds
  onGo: (id: string) => void
  onClose: () => void
}) {
  const at = flow.steps.find((s) => s.id === lit)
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
          lit={lit}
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
