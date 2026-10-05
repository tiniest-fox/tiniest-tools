import type { MapLayout as KitLayout, Station as KitStation } from '@tiniestfox/kit/flow/layout'
import { layoutMap as layoutFlow } from '@tiniestfox/kit/flow/layout'
import type { FlowView, FoldedHunk, HunkLine } from '../view/model.ts'

/*
 * Split's map: what walkdown's stations hold and how big that makes them, handed to the
 * kit's flow base (`@tiniestfox/kit/flow/layout`), which places the stations and routes the
 * hops. The view model gives the ranks, loops and reading order, so `read` and the page
 * agree on them. Plain TypeScript, so `node --test` can reach it: Node cannot strip JSX.
 */

/** A station's size and the gaps between them, as the flow round settled them. */
export const STATION = { w: 168, h: 64 } as const
/**
 * A map with code is drawn wider, as the code-forms round settled it
 * (`.atelier/2026-09/code-forms/2026-09-27-final/in-the-box.tsx`): every station is 232px,
 * so a key line of about 30 characters fits one row, and a station with key lines grows
 * down to hold them.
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
/** How far past its own edge the map may be dragged, on every side. */
export const PAN_BUFFER = 24

/** A station as walkdown draws it: the kit's placement, with its claim's title and number. */
export interface Station extends KitStation {
  /** A claim's title, or a label step's words. */
  readonly title: string
  /** Null for a label step: a station with no address. */
  readonly n: number | null
}

export type MapLayout = KitLayout<Station>

/** Whether a flow's map draws code: whether any step names key lines. */
export const hasStationCode = (flow: FlowView): boolean =>
  flow.steps.some((s) => (s.code?.key.length ?? 0) > 0)

/**
 * Split's map, laid out by the kit's flow base: every station the same width, wider when the
 * map draws code, and each as tall as its key lines need.
 */
export function layoutMap(flow: FlowView): MapLayout {
  const W = hasStationCode(flow) ? CODE_STATION_W : STATION.w
  const heights = new Map(flow.steps.map((s) => [s.id, stationHeight(s.code?.key ?? [], W)]))
  const map = layoutFlow(flow, { w: W, h: (id) => heights.get(id) ?? STATION.h })
  const byId = new Map(flow.steps.map((s) => [s.id, s]))
  return {
    ...map,
    stations: map.stations.map((s): Station => {
      const step = byId.get(s.id)
      return {
        ...s,
        title: step?.row?.title ?? step?.label?.text ?? '',
        n: step?.n ?? null,
      }
    }),
  }
}

export interface Offset {
  readonly x: number
  readonly y: number
}

/**
 * The narrowest a station is drawn, as the second-run round settled it: a map wider than
 * its window is drawn smaller to fit, but never past this. Below it a station's title stops
 * reading, so past it the map holds the size and pans instead, following the step being read.
 * A plain station is this wide already, so only a map with code, whose stations are wider,
 * is ever drawn smaller.
 */
export const LEAST_STATION = 168

/**
 * The scale a map is drawn at in a window `vw` wide: 1 if it fits, else what fits it, but
 * never so small that a station is narrower than `LEAST_STATION`.
 */
export function fitScale(map: MapLayout, vw: number): number {
  const need = map.w + map.loops
  const room = vw - 2 * PAN_BUFFER
  if (need <= room) return 1
  const station = map.stations[0]?.w ?? STATION.w
  return Math.min(1, Math.max(LEAST_STATION / station, room / need))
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
