import type { FlowView, FoldedHunk, HunkLine } from '../view/model.ts'

/*
 * Where Split's map puts each station and draws each hop, ported from the flow round's
 * `graph()` and `place()` (`.atelier/2026-09/flow/2026-09-25-final/`). The view model
 * gives the ranks, loops and reading order, so `read` and the page agree on them; only
 * lanes and coordinates are worked out here. Plain TypeScript, so `node --test` can reach
 * it: Node cannot strip JSX.
 */

/** A station's size and the gaps between them, as the flow round settled them. */
export const STATION = { w: 168, h: 64 } as const
/**
 * A map with code is drawn wider, as the code-forms round settled it
 * (`.atelier/2026-09/code-forms/2026-09-27-final/in-the-box.tsx`): every station is 232px,
 * so a key line of about 30 characters fits one row, and a station with key lines grows
 * down to hold them. Its window widens from 420px to 540px.
 */
export const CODE_STATION_W = 232

/**
 * A station's key lines, set in 11px mono on 15px rows: its head (12px of padding, the
 * number and address, two lines of title), a rule and its gap (11px), then the rows. A line
 * wider than the station wraps at spaces under itself, 2ch in; the count of rows it takes
 * is worked out from the face's 0.6em advance, since the layout has no DOM to measure.
 */
export const STATION_CODE = { size: 11, row: 15, head: 61, rule: 11, pad: 2, mark: 8 } as const

/** A row of a station's code: a line, dedented with the rest of its hunk, or `⋯` between runs. */
export type StationRow =
  | { readonly kind: 'line'; readonly line: HunkLine; readonly text: string }
  | { readonly kind: 'gap' }

/**
 * The rows a station draws for its key lines: the new file's lines, removed ones left out,
 * each hunk dedented to its least-indented line, and `⋯` between runs and between hunks.
 */
export function stationRows(key: readonly FoldedHunk[]): StationRow[] {
  const out: StationRow[] = []
  for (const h of key) {
    if (h.state !== 'read') continue
    const runs = h.runs
      .map((r) => r.filter((l) => l.kind !== 'removed'))
      .filter((r) => r.length > 0)
    const cut = indentOf(runs.flat())
    for (const run of runs) {
      if (out.length > 0) out.push({ kind: 'gap' })
      for (const line of run) out.push({ kind: 'line', line, text: line.text.slice(cut) })
    }
  }
  return out
}

/** The indent every non-blank line shares, which a block of code is drawn without. */
export function indentOf(lines: readonly HunkLine[]): number {
  const ind = lines
    .filter((l) => l.text.trim() !== '')
    .map((l) => l.text.length - l.text.trimStart().length)
  return ind.length === 0 ? 0 : Math.min(...ind)
}

/** How tall a station of width `w` draws, with its key lines under its head. */
export function stationHeight(key: readonly FoldedHunk[], w: number): number {
  const rows = stationRows(key)
  if (rows.length === 0) return STATION.h
  const C = STATION_CODE
  const cpl = Math.max(8, Math.floor((w - 16 - 2 - C.mark) / (C.size * 0.6)))
  // A wrapped line hangs 2ch under itself, and breaks at a space, not at the last column.
  const taken = (n: number) => (n <= cpl ? 1 : 1 + Math.ceil((n - cpl + 6) / (cpl - 8)))
  const count = rows.reduce((sum, r) => sum + (r.kind === 'gap' ? 1 : taken(r.text.length)), 0)
  return C.head + C.rule + count * C.row + C.pad
}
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
 * A span's box, as the spans round settled it (`.atelier/2026-09/flow-spans/
 * 2026-09-26-final/frame.tsx`). Each level of nesting sits 6px further out than the one
 * inside it, not the rail's 8px, so two lanes and their boxes fit the 420px window. The
 * gap above a rank where spans open grows 18px for each, for its tab, and the gap below
 * one where they close 10px for each; a box's top sits 14px further up, and its bottom
 * 8px further down, for each box inside it that opens or closes on the same rank.
 */
const SPAN = { inset: 6, open: 18, close: 10, tab: 14, foot: 8, tabIn: 8 } as const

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
  /** Its size: every station of a map with code is wider, and one with key lines taller. */
  readonly w: number
  readonly h: number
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

/** A span's box, drawn under the hops and stations, with its name on a tab in its top edge. */
export interface Frame {
  readonly name: string
  readonly depth: number
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
  /**
   * How wide the tab may draw before it reaches the hops into the span's first rank,
   * which enter its stations at their middles. A longer name is cut with an ellipsis.
   */
  readonly tab: number
}

export interface MapLayout {
  readonly stations: readonly Station[]
  readonly wires: readonly Wire[]
  /** Outermost first. */
  readonly frames: readonly Frame[]
  readonly w: number
  readonly h: number
  /** How far left of the lanes the loops and their labels reach, which the pan's left bound makes room for. */
  readonly loops: number
}

/**
 * Lanes, rank by rank: a step takes its predecessor's lane, a fork's branches fan out
 * from it in reading order, so the map reads left to right as the column reads down, a
 * join takes the lowest lane its inputs offer, and a taken lane pushes a step one further
 * out.
 */
function lanes(flow: FlowView): Map<string, number> {
  const read = new Map(flow.steps.map((s, i) => [s.id, i]))
  const forward = flow.hops
    .filter((h) => !h.back)
    .toSorted((a, b) => (read.get(a.to) ?? 0) - (read.get(b.to) ?? 0))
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

/**
 * Where each rank sits down the map, with room opened between ranks where spans open and
 * close. `above` is the bottom of the plain 30px gap over a rank, and `below` its top
 * under one: hops turn and put their labels in that gap, clear of every tab and box edge.
 */
interface Rows {
  readonly top: (rank: number) => number
  /** The tallest station's height on a rank: where the rank's own gap below begins. */
  readonly height: (rank: number) => number
  readonly above: (rank: number) => number
  readonly below: (rank: number) => number
  readonly h: number
}

function rowsOf(flow: FlowView, rankCount: number, tall: (rank: number) => number): Rows {
  const rankOf = new Map(flow.steps.map((s) => [s.id, s.rank]))
  const ends = flow.spans.map((sp) => ({
    first: rankOf.get(sp.steps[0] ?? '') ?? 0,
    last: rankOf.get(sp.steps.at(-1) ?? '') ?? 0,
  }))
  const opens = (r: number) => ends.filter((e) => e.first === r).length
  const closes = (r: number) => ends.filter((e) => e.last === r).length
  const tops: number[] = []
  let y = 0
  for (let r = 0; r < rankCount; r++) {
    y += SPAN.open * opens(r)
    tops.push(y)
    y += tall(r) + SPAN.close * closes(r) + GAP.y
  }
  const top = (r: number) => tops[r] ?? 0
  return {
    top,
    height: tall,
    above: (r) => top(r) - SPAN.open * opens(r),
    below: (r) => top(r) + tall(r) + SPAN.close * closes(r),
    h: y - GAP.y,
  }
}

type Draft = Omit<Wire, 'head'>
type Hop = FlowView['hops'][number]

const overlaps = (a0: number, a1: number, b0: number, b1: number) => a0 < b1 && b0 < a1

/**
 * Where each station sits. A step outside every fork sits on the main line, centred over
 * the lanes. A rank a hop skips over is inside a fork even when all its steps are in lane
 * 0: centred, its step would stand across the lane the skipping hop needs to pass it by.
 */
function place(
  flow: FlowView,
  ranks: Rows,
  left: number,
  W: number,
  heightOf: (id: string) => number,
): { stations: Station[]; laneCount: number } {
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
      w: W,
      h: heightOf(s.id),
      title: s.row?.title ?? s.label?.text ?? '',
      n: s.n,
      rank: s.rank,
      lane: l,
      x: left + (main(s.rank) ? mid : l * (W + GAP.x)),
      y: ranks.top(s.rank),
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
  ranks: Rows,
  { x, lx }: { readonly x: number; readonly lx: number },
): Draft {
  const hemmed = (a: Station) => stations.some((o) => o.rank === a.rank && o.x < a.x)
  const sy = ranks.above(s.rank) - LOOP_INSET.y
  const ty = ranks.above(t.rank) - LOOP_INSET.y
  const out = hemmed(s)
    ? { d: `M${s.x + LOOP_INSET.x},${s.y} V${sy} H${x}`, y: sy }
    : { d: `M${s.x},${s.y + s.h / 2} H${x}`, y: s.y + s.h / 2 }
  const inn = hemmed(t)
    ? {
        d: `V${ty} H${t.x + LOOP_INSET.x} V${t.y - 1}`,
        y: ty,
        end: `${t.x + LOOP_INSET.x},${t.y - 1}`,
      }
    : { d: `V${t.y + t.h / 2} H${t.x - 1}`, y: t.y + t.h / 2, end: `${t.x - 1},${t.y + t.h / 2}` }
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
function stepWire(
  h: Hop,
  [s, t]: readonly [Station, Station],
  forward: readonly Hop[],
  ranks: Rows,
): Draft {
  const sx = s.x + s.w / 2
  const tx = t.x + t.w / 2
  const my = ranks.above(t.rank) - GAP.y / 2
  const d =
    Math.abs(sx - tx) < 1
      ? `M${sx},${s.y + s.h} V${t.y - 1}`
      : `M${sx},${s.y + s.h} V${my} H${tx} V${t.y - 1}`
  const join = forward.filter((x) => x.to === h.to).length > 1
  const alone = forward.filter((x) => x.from === h.from).length === 1
  const lx = !join ? tx : alone ? sx : (sx + tx) / 2
  const under = ranks.below(s.rank)
  const ly = join && alone ? under + (my - under) / 2 : my
  return { ...h, d, lx, ly, anchor: 'middle', end: `${tx},${t.y - 1}` }
}

/**
 * Hops that skip a rank. Each runs down a channel clear of every station it passes: the
 * target's lane, the source's, or else a channel right of them all, each one further out
 * than the last so two never share a line. Its label sits on the channel beside the first
 * rank it passes, which is where the channel was checked clear for it.
 */
function skipRouter(stations: readonly Station[], ranks: Rows, margin: number) {
  // Right of every box as well as every station, so a channel never runs along a box's edge.
  let right = Math.max(0, ...stations.map((s) => s.x + s.w)) + margin
  const channels: { x: number; from: number; to: number }[] = []
  const route = (h: Hop, [s, t]: readonly [Station, Station]): Draft => {
    const sx = s.x + s.w / 2
    const tx = t.x + t.w / 2
    const hw = h.label === null ? 0 : labelWidth(h.label) / 2
    const beside = (o: Station, x0: number, x1: number) =>
      overlaps(o.x - CLEAR, o.x + o.w + CLEAR, x0, x1)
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
        ? `M${sx},${s.y + s.h}`
        : `M${sx},${s.y + s.h} V${ranks.below(s.rank) + GAP.y / 2} H${cx}`
    const land =
      Math.abs(cx - tx) < 1
        ? `V${t.y - 1}`
        : `V${ranks.above(t.rank) - GAP.y / 2} H${tx} V${t.y - 1}`
    return {
      ...h,
      d: `${down} ${land}`,
      lx: cx,
      ly: ranks.top(s.rank + 1) + ranks.height(s.rank + 1) / 2,
      anchor: 'middle',
      end: `${tx},${t.y - 1}`,
    }
  }
  return { route, right: () => right }
}

/** Whether a flow's map draws code: whether any step names key lines. */
export const hasStationCode = (flow: FlowView): boolean =>
  flow.steps.some((s) => (s.code?.key.length ?? 0) > 0)

export function layoutMap(flow: FlowView): MapLayout {
  const W = hasStationCode(flow) ? CODE_STATION_W : STATION.w
  const heights = new Map(flow.steps.map((s) => [s.id, stationHeight(s.code?.key ?? [], W)]))
  const heightOf = (id: string) => heights.get(id) ?? STATION.h
  const rankCount = Math.max(0, ...flow.steps.map((s) => s.rank)) + 1
  const ranks = rowsOf(flow, rankCount, (r) =>
    Math.max(STATION.h, ...flow.steps.filter((s) => s.rank === r).map((s) => heightOf(s.id))),
  )
  // Room left and right for the outermost box, so the loops and skip channels run outside it.
  const margin =
    flow.spans.length === 0 ? 0 : (Math.max(...flow.spans.map((s) => s.depth)) + 1) * SPAN.inset
  const { stations, laneCount } = place(flow, ranks, margin, W, heightOf)
  const at = new Map(stations.map((s) => [s.id, s]))
  const forward = flow.hops.filter((h) => !h.back)

  // The loops run outside every lane and box, so their labels go further out still, where
  // no line or station can cover them: right-aligned just left of the outermost loop.
  const backs = flow.hops.filter((h) => h.back)
  const outer = -LOOP.first - Math.max(0, backs.length - 1) * LOOP.step
  const loopLabels = Math.max(
    0,
    ...backs.map((h) => (h.label === null ? 0 : CLEAR + labelWidth(h.label))),
  )
  let loops = 0
  const skips = skipRouter(stations, ranks, margin)

  const wires: Wire[] = []
  const heads = new Set<string>()
  for (const h of flow.hops) {
    const s = at.get(h.from)
    const t = at.get(h.to)
    if (s === undefined || t === undefined) continue
    const ends = [s, t] as const
    const w = h.back
      ? loopWire(h, ends, stations, ranks, {
          x: -LOOP.first - loops++ * LOOP.step,
          lx: outer - CLEAR,
        })
      : t.rank - s.rank > 1
        ? skips.route(h, ends)
        : stepWire(h, ends, forward, ranks)
    wires.push({ ...w, head: !heads.has(w.end) })
    heads.add(w.end)
  }

  const spread = spreadLabels(wires)
  const labelRight = Math.max(
    0,
    ...spread.flatMap((w) =>
      w.label === null || w.anchor !== 'middle' ? [] : [w.lx + labelWidth(w.label) / 2],
    ),
  )
  return {
    stations,
    wires: spread,
    frames: frames(flow, stations, margin),
    w: Math.max(
      2 * margin + laneCount * W + (laneCount - 1) * GAP.x,
      skips.right(),
      Math.ceil(labelRight),
    ),
    h: ranks.h,
    loops: loops === 0 ? 0 : -outer + loopLabels,
  }
}

/**
 * A label as it is packed: its wire's index, the centre it wants, its width, and where its
 * hop lands across the map, which orders the labels of one gap.
 */
interface Placed {
  readonly i: number
  readonly want: number
  readonly w: number
  readonly to: number
}

/**
 * Labels that share a gap, set apart where they would overlap. Each label sits over its
 * target or partway along a join's leg, and a label longer than the gap between lanes
 * runs into the one beside it: two thresholds would read as one run of words. Labels
 * that collide are packed side by side, `CLEAR` apart, centred where they wanted to be
 * together, which keeps each on its own leg of the bar the fork's hops share. A loop's
 * label is right-aligned in the column left of the lanes, where nothing else sits.
 */
function spreadLabels(wires: readonly Wire[]): Wire[] {
  const rows = new Map<number, Placed[]>()
  for (const [i, w] of wires.entries()) {
    if (w.label === null || w.anchor !== 'middle') continue
    const row = Math.round(w.ly)
    const to = Number.parseFloat(w.end)
    rows.set(row, [...(rows.get(row) ?? []), { i, want: w.lx, w: labelWidth(w.label), to }])
  }
  const lx = new Map([...rows.values()].flatMap(packRow))
  return wires.map((w, i) => {
    const x = lx.get(i)
    return x === undefined ? w : { ...w, lx: x }
  })
}

/** A run of labels packed side by side from `start`, `CLEAR` apart. */
interface Cluster {
  readonly items: readonly Placed[]
  readonly start: number
  readonly width: number
}

/**
 * Labels packed from the start that puts them, on average, nearest where each wanted to
 * be: the mean of each one's wanted centre less its offset in the run.
 */
function settle(items: readonly Placed[]): Cluster {
  let at = 0
  let sum = 0
  for (const it of items) {
    sum += it.want - (at + it.w / 2)
    at += it.w + CLEAR
  }
  return { items, start: sum / items.length, width: at - CLEAR }
}

/** Where each label of one gap sits, by its wire's index: clusters merged until none overlap. */
function packRow(row: readonly Placed[]): [number, number][] {
  const clusters: Cluster[] = []
  /*
   * In the order their hops land, not where they want to sit: a join's label wants the
   * middle of its leg, which can be over a sibling's target, and packed by that it would
   * trade places with the sibling's label and each would read as naming the other's hop.
   */
  for (const it of row.toSorted((a, b) => a.to - b.to || a.want - b.want)) {
    let cur = settle([it])
    let prev = clusters.at(-1)
    while (prev !== undefined && prev.start + prev.width + CLEAR > cur.start) {
      clusters.pop()
      cur = settle([...prev.items, ...cur.items])
      prev = clusters.at(-1)
    }
    clusters.push(cur)
  }
  // Packed runs keep clear of the map's left edge, where nothing makes room for them, and
  // one pushed right pushes the next.
  let floor = 0
  return clusters.flatMap((c) => {
    let at = Math.max(c.start, floor)
    floor = at + c.width + CLEAR
    return c.items.map((it): [number, number] => {
      const x = at + it.w / 2
      at += it.w + CLEAR
      return [it.i, x]
    })
  })
}

/**
 * Each span's box: its stations' bounding box, set out by its level. Boxes that open at
 * one rank stack their tops 14px apart, outermost highest, and boxes that close at one
 * stack their bottoms 8px apart, innermost highest.
 */
function frames(flow: FlowView, stations: readonly Station[], margin: number): Frame[] {
  const at = new Map(stations.map((s) => [s.id, s]))
  const rankOf = (id: string | undefined) => at.get(id ?? '')?.rank ?? 0
  const first = (sp: FlowView['spans'][number]) => rankOf(sp.steps[0])
  const last = (sp: FlowView['spans'][number]) => rankOf(sp.steps.at(-1))
  return flow.spans.flatMap((sp): Frame[] => {
    const held = sp.steps.flatMap((id) => at.get(id) ?? [])
    if (held.length === 0) return []
    const e = margin - sp.depth * SPAN.inset
    const x0 = Math.min(...held.map((s) => s.x)) - e
    const x1 = Math.max(...held.map((s) => s.x + s.w)) + e
    const y0 = Math.min(...held.map((s) => s.y))
    const y1 = Math.max(...held.map((s) => s.y + s.h))
    // The boxes inside this one that open, or close, on its own first or last rank.
    const opening = flow.spans.filter((o) => first(o) === first(sp) && o.depth > sp.depth)
    const closing = flow.spans.filter((o) => last(o) === last(sp) && o.depth > sp.depth)
    const top = y0 - SPAN.tab * (opening.length + 1)
    const bottom = y1 + SPAN.foot * (closing.length + 1)
    const entries = held.filter((s) => s.rank === first(sp)).map((s) => s.x + s.w / 2)
    const tabLeft = x0 + SPAN.tabIn
    return [
      {
        name: sp.name,
        depth: sp.depth,
        x: x0,
        y: top,
        w: x1 - x0,
        h: bottom - top,
        tab: Math.max(0, Math.min(x1 - SPAN.tabIn, ...entries.map((x) => x - CLEAR)) - tabLeft),
      },
    ]
  })
}

export interface Offset {
  readonly x: number
  readonly y: number
}

/**
 * The least a map is scaled to fit its window's width. A tree wider than the window is
 * drawn smaller rather than panned: panning follows the step being read, so the branches
 * beside it are off the edge exactly when the reader wants to see where the fork goes.
 * Scaled down, the map is the tree's shape, and the reading column beside it carries the
 * words; opened out, it fits the whole window, full size unless wider still. The shape still reads at 0.4, where a
 * four-way fork of plain stations fits the 420px window. A map wider still pans at 0.4.
 */
export const LEAST_FIT = 0.4

/** The scale a map is drawn at in a window `vw` wide: 1 if it fits, else what fits it. */
export function fitScale(map: MapLayout, vw: number): number {
  const need = map.w + map.loops
  const room = vw - 2 * PAN_BUFFER
  return need <= room ? 1 : Math.max(LEAST_FIT, room / need)
}

/**
 * Where the map may sit in a window `vw` × `vh`, drawn at `scale`. It never pans out of
 * view: it stops `PAN_BUFFER` past its own edge on every side, and the left buffer also
 * holds the loops. Along an axis the map fits, it does not pan at all and sits centred.
 */
export function panBounds(
  map: MapLayout,
  vw: number,
  vh: number,
  scale = 1,
): { fitsX: boolean; fitsY: boolean; bound: (o: Offset) => Offset } {
  const B = PAN_BUFFER
  const w = map.w * scale
  const h = map.h * scale
  const left = B + map.loops * scale
  const fitsX = w + left + B <= vw + 0.5
  const fitsY = h + 2 * B <= vh + 0.5
  return {
    fitsX,
    fitsY,
    bound: (o) => ({
      x: fitsX ? (vw - w + left - B) / 2 : Math.min(left, Math.max(vw - w - B, o.x)),
      y: fitsY ? (vh - h) / 2 : Math.min(B, Math.max(vh - h - B, o.y)),
    }),
  }
}

/**
 * The height of the map's pinned window: the map and its buffer when that is shorter
 * than the room it has. A short map in a window the page's height would sit centred
 * in empty space, far from the steps it maps.
 */
export function pinnedHeight(map: MapLayout, room: number, scale = 1): number {
  return Math.min(room, map.h * scale + 2 * PAN_BUFFER)
}

/**
 * How far down the window the reading line sits: the step whose top has passed it is the
 * one a map follows.
 */
export const READING_LINE = 0.33
