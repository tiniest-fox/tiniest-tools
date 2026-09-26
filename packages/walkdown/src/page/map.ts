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
/**
 * Where a loop leaves or enters a station from above, when another station sits to its
 * left: 12px in from its left edge, along a line 5px under the rank above. The middle of
 * the gap is where forward hops turn and put their labels, so a loop there would run
 * along them.
 */
const LOOP_INSET = { x: 12, y: GAP.y - 5 } as const
/** The clear space kept between a label and a line or station beside it. */
const CLEAR = 4

/**
 * A hop label's drawn width: `text-tag` in the mono face (11px, a 0.6em advance plus
 * 0.02em tracking) and `px-1`. The layout has no DOM to measure with, and the face is
 * monospaced, so counting characters is right to within a pixel.
 */
export function labelWidth(label: string): number {
  return Math.ceil(label.length * 6.82) + 8
}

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
  /** Where the label sits: its centre, or its right edge when `anchor` is `end`. */
  readonly lx: number
  readonly ly: number
  readonly anchor: 'middle' | 'end'
  /**
   * Where the wire ends. Hops into a join end at the same point, and only the first of
   * them draws the arrowhead there: stacked heads draw darker than one, and in two colours
   * when only one of the hops is lit.
   */
  readonly end: string
  readonly head: boolean
}

export interface MapLayout {
  readonly stations: readonly Station[]
  readonly wires: readonly Wire[]
  readonly w: number
  readonly h: number
  /** How far left of the lanes the loops and their labels reach, which the pan's left bound makes room for. */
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

type Draft = Omit<Wire, 'head'>
type Hop = FlowView['hops'][number]

const overlaps = (a0: number, a1: number, b0: number, b1: number) => a0 < b1 && b0 < a1

/**
 * Where each station sits. A step outside every fork sits on the main line, centred over
 * the lanes. A rank a hop skips over is inside a fork even when all its steps are in lane
 * 0: centred, its step would stand across the lane the skipping hop needs to pass it by.
 */
function place(flow: FlowView): { stations: Station[]; laneCount: number } {
  const { w: W, h: H } = STATION
  const lane = lanes(flow)
  const laneCount = Math.max(0, ...lane.values()) + 1
  const rankOf = new Map(flow.steps.map((s) => [s.id, s.rank]))
  const skipped = flow.hops
    .filter((h) => !h.back)
    .flatMap((h) => {
      const a = rankOf.get(h.from) ?? 0
      const b = rankOf.get(h.to) ?? 0
      return Array.from({ length: Math.max(0, b - a - 1) }, (_, i) => a + 1 + i)
    })
  const forked = [
    ...flow.steps.filter((s) => (lane.get(s.id) ?? 0) > 0).map((s) => s.rank),
    ...skipped,
  ]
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
  return { stations, laneCount }
}

/**
 * A loop, up the left edge outside every lane at `x`, its label right-aligned at `lx`. It
 * leaves from the source's left side and enters the target's, unless a station stands
 * beside it there: then it leaves or enters by the top, so it is never drawn behind that
 * station.
 */
function loopWire(
  h: Hop,
  [s, t]: readonly [Station, Station],
  stations: readonly Station[],
  x: number,
  lx: number,
): Draft {
  const H = STATION.h
  const hemmed = (a: Station) => stations.some((o) => o.rank === a.rank && o.x < a.x)
  const out = hemmed(s)
    ? { d: `M${s.x + LOOP_INSET.x},${s.y} V${s.y - LOOP_INSET.y} H${x}`, y: s.y - LOOP_INSET.y }
    : { d: `M${s.x},${s.y + H / 2} H${x}`, y: s.y + H / 2 }
  const inn = hemmed(t)
    ? {
        d: `V${t.y - LOOP_INSET.y} H${t.x + LOOP_INSET.x} V${t.y - 1}`,
        y: t.y - LOOP_INSET.y,
        end: `${t.x + LOOP_INSET.x},${t.y - 1}`,
      }
    : { d: `V${t.y + H / 2} H${t.x - 1}`, y: t.y + H / 2, end: `${t.x - 1},${t.y + H / 2}` }
  return {
    ...h,
    d: `${out.d} ${inn.d}`,
    lx,
    ly: (out.y + inn.y) / 2,
    anchor: 'end',
    end: inn.end,
  }
}

/**
 * A forward hop between neighbouring ranks: down, across the gap, and down into the
 * target. A join's label belongs to the branch it leaves, so it sits by the source: under
 * it, if that is its only hop out, or else partway along its own leg, clear of the labels
 * its siblings put above their targets.
 */
function stepWire(h: Hop, [s, t]: readonly [Station, Station], forward: readonly Hop[]): Draft {
  const { w: W, h: H } = STATION
  const sx = s.x + W / 2
  const tx = t.x + W / 2
  const my = t.y - GAP.y / 2
  const d =
    Math.abs(sx - tx) < 1
      ? `M${sx},${s.y + H} V${t.y - 1}`
      : `M${sx},${s.y + H} V${my} H${tx} V${t.y - 1}`
  const join = forward.filter((x) => x.to === h.to).length > 1
  const alone = forward.filter((x) => x.from === h.from).length === 1
  const lx = !join ? tx : alone ? sx : (sx + tx) / 2
  const ly = join && alone ? s.y + H + (my - s.y - H) / 2 : my
  return { ...h, d, lx, ly, anchor: 'middle', end: `${tx},${t.y - 1}` }
}

/**
 * Hops that skip a rank. Each runs down a channel clear of every station it passes: the
 * target's lane, the source's, or else a channel right of them all, each one further out
 * than the last so two never share a line. Its label sits on the channel beside the first
 * rank it passes, which is where the channel was checked clear for it.
 */
function skipRouter(stations: readonly Station[]) {
  const { w: W, h: H } = STATION
  let right = Math.max(0, ...stations.map((s) => s.x + W))
  const channels: { x: number; from: number; to: number }[] = []
  const route = (h: Hop, [s, t]: readonly [Station, Station]): Draft => {
    const sx = s.x + W / 2
    const tx = t.x + W / 2
    const hw = h.label === null ? 0 : labelWidth(h.label) / 2
    const beside = (o: Station, x0: number, x1: number) =>
      overlaps(o.x - CLEAR, o.x + W + CLEAR, x0, x1)
    const clear = (cx: number) =>
      stations.every(
        (o) =>
          o.rank <= s.rank ||
          o.rank >= t.rank ||
          (!beside(o, cx, cx + 1) && (o.rank !== s.rank + 1 || !beside(o, cx - hw, cx + hw))),
      ) &&
      channels.every((c) => Math.abs(c.x - cx) >= 1 || !overlaps(c.from, c.to, s.rank + 1, t.rank))
    let cx = [tx, sx].find(clear)
    if (cx === undefined) {
      cx = right + Math.max(GAP.x / 2, hw + CLEAR)
      right = cx + hw
    }
    channels.push({ x: cx, from: s.rank + 1, to: t.rank })
    const down =
      Math.abs(cx - sx) < 1
        ? `M${sx},${s.y + H}`
        : `M${sx},${s.y + H} V${s.y + H + GAP.y / 2} H${cx}`
    const land = Math.abs(cx - tx) < 1 ? `V${t.y - 1}` : `V${t.y - GAP.y / 2} H${tx} V${t.y - 1}`
    return {
      ...h,
      d: `${down} ${land}`,
      lx: cx,
      ly: s.y + H + GAP.y + H / 2,
      anchor: 'middle',
      end: `${tx},${t.y - 1}`,
    }
  }
  return { route, right: () => right }
}

export function layoutMap(flow: FlowView): MapLayout {
  const { w: W, h: H } = STATION
  const { stations, laneCount } = place(flow)
  const rankCount = Math.max(0, ...flow.steps.map((s) => s.rank)) + 1
  const at = new Map(stations.map((s) => [s.id, s]))
  const forward = flow.hops.filter((h) => !h.back)

  // The loops run outside every lane, so their labels go further out still, where no line
  // or station can cover them: right-aligned just left of the outermost loop.
  const backs = flow.hops.filter((h) => h.back)
  const outer = -LOOP.first - Math.max(0, backs.length - 1) * LOOP.step
  const loopLabels = Math.max(
    0,
    ...backs.map((h) => (h.label === null ? 0 : CLEAR + labelWidth(h.label))),
  )
  let loops = 0
  const skips = skipRouter(stations)

  const wires: Wire[] = []
  const heads = new Set<string>()
  for (const h of flow.hops) {
    const s = at.get(h.from)
    const t = at.get(h.to)
    if (s === undefined || t === undefined) continue
    const ends = [s, t] as const
    const w = h.back
      ? loopWire(h, ends, stations, -LOOP.first - loops++ * LOOP.step, outer - CLEAR)
      : t.rank - s.rank > 1
        ? skips.route(h, ends)
        : stepWire(h, ends, forward)
    wires.push({ ...w, head: !heads.has(w.end) })
    heads.add(w.end)
  }

  return {
    stations,
    wires,
    w: Math.max(laneCount * W + (laneCount - 1) * GAP.x, skips.right()),
    h: rankCount * H + (rankCount - 1) * GAP.y,
    loops: loops === 0 ? 0 : -outer + loopLabels,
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

/**
 * The height of the map's pinned window: the map and its buffer when that is shorter
 * than the room it has. A short map in a window the drawer's height would sit centred
 * in empty space, far from the steps it maps.
 */
export function pinnedHeight(map: MapLayout, room: number): number {
  return Math.min(room, map.h + 2 * PAN_BUFFER)
}
