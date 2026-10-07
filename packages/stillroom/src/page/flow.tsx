import { hopKey } from '@tiniestfox/kit/flow/graph'
import type { MapLayout, Wire } from '@tiniestfox/kit/flow/layout'
import { ChipStrip } from '@tiniestfox/kit/ui/chips'
import { FlowStations, FlowWires, type WireLook } from '@tiniestfox/kit/ui/flow'
import { Fragment, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { FlowFact, FlowHop, FlowPath, FlowStep } from '../experiment/model.ts'
import {
  endsOf,
  graphOf,
  labelled,
  layoutRows,
  lightPath,
  MAP,
  stationWidth,
  type Box,
  type Lit,
} from './flowmap.ts'
import { jsonLines } from './json.ts'
import { Inline } from './marks.tsx'
import { Coloured, n } from './parts.tsx'

/*
 * A flow card: its steps as stations in rows that wrap, as the flow-wrap round settled it
 * (`.atelier/2026-10/stillroom-flow-wrap/2026-10-07-final/`), with the flow-map round's
 * stations, labels and lighting (`.atelier/2026-10/stillroom-flow-map/2026-10-05-final/`). The
 * layout is `flowmap.ts`'s; this draws it, and measures what it holds at the card's width.
 */

/** One row as a line of coloured JSON, the way the row drawer colours a nested value. */
function RowLine({ row }: { row: FlowStep['example'] }) {
  if (row === null) return null
  return <Coloured lines={jsonLines(JSON.stringify(row.row))} lang="json" />
}

/** A step's or hop's facts: label and value, two columns. */
function Facts({ facts }: { facts: readonly FlowFact[] }) {
  if (facts.length === 0) return null
  return (
    <dl className="sr-flowfacts">
      {facts.map((f) => (
        <Fragment key={f.label}>
          <dt>{f.label}</dt>
          <dd>{f.text}</dd>
        </Fragment>
      ))}
    </dl>
  )
}

// ── the map ────────────────────────────────────────────────────────────────────────

/** A station: its number, name, title, line, count, facts and one example row. */
function Station({ s, n: at, end }: { s: FlowStep; n: number; end: boolean }) {
  return (
    <>
      <div className="sr-stationhead">
        <span className="sr-mono" data-end={end ? '' : undefined}>
          {at}
        </span>
        <span className="sr-mono sr-muted">{s.name}</span>
      </div>
      <div className="sr-flowtitle">
        <Inline text={s.title} />
      </div>
      {s.line === null ? null : (
        <div className="sr-muted sr-small">
          <Inline text={s.line} />
        </div>
      )}
      {s.count === null ? null : (
        <div className="sr-flowcount">
          <b className="sr-mono">{n(s.count.n)}</b>
          <span className="sr-small sr-muted">{s.count.says}</span>
        </div>
      )}
      <Facts facts={s.facts} />
      {s.error === null && s.example === null ? null : (
        <div className="sr-stationrow">
          <div className="sr-mono sr-flowsource">
            {s.error ?? (s.example === null ? null : `one row · ${s.example.source}`)}
          </div>
          <RowLine row={s.example} />
        </div>
      )}
    </>
  )
}

/** A hop's label: its words, then its count in bold, then its facts, a line each. */
function HopLabel({ h }: { h: FlowHop }) {
  return (
    <>
      {h.label === null && h.count === null ? null : (
        <div>
          {h.label}
          {h.count === null ? null : <b>{n(h.count.n)}</b>}
        </div>
      )}
      {h.facts.map((f) => (
        <div key={f.label} className="sr-hopfact">
          {f.label} {f.text}
        </div>
      ))}
      {h.error === null ? null : <div className="sr-hopfact">{h.error}</div>}
    </>
  )
}

interface Measured {
  readonly stations: ReadonlyMap<string, number>
  readonly labels: ReadonlyMap<string, Box>
}

/**
 * Every station and label drawn once off screen at the size it draws on the map, so the
 * layout is given what each really takes: a station at the width its row gives it, which sets
 * its height. Measured again once the faces load, since a fallback face sets text to another
 * width.
 */
function useMeasured(steps: readonly FlowStep[], hops: readonly FlowHop[], width: number) {
  const ref = useRef<HTMLDivElement>(null)
  const [measured, setMeasured] = useState<Measured | null>(null)
  useLayoutEffect(() => {
    const read = () => {
      const el = ref.current
      if (el === null) return
      const stations = new Map<string, number>()
      const labels = new Map<string, Box>()
      for (const node of el.querySelectorAll<HTMLElement>('[data-step]'))
        stations.set(node.dataset['step'] ?? '', node.offsetHeight)
      for (const node of el.querySelectorAll<HTMLElement>('[data-hop-key]'))
        labels.set(node.dataset['hopKey'] ?? '', { w: node.offsetWidth, h: node.offsetHeight })
      setMeasured({ stations, labels })
    }
    read()
    let live = true
    void document.fonts.ready.then(() => live && read())
    return () => {
      live = false
    }
  }, [steps, hops, width])
  const probe = (
    <div ref={ref} className="sr-flowprobe" aria-hidden="true">
      {steps.map((s) => (
        <div key={s.name} data-step={s.name} className="sr-station" style={{ width }}>
          <Station s={s} n={1} end={false} />
        </div>
      ))}
      {hops.filter(labelled).map((h) => (
        <div
          key={hopKey(h.from, h.to)}
          data-hop-key={hopKey(h.from, h.to)}
          className="sr-hoplabel"
          style={{ maxWidth: MAP.labelWrap }}
        >
          <HopLabel h={h} />
        </div>
      ))}
    </div>
  )
  return { measured, probe }
}

/** The window's width, as the card lays it out. */
function useWidth() {
  const ref = useRef<HTMLDivElement | null>(null)
  const [w, setW] = useState(0)
  useLayoutEffect(() => {
    const ro = new ResizeObserver(() => setW(ref.current?.clientWidth ?? 0))
    if (ref.current !== null) ro.observe(ref.current)
    setW(ref.current?.clientWidth ?? 0)
    return () => ro.disconnect()
  }, [])
  return { ref, w }
}

/** How a wire is drawn: every one plain with no path lit, else ink on it and faded off it. */
function lookOf(lit: Lit | null) {
  return (w: Wire): WireLook => {
    if (lit === null) return { tone: 'off', faded: false, labelInk: false }
    const on = lit.hops.has(hopKey(w.from, w.to))
    return { tone: on ? 'on' : 'off', faded: !on, labelInk: on }
  }
}

/** The labels, drawn by the page rather than the kit, since one runs to several lines. */
function Labels({
  map,
  hops,
  look,
}: {
  map: MapLayout
  hops: ReadonlyMap<string, FlowHop>
  look: (w: Wire) => WireLook
}) {
  return map.wires.map((w) => {
    const h = hops.get(hopKey(w.from, w.to))
    if (h === undefined || w.label === null) return null
    const l = look(w)
    return (
      <div
        key={hopKey(w.from, w.to)}
        className="sr-hoplabel"
        data-lit={l.labelInk ? '' : undefined}
        style={{
          left: w.lx,
          top: w.ly,
          maxWidth: MAP.labelWrap,
        }}
      >
        {/* Only the words fade: faded whole, the label's ground would let a lit wire under
            it show through, and the label would read as naming that wire. */}
        <div style={{ opacity: l.faded ? MAP.fade : 1 }}>
          <HopLabel h={h} />
        </div>
      </div>
    )
  })
}

/** The map: its wires, their labels, and a station at each step. */
function Plane({
  map,
  hops,
  steps,
  order,
  lit,
  ends,
}: {
  map: MapLayout
  hops: ReadonlyMap<string, FlowHop>
  steps: ReadonlyMap<string, FlowStep>
  order: readonly string[]
  lit: Lit | null
  ends: ReadonlySet<string>
}) {
  const look = lookOf(lit)
  return (
    <>
      <FlowWires
        map={{ ...map, wires: map.wires.map((w) => ({ ...w, label: null })) }}
        look={look}
        fade={MAP.fade}
      />
      <Labels map={map} hops={hops} look={look} />
      <FlowStations map={map}>
        {(s) => {
          const step = steps.get(s.id)
          if (step === undefined) return null
          const on = lit === null || lit.steps.has(s.id)
          return (
            <div
              className="sr-station"
              data-lit={lit !== null && on ? '' : undefined}
              style={{ height: s.h, opacity: on ? 1 : MAP.fade }}
            >
              <Station s={step} n={order.indexOf(s.id) + 1} end={ends.has(s.id)} />
            </div>
          )
        }}
      </FlowStations>
    </>
  )
}

/**
 * A flow card's body: its steps in rows across the card, a flow with no hops joined in the
 * order written. The card grows to hold every row.
 */
export function Flow({
  steps,
  hops,
  paths,
}: {
  steps: readonly FlowStep[]
  hops: readonly FlowHop[]
  paths: readonly FlowPath[]
}) {
  const [chosen, setChosen] = useState('all')
  const graph = useMemo(() => graphOf(steps, hops), [steps, hops])
  const win = useWidth()
  const width = stationWidth(graph, win.w)
  const { measured, probe } = useMeasured(steps, hops, width)
  const map = useMemo(
    () =>
      measured === null || win.w === 0
        ? null
        : layoutRows(
            graph,
            win.w,
            (id) => measured.stations.get(id) ?? 0,
            (key) => measured.labels.get(key) ?? { w: 0, h: 0 },
          ),
    [graph, measured, win.w],
  )
  const byName = useMemo(() => new Map(steps.map((s) => [s.name, s])), [steps])
  const byKey = useMemo(() => new Map(hops.map((h) => [hopKey(h.from, h.to), h])), [hops])
  const ends = useMemo(() => endsOf(graph), [graph])
  const lit = lightPath(graph, paths.find((p) => p.name === chosen) ?? null)

  return (
    <div className="sr-flowmap">
      {probe}
      {paths.length === 0 ? null : (
        <ChipStrip
          label="Path"
          items={[
            { id: 'all', label: 'All' },
            ...paths.map((p) => ({ id: p.name, label: p.name })),
          ]}
          selected={chosen}
          onSelect={setChosen}
        />
      )}
      <div ref={win.ref} className="sr-flowwin">
        {map === null ? null : (
          <div className="sr-flowplane" style={{ width: map.w, height: map.h }}>
            <Plane
              map={map}
              hops={byKey}
              steps={byName}
              order={graph.order}
              lit={lit}
              ends={ends}
            />
          </div>
        )}
      </div>
    </div>
  )
}
