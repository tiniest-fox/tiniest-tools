import type { FlowHop } from './graph.ts'
import type { MapLayout, MapStep, Station, Wire } from './layout.ts'

/*
 * A flow in rows that wrap, as stillroom's flow-wrap round settled it (`.atelier/2026-10/
 * stillroom-flow-wrap/2026-10-07-final/`): ranks read left to right, a fork's branches stack
 * down their rank's column, and when a row is full the next starts again at the left. The map
 * (`layout.ts`) keeps every rank on one line and pans when that is wider than its window; this
 * grows down instead, so a flow of any length fits its width. A hop between neighbouring
 * ranks of one row is a curve from side to side. Every other hop runs in the gutter under its
 * source's row, in a lane of its own: across a break that is the return wire, back to the
 * left and down into the next row. The result is a `MapLayout`, so `ui/flow` draws it as it
 * draws the map. Plain TypeScript, so `node --test` can reach it.
 */

export interface WrapInput {
  /** In reading order: a column stacks its steps down in this order. */
  readonly steps: readonly MapStep[]
  readonly hops: readonly FlowHop[]
}

/** What the tool decides: the width to fill and how its stations and gaps are sized. */
export interface WrapSizes {
  /** The whole width the rows fill, `pad` each side included. */
  readonly width: number
  /** Kept clear either side of the rows, where a return wire turns into a row's first station. */
  readonly pad: number
  /** A row takes another rank only while every station stays at least this wide. */
  readonly min: number
  /** Stations stretch to fill a row up to this, and past it a row ends short of the edge. */
  readonly max: number
  /** The gap between two ranks of a row: `label` when a labelled hop crosses it. */
  readonly gap: { readonly bare: number; readonly label: number }
  /** The least gap between two rows, which their return wires run in. */
  readonly rowGap: number
  /** Between two stations stacked in one rank's column. */
  readonly stack: number
}

/** What the tool measured once it knew the stations' width. */
export interface WrapDrawn {
  /** A station's height at `wrapRows`'s width, by its step's key. */
  readonly h: (id: string) => number
  /** A hop label's drawn size, which a gutter makes room for. */
  readonly label: (label: string) => { readonly w: number; readonly h: number }
}

export interface WrapRows {
  /** Each row's ranks, in order. */
  readonly rows: readonly (readonly number[])[]
  /** Every station's width, one for all rows so the columns line up down the flow. */
  readonly w: number
}

export interface WrapStation extends Station {
  readonly row: number
}

/** Wires in one gutter run 7px apart; a wire leaves its station 8px out, 3px further per lane. */
const LANE = { apart: 7, out: 8, step: 3 } as const
/** The radius a wire's corners are rounded to. */
const CORNER = 6
/** The clear space kept round a label in a gutter. */
const CLEAR = 4

const rankOfStep = (flow: WrapInput) => {
  const rank = new Map(flow.steps.map((s) => [s.id, s.rank]))
  return (id: string) => rank.get(id) ?? 0
}

/** The gap before rank `r`, from the rank before it. */
function gapsOf(flow: WrapInput, sizes: WrapSizes): (r: number) => number {
  const rank = rankOfStep(flow)
  const labelled = new Set(
    flow.hops
      .filter((h) => !h.back && h.label !== null && rank(h.to) === rank(h.from) + 1)
      .map((h) => rank(h.to)),
  )
  return (r) => (labelled.has(r) ? sizes.gap.label : sizes.gap.bare)
}

/**
 * The ranks cut into rows, greedily: each row takes ranks while every station stays `min`
 * wide, and the last may be short. A row never ends inside a fork — where more than one hop
 * would cross the break — when it can end before the fork instead; a fork wider than a whole
 * row breaks where the row is full, and its branches cross the break. Rows are not evened out:
 * the round tried it and chose against.
 */
export function wrapRows(flow: WrapInput, sizes: WrapSizes): WrapRows {
  if (flow.steps.length === 0) return { rows: [], w: sizes.max }
  const rank = rankOfStep(flow)
  const count = Math.max(...flow.steps.map((s) => s.rank)) + 1
  const forward = flow.hops.filter((h) => !h.back)
  const gap = gapsOf(flow, sizes)
  const inside = (r: number) =>
    forward.filter((h) => rank(h.from) < r && rank(h.to) >= r).length > 1
  const gaps = (row: readonly number[]) => row.slice(1).reduce((a, r) => a + gap(r), 0)
  const inner = sizes.width - 2 * sizes.pad
  const fits = (row: readonly number[]) => row.length * sizes.min + gaps(row) <= inner
  const rows: number[][] = []
  let cur = [0]
  for (let r = 1; r < count; r++) {
    const next = [...cur, r]
    if (fits(next)) {
      cur = next
      continue
    }
    let j = cur.length
    if (inside(r)) {
      j = cur.length - 1
      while (j > 0 && inside(cur[j] ?? 0)) j--
      /*
       * Carried to the next row, the whole fork has to fit there, to the first rank after `r`
       * that a break may come before. Checked only as far as `r`, a fork with one branch longer
       * than the other is carried, breaks after all, and leaves the row it left short.
       */
      let end = r
      while (end + 1 < count && inside(end + 1)) end++
      const fork = Array.from({ length: end - (cur[j] ?? 0) + 1 }, (_, i) => (cur[j] ?? 0) + i)
      if (j === 0 || !fits(fork)) j = cur.length
    }
    rows.push(cur.slice(0, j))
    cur = [...cur.slice(j), r]
  }
  rows.push(cur)
  // The tightest row sets it, which every row was cut to hold at `min`.
  const w = Math.min(sizes.max, ...rows.map((row) => (inner - gaps(row)) / row.length))
  return { rows, w: Math.max(0, Math.floor(w)) }
}

/** A polyline with its corners rounded, repeated points dropped. */
function rounded(points: readonly (readonly [number, number])[]): string {
  const pts = points.filter(
    (p, i) => i === 0 || p[0] !== points[i - 1]?.[0] || p[1] !== points[i - 1]?.[1],
  )
  const [first = [0, 0]] = pts
  let d = `M${first[0]},${first[1]}`
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i - 1] ?? first
    const [x, y] = pts[i] ?? first
    const [nx, ny] = pts[i + 1] ?? first
    const l1 = Math.hypot(x - px, y - py)
    const l2 = Math.hypot(nx - x, ny - y)
    const k = Math.min(CORNER, l1 / 2, l2 / 2)
    const a = [x - ((x - px) / l1) * k, y - ((y - py) / l1) * k]
    const b = [x + ((nx - x) / l2) * k, y + ((ny - y) / l2) * k]
    d += ` L${a.join(',')} Q${x},${y} ${b.join(',')}`
  }
  const [lx, ly] = pts.at(-1) ?? first
  return pts.length < 2 ? d : `${d} L${lx},${ly}`
}

/** One hop's run through a gutter: the gutter under row `g` (-1 above the first), and its lane. */
interface Run {
  readonly g: number
  readonly lane: number
}

/**
 * Which hops run in which gutters, each in the next free lane there. A hop between
 * neighbouring ranks of one row is a curve and runs in none; any other runs in the gutter
 * under its source's row, and one that reaches a row other than its own or the next also in
 * the gutter above its target's row. The first run carries its label.
 */
function gutterRuns(
  flow: WrapInput,
  rowAt: (id: string) => number,
  rank: (id: string) => number,
): {
  readonly runs: ReadonlyMap<FlowHop, readonly Run[]>
  readonly lanes: ReadonlyMap<number, number>
} {
  const lanes = new Map<number, number>()
  const take = (g: number): Run => {
    const lane = lanes.get(g) ?? 0
    lanes.set(g, lane + 1)
    return { g, lane }
  }
  const runs = new Map<FlowHop, readonly Run[]>()
  for (const h of flow.hops) {
    const [ra, rb] = [rowAt(h.from), rowAt(h.to)]
    if (!h.back && ra === rb && rank(h.to) === rank(h.from) + 1) continue
    const first = take(ra)
    runs.set(h, rb === ra || rb === ra + 1 ? [first] : [first, take(rb - 1)])
  }
  return { runs, lanes }
}

/** Where each row and gutter sits down the flow. */
interface Rows {
  readonly top: (row: number) => number
  readonly laneY: (run: Run) => number
  readonly h: number
}

/**
 * Each row's top, and each lane's line: a gutter has room for its lanes and the tallest label
 * on them, is never under `rowGap` between two rows, and takes no room above the first row or
 * under the last unless a wire runs there.
 */
function rowsDown(
  rowH: readonly number[],
  gutters: ReturnType<typeof gutterRuns>,
  label: (g: number) => number,
  rowGap: number,
): Rows {
  const gutterH = (g: number) => {
    const n = gutters.lanes.get(g) ?? 0
    const between = g >= 0 && g < rowH.length - 1 ? rowGap : 0
    if (n === 0) return between
    return Math.max(between, (n - 1) * LANE.apart + Math.max(label(g), LANE.apart) + 2 * CLEAR)
  }
  const tops: number[] = []
  let y = gutterH(-1)
  for (const [i, h] of rowH.entries()) {
    tops.push(y)
    y += h + gutterH(i)
  }
  const top = (row: number) => tops[row] ?? 0
  const gutterTop = (g: number) => (g < 0 ? 0 : top(g) + (rowH[g] ?? 0))
  const laneY = (run: Run) => {
    const n = gutters.lanes.get(run.g) ?? 1
    return gutterTop(run.g) + gutterH(run.g) / 2 + (run.lane - (n - 1) / 2) * LANE.apart
  }
  return { top, laneY, h: y }
}

/** A wire before its arrowhead is settled, with the gutter its label sits in. */
interface Draft {
  readonly wire: Omit<Wire, 'head'>
  readonly gutter: number | null
  readonly lw: number
}

/**
 * One hop's wire, from the middle of its source's right side to the middle of its target's
 * left. In a gutter, it leaves 8px out from its source, 3px further for each lane, and turns
 * into its target 8px before it. A loop back to an earlier row turns up the left margin, and a
 * hop past the next row down the right one, beyond `right`; either reaches its target from
 * the gutter above the target's row.
 */
function wireOf(
  h: FlowHop,
  [a, b]: readonly [WrapStation, WrapStation],
  runs: readonly Run[] | undefined,
  { laneY, pad, right, lw }: { laneY: Rows['laneY']; pad: number; right: number; lw: number },
): Draft {
  const y0 = a.y + a.h / 2
  const y1 = b.y + b.h / 2
  const x0 = a.x + a.w
  const x1 = b.x - 1
  const end = `${x1},${y1}`
  const [first, second] = runs ?? []
  if (first === undefined) {
    const m = (x0 + x1) / 2
    const d = `M${x0},${y0} C${m},${y0} ${m},${y1} ${x1},${y1}`
    return { wire: { ...h, d, lx: m, ly: (y0 + y1) / 2, anchor: 'middle', end }, gutter: null, lw }
  }
  const out = x0 + LANE.out + first.lane * LANE.step
  const into = b.x - LANE.out
  const g0 = laneY(first)
  const pts: [number, number][] = [
    [x0, y0],
    [out, y0],
    [out, g0],
  ]
  let turn = into
  if (second !== undefined) {
    const side = LANE.out + first.lane * LANE.step
    turn = b.row < a.row ? pad - side : right + side
    pts.push([turn, g0], [turn, laneY(second)], [into, laneY(second)])
  } else pts.push([into, g0])
  pts.push([into, y1], [x1, y1])
  const lx = (out + turn) / 2
  return {
    wire: { ...h, d: rounded(pts), lx, ly: g0, anchor: 'middle', end },
    gutter: first.g,
    lw,
  }
}

/** The flow in rows: every station placed, every hop routed. */
export function layoutWrap(
  flow: WrapInput,
  sizes: WrapSizes,
  drawn: WrapDrawn,
): MapLayout<WrapStation> {
  const { rows, w } = wrapRows(flow, sizes)
  const rank = rankOfStep(flow)
  const gap = gapsOf(flow, sizes)
  const rowOf = new Map(rows.flatMap((row, i) => row.map((r): [number, number] => [r, i])))
  const column = (r: number) => flow.steps.filter((s) => s.rank === r)
  const columnH = (r: number) =>
    column(r).reduce((a, s, i) => a + drawn.h(s.id) + (i === 0 ? 0 : sizes.stack), 0)
  const rowH = rows.map((row) => Math.max(0, ...row.map(columnH)))
  const colX = new Map<number, number>()
  for (const row of rows) {
    let x = sizes.pad
    for (const [j, r] of row.entries()) {
      if (j > 0) x += gap(r)
      colX.set(r, x)
      x += w
    }
  }

  const gutters = gutterRuns(flow, (id) => rowOf.get(rank(id)) ?? 0, rank)
  const label = (g: number) =>
    Math.max(
      0,
      ...[...gutters.runs].flatMap(([h, runs]) =>
        runs[0]?.g === g && h.label !== null ? [drawn.label(h.label).h] : [],
      ),
    )
  const down = rowsDown(rowH, gutters, label, sizes.rowGap)

  const stations = flow.steps.map((s): WrapStation => {
    const row = rowOf.get(s.rank) ?? 0
    const col = column(s.rank)
    const lane = col.findIndex((c) => c.id === s.id)
    const above = col.slice(0, lane).reduce((a, c) => a + drawn.h(c.id) + sizes.stack, 0)
    // Each column centred down its row, so a wire at a station's middle runs level.
    const y = down.top(row) + ((rowH[row] ?? 0) - columnH(s.rank)) / 2 + above
    const x = colX.get(s.rank) ?? 0
    return { id: s.id, w, h: drawn.h(s.id), rank: s.rank, lane, row, x, y }
  })
  const at = new Map(stations.map((s) => [s.id, s]))
  const right = Math.max(0, ...stations.map((s) => s.x + s.w))
  const drafts = flow.hops.flatMap((h): Draft[] => {
    const a = at.get(h.from)
    const b = at.get(h.to)
    if (a === undefined || b === undefined) return []
    const lw = h.label === null ? 0 : drawn.label(h.label).w
    return [
      wireOf(h, [a, b], gutters.runs.get(h), { laneY: down.laneY, pad: sizes.pad, right, lw }),
    ]
  })

  const lx = spreadGutters(drafts, sizes.width)
  const heads = new Set<string>()
  const wires: Wire[] = []
  for (const [i, { wire }] of drafts.entries()) {
    wires.push({ ...wire, lx: lx.get(i) ?? wire.lx, head: !heads.has(wire.end) })
    heads.add(wire.end)
  }
  return { stations, wires, frames: [], w: sizes.width, h: down.h, loops: 0 }
}

/**
 * Where each label that shares a gutter sits, by its draft's index: set side by side where
 * two would overlap, and kept inside the width. The lanes sit only 7px apart, far less than a
 * label is tall, so two labels in one gutter are apart across it or not at all.
 */
function spreadGutters(
  drafts: readonly {
    readonly wire: Pick<Wire, 'lx' | 'label'>
    readonly gutter: number | null
    readonly lw: number
  }[],
  width: number,
): Map<number, number> {
  const lx = new Map<number, number>()
  const gutters = new Set(drafts.flatMap((d) => (d.gutter === null ? [] : [d.gutter])))
  for (const g of gutters) {
    const items = [...drafts.entries()]
      .filter(([, d]) => d.gutter === g && d.wire.label !== null)
      .toSorted(([, a], [, b]) => a.wire.lx - b.wire.lx)
    let floor = Number.NEGATIVE_INFINITY
    const at = items.map(([i, d]): [number, number] => {
      const x = Math.max(d.wire.lx, floor + d.lw / 2)
      floor = x + d.lw / 2 + CLEAR
      return [i, x]
    })
    const over = Math.max(0, floor - CLEAR - width)
    for (const [i, x] of at) lx.set(i, x - over)
  }
  return lx
}
