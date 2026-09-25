import type { FlowView } from '../view/model.ts'

/*
 * Where Split's map puts each station and draws each hop, ported from the flow round's
 * `graph()` and `place()` (`.atelier/2026-09/flow/2026-09-25-final/`). The view model
 * gives the ranks, loops and reading order, so `read` and the page agree on them; only
 * lanes and coordinates are worked out here. Plain TypeScript, so `node --test` can reach
 * it: Node cannot strip JSX.
 */

/** A station's size and the gaps between them, as the flow round settled them. */
export const STATION = { w: 168, h: 64 } as const
const GAP = { x: 28, y: 30 } as const
/** How far past its own edge the map may be dragged, on every side. */
export const PAN_BUFFER = 24
/** Each loop runs a further 8px out to the left of the lanes, starting 14px out. */
const LOOP = { first: 14, step: 8 } as const

export interface Station {
  readonly id: string
  /** A claim's title, or a label step's words. */
  readonly title: string
  /** Null for a label step: a station with no address. */
  readonly n: number | null
  readonly rank: number
  readonly lane: number
  readonly x: number
  readonly y: number
}

export interface Wire {
  readonly from: string
  readonly to: string
  readonly d: string
  readonly back: boolean
  readonly label: string | null
  /** Where the label sits. */
  readonly lx: number
  readonly ly: number
}

export interface MapLayout {
  readonly stations: readonly Station[]
  readonly wires: readonly Wire[]
  readonly w: number
  readonly h: number
  /** How far left of the lanes the loops reach, which the pan's left bound makes room for. */
  readonly loops: number
}

/**
 * Lanes, rank by rank: a step takes its predecessor's lane, a fork's branches fan out
 * from it in the order written, a join takes the lowest lane its inputs offer, and a
 * taken lane pushes a step one further out.
 */
function lanes(flow: FlowView): Map<string, number> {
  const forward = flow.hops.filter((h) => !h.back)
  const lane = new Map<string, number>()
  const ranks = Math.max(0, ...flow.steps.map((s) => s.rank)) + 1
  for (let r = 0; r < ranks; r++) {
    const taken = new Set<number>()
    for (const s of flow.steps.filter((x) => x.rank === r)) {
      const ins = forward.filter((h) => h.to === s.id)
      let want =
        ins.length === 0
          ? 0
          : Math.min(
              ...ins.map((h) => {
                const siblings = forward.filter((x) => x.from === h.from)
                return (lane.get(h.from) ?? 0) + siblings.findIndex((x) => x.to === s.id)
              }),
            )
      while (taken.has(want)) want++
      taken.add(want)
      lane.set(s.id, want)
    }
  }
  return lane
}

export function layoutMap(flow: FlowView): MapLayout {
  const { w: W, h: H } = STATION
  const lane = lanes(flow)
  const laneCount = Math.max(0, ...lane.values()) + 1
  const rankCount = Math.max(0, ...flow.steps.map((s) => s.rank)) + 1

  // A step outside every fork sits on the main line, centred over the lanes.
  const forked = flow.steps.filter((s) => (lane.get(s.id) ?? 0) > 0).map((s) => s.rank)
  const lo = Math.min(...forked)
  const hi = Math.max(...forked)
  const main = (rank: number) => forked.length === 0 || rank < lo || rank > hi
  const mid = ((laneCount - 1) * (W + GAP.x)) / 2

  const stations = flow.steps.map((s): Station => {
    const l = lane.get(s.id) ?? 0
    return {
      id: s.id,
      title: s.row?.title ?? s.label?.text ?? '',
      n: s.n,
      rank: s.rank,
      lane: l,
      x: main(s.rank) ? mid : l * (W + GAP.x),
      y: s.rank * (H + GAP.y),
    }
  })
  const at = new Map(stations.map((s) => [s.id, s]))

  const into = (id: string) => flow.hops.filter((h) => h.to === id && !h.back).length
  let loops = 0
  const wires = flow.hops.flatMap((h): Wire[] => {
    const s = at.get(h.from)
    const t = at.get(h.to)
    if (s === undefined || t === undefined) return []
    if (h.back) {
      // Out of the source's left side, up the left edge outside every lane, into the target.
      const x = -LOOP.first - loops++ * LOOP.step
      const sy = s.y + H / 2
      const ty = t.y + H / 2
      return [
        {
          ...h,
          d: `M${s.x},${sy} H${x} V${ty} H${t.x - 1}`,
          lx: (x + s.x) / 2,
          ly: sy,
        },
      ]
    }
    const sx = s.x + W / 2
    const tx = t.x + W / 2
    const my = t.y - GAP.y / 2
    const d =
      Math.abs(sx - tx) < 1
        ? `M${sx},${s.y + H} V${t.y - 1}`
        : `M${sx},${s.y + H} V${my} H${tx} V${t.y - 1}`
    // A join's label belongs to the branch it leaves, so it sits by the source.
    const atSource = into(h.to) > 1
    return [
      {
        ...h,
        d,
        lx: atSource ? sx : tx,
        ly: atSource ? s.y + H + (my - s.y - H) / 2 : my,
      },
    ]
  })

  return {
    stations,
    wires,
    w: laneCount * W + (laneCount - 1) * GAP.x,
    h: rankCount * H + (rankCount - 1) * GAP.y,
    loops: loops === 0 ? 0 : LOOP.first + (loops - 1) * LOOP.step,
  }
}

export interface Offset {
  readonly x: number
  readonly y: number
}

/**
 * Where the map may sit in a window `vw` × `vh`. It never pans out of view: it stops
 * `PAN_BUFFER` past its own edge on every side, and the left buffer also holds the loops.
 * Along an axis the map fits, it does not pan at all and sits centred.
 */
export function panBounds(
  map: MapLayout,
  vw: number,
  vh: number,
): { fitsX: boolean; fitsY: boolean; bound: (o: Offset) => Offset } {
  const B = PAN_BUFFER
  const left = B + map.loops
  const fitsX = map.w + left + B <= vw
  const fitsY = map.h + 2 * B <= vh
  return {
    fitsX,
    fitsY,
    bound: (o) => ({
      x: fitsX ? (vw - map.w + left - B) / 2 : Math.min(left, Math.max(vw - map.w - B, o.x)),
      y: fitsY ? (vh - map.h) / 2 : Math.min(B, Math.max(vh - map.h - B, o.y)),
    }),
  }
}
