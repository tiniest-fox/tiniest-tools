import { flowGraph, hopKey, lightRoute, type FlowGraph } from '@tiniestfox/kit/flow/graph'
import type { MapLayout } from '@tiniestfox/kit/flow/layout'
import {
  layoutWrap,
  wrapRows,
  type WrapInput,
  type WrapSizes,
  type WrapStation,
} from '@tiniestfox/kit/flow/wrap'
import type { FlowHop, FlowPath, FlowStep } from '../experiment/model.ts'

/*
 * A flow card's map, as the flow-map round drew its stations and lighting (`.atelier/2026-10/
 * stillroom-flow-map/2026-10-05-final/`) and the flow-wrap round laid it out (`.atelier/
 * 2026-10/stillroom-flow-wrap/2026-10-07-final/`): the kit's rows that wrap, so steps run left
 * to right, a fork stacks its branches down, and a flow longer than its card goes on in the next
 * row rather than shrinking or panning. A flow with no hops is drawn the same way, its steps
 * joined in order. Plain TypeScript, so `node --test` reaches what the page lights and where it
 * puts things.
 */

/** The sizes the rounds settled, in pixels. */
export const MAP = {
  /** A row takes another step only while every station stays this wide. */
  narrowest: 160,
  /** Stations stretch to fill a row up to this. */
  widest: 280,
  /** Kept clear either side of the rows, where the return wires turn. */
  pad: 14,
  /** Between two branches stacked down. */
  lanes: 12,
  /** A hop's label wraps at this width. */
  labelWrap: 120,
  /** A gap that no labelled hop crosses. */
  bare: 36,
  /** A gap a labelled hop crosses: room for the label at its widest. */
  labelled: 130,
  /** Between two rows, where the return wires run. */
  rows: 44,
  /** What every station, hop and label off a lit path is drawn at. */
  fade: 0.3,
} as const

/** Whether a hop's label has anything to say: words, a count, a fact or why its count failed. */
export const labelled = (h: FlowHop): boolean =>
  h.label !== null || h.count !== null || h.facts.length > 0 || h.error !== null

/**
 * The card's graph, its steps joined in the order written when it has no hops. A hop's label,
 * as the graph and layout carry it, is the hop's key: the label the page draws is several
 * lines, and the layout only needs to find its size.
 */
export function graphOf(steps: readonly FlowStep[], hops: readonly FlowHop[]): FlowGraph {
  return flowGraph({
    steps: steps.map((s) => s.name),
    hops:
      hops.length === 0
        ? undefined
        : hops.map((h) => ({
            from: h.from,
            to: h.to,
            label: labelled(h) ? hopKey(h.from, h.to) : null,
          })),
  })
}

/** What a lit path lights, by step name and by `hopKey`; `null` when every step is drawn. */
export interface Lit {
  readonly steps: ReadonlySet<string>
  readonly hops: ReadonlySet<string>
}

/**
 * The steps and hops a path lights. A path's steps are a route, each joined to the next by a
 * hop, which `check` holds it to, so the hops it took are those pairs: lit by both ends alone,
 * a path through one side of a fork that rejoins would light the other side's hop as well.
 */
export function lightPath(graph: FlowGraph, path: FlowPath | null): Lit | null {
  if (path === null) return null
  const taken = path.steps.slice(1).map((to, i) => ({ from: path.steps[i] ?? '', to }))
  const route = lightRoute(graph, graph.order, path.steps, taken)
  return { steps: new Set(route.steps), hops: route.hops }
}

/** The steps no hop leaves, whose number is filled with the accent. */
export const endsOf = (graph: FlowGraph): ReadonlySet<string> =>
  new Set(graph.order.filter((id) => !graph.hops.some((h) => h.from === id)))

/** A drawn size, as the page measured it. */
export interface Box {
  readonly w: number
  readonly h: number
}

const inputOf = (graph: FlowGraph): WrapInput => ({
  steps: graph.order.map((id) => ({ id, rank: graph.rank.get(id) ?? 0 })),
  hops: graph.hops,
})

const sizesOf = (width: number): WrapSizes => ({
  width,
  pad: MAP.pad,
  min: MAP.narrowest,
  max: MAP.widest,
  gap: { bare: MAP.bare, label: MAP.labelled },
  rowGap: MAP.rows,
  stack: MAP.lanes,
})

/** Every station's width in a card `width` wide, which the page measures its stations at. */
export const stationWidth = (graph: FlowGraph, width: number): number =>
  wrapRows(inputOf(graph), sizesOf(width)).w

/**
 * The map in rows across a card `width` wide. `station` is each station's drawn height at
 * `stationWidth` by its step's name, and `label` each labelled hop's drawn size by its key.
 */
export function layoutRows(
  graph: FlowGraph,
  width: number,
  station: (name: string) => number,
  label: (key: string) => Box,
): MapLayout<WrapStation> {
  return layoutWrap(inputOf(graph), sizesOf(width), { h: station, label })
}
