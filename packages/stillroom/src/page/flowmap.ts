import { flowGraph, hopKey, lightRoute, type FlowGraph } from '@tiniestfox/kit/flow/graph'
import { layoutMap, turnMap, type MapLayout } from '@tiniestfox/kit/flow/layout'
import type { FlowHop, FlowPath, FlowStep } from '../experiment/model.ts'

/*
 * A forked flow card's map, as the flow-map round settled it (`.atelier/2026-10/
 * stillroom-flow-map/2026-10-05-final/`): the kit's layout turned across, so steps run left to
 * right and a fork stacks its branches down, with each gap between steps as wide as the
 * labels of the hops that cross it. The kit lays out down and then turns, so a label's height
 * is what it hands the layout as its width across the lanes, and its width sizes the gap.
 * Plain TypeScript, so `node --test` reaches what the page lights and where it puts things.
 */

/** The sizes the round settled, in pixels, and the zoom a wide map stops shrinking at. */
export const MAP = {
  /** Every station's width. */
  station: 240,
  /** Between two branches stacked down. */
  lanes: 12,
  /** A hop's label wraps at this width. */
  labelWrap: 120,
  /** Kept clear either side of a label in its gap. */
  labelRoom: 10,
  /** A gap that no labelled hop crosses. */
  bare: 36,
  /** The map's window is never taller. */
  maxH: 420,
  /** A map wider than its card shrinks to this, then pans. */
  floor: 0.75,
  /** What every station, hop and label off a lit path is drawn at. */
  fade: 0.3,
} as const

/** Whether a hop's label has anything to say: words, a count, a fact or why its count failed. */
export const labelled = (h: FlowHop): boolean =>
  h.label !== null || h.count !== null || h.facts.length > 0 || h.error !== null

/**
 * The card's graph. A hop's label, as the graph and layout carry it, is the hop's key: the
 * label the page draws is several lines, and the layout only needs to find its size.
 */
export function graphOf(steps: readonly FlowStep[], hops: readonly FlowHop[]): FlowGraph {
  return flowGraph({
    steps: steps.map((s) => s.name),
    hops: hops.map((h) => ({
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

/**
 * The map across. `station` is each station's drawn height by its step's name, and `label`
 * each labelled hop's drawn size by its key. The layout gives every station the tallest one's
 * room across the lanes, so a branch's wires run straight; the page draws each box at its own
 * height, centred in that room.
 */
export function layoutAcross(
  graph: FlowGraph,
  station: (name: string) => number,
  label: (key: string) => Box,
): MapLayout {
  const rank = (id: string) => graph.rank.get(id) ?? 0
  const tall = Math.max(0, ...graph.order.map(station))
  const ins = (id: string) => graph.hops.filter((h) => h.to === id).length
  const outs = (id: string) => graph.hops.filter((h) => h.from === id).length
  const gap = (r: number): number => {
    const crossing = graph.hops.flatMap((h) =>
      h.label === null || rank(h.from) !== r || rank(h.to) !== r + 1
        ? []
        : [
            /*
             * The kit puts a label halfway across its gap, but a hop into a join from a step
             * with no other hop out labels its own leg a quarter of the way across, so that
             * gap needs twice the label's width to keep it off the station it leaves.
             */
            ins(h.to) > 1 && outs(h.from) === 1
              ? 2 * (label(h.label).w + 2 * MAP.labelRoom)
              : label(h.label).w + 2 * MAP.labelRoom,
          ],
    )
    return crossing.length === 0 ? MAP.bare : Math.max(...crossing)
  }
  const down = layoutMap(
    {
      steps: graph.order.map((id) => ({ id, rank: rank(id) })),
      hops: graph.hops,
      spans: [],
    },
    {
      w: tall,
      h: () => MAP.station,
      gap: { x: MAP.lanes, y: MAP.bare },
      rankGap: gap,
      labelWidth: (key) => label(key).h,
    },
  )
  return turnMap(down)
}

/**
 * The zoom a map `w` wide draws at in a window `vw` wide: whole when it fits, else what fits
 * it, but never under the floor, past which it pans instead.
 */
export const zoomOf = (w: number, vw: number): number =>
  vw <= 0 || w <= 0 ? 1 : Math.max(MAP.floor, Math.min(1, vw / w))
