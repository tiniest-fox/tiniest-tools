import type { ReactNode } from 'react'
import type { Figure } from '../record/schema.ts'
import { stepLetters } from '../view/letters.ts'
import type {
  AtlasEntry,
  AtlasView,
  CodeBar,
  CompareRow,
  FlowView,
  Picture,
  Preview,
  Step,
  WalkView,
} from '../view/model.ts'
import { compareView } from '../view/model.ts'
import type { Run, ShownText } from '../view/whitespace.ts'
import { layoutMap } from './map.ts'

/*
 * A figure drawn small, from its own numbers, as the thumbnails round settled it
 * (`.atelier/2026-09/thumbnails/2026-09-26-final/lettered-v2.tsx`): a flow's real steps,
 * hops, loops and spans; a table's headings and every cell's length; a before-after's two
 * texts; code as a bar per file. Shift, excerpt and image, which the round never drew, are
 * drawn from their own content too: panes as a before-after's, and an image shrunk. A
 * gallery is its first shot, shrunk as an image is. A comparison is drawn by the table's
 * rule: its grey label column, the line down its middle, and each verdict a bar against it.
 * An atlas is its rail of names beside the first entry's card, drawn from its own entries.
 *
 * A part carries up to six letters in 7px mono wherever its box can hold them, and none
 * where it cannot, so the tiles are usually unlettered. A thumbnail carries `data-thumb`
 * and never `data-figure`: `walkdown audit` shoots every `data-figure` as a figure.
 */

/** The letters' size, and the gap a part keeps around them. */
const PX = 7

/** Markdown's words without its marks, for measuring: a link keeps its words, not its target. */
const textOf = (markdown: string): string =>
  markdown.replace(/\]\([^)]*\)/g, '').replace(/[`*_[\]#>]/g, '')
/** A mono letter's advance at `PX`. */
const wide = (s: string): number => s.length * PX * 0.62

export function Thumb({ preview, w, h }: { preview: Preview; w: number; h: number }) {
  const type = preview.type === 'figure' ? preview.figure.type : preview.type
  const picture = pictureOf(preview)
  return (
    <div
      data-thumb={type}
      aria-hidden="true"
      className="relative shrink-0 overflow-hidden border border-rule bg-ground"
      style={{ width: w, height: h }}
    >
      {picture !== null ? (
        <img src={picture} alt="" className="h-full w-full object-contain" />
      ) : (
        <svg width={w} height={h} className="absolute inset-0 font-mono">
          {drawing(preview, w, h)}
        </svg>
      )}
    </div>
  )
}

/** The file an image or a gallery is drawn from, shrunk: a gallery's first shot. */
function pictureOf(p: Preview): string | null {
  if (p.type !== 'figure') return null
  if (p.figure.type === 'image') return p.figure.src
  if (p.figure.type === 'gallery') return p.figure.groups[0]?.shots[0]?.src ?? null
  return null
}

function drawing(p: Preview, w: number, h: number): ReactNode {
  if (p.type === 'flow') {
    return p.flow.shape === 'fan' ? (
      <FanThumb flow={p.flow} w={w} h={h} />
    ) : p.flow.shape === 'rail' ? (
      <RailThumb flow={p.flow} w={w} h={h} />
    ) : (
      <SplitThumb flow={p.flow} w={w} h={h} />
    )
  }
  if (p.type === 'walkthrough') return <WalkThumb walk={p.walk} w={w} h={h} />
  if (p.type === 'atlas') return <AtlasThumb atlas={p.atlas} w={w} h={h} />
  if (p.type === 'code') return <CodeThumb files={p.files} w={w} h={h} />
  return <FigureThumb figure={p.figure} shown={p.shown} w={w} h={h} />
}

// ── atlases ──────────────────────────────────────────────────────────────

/**
 * An atlas as it opens: one frame, the rail on the left with a bar per name as long as the
 * name, under a muted bar per group, the first lit with its ink bar; and beside it the first
 * entry's card, its header on `raised`, its name in ink, its line muted, then a label and a
 * value per attribute and a box for its excerpt. Names that do not fit are left off the foot.
 */
/** Where an atlas thumbnail's frame sits, and how its rail's rows are spaced. */
interface AtlasBox {
  readonly pad: number
  readonly fw: number
  readonly fh: number
  readonly rail: number
  readonly headH: number
}

/** The rail's names, under a muted bar per group, the first lit; those past the foot left off. */
function atlasRail(atlas: AtlasView, box: AtlasBox): ReactNode[] {
  const { pad, fh, rail, headH } = box
  const pitch = Math.max(3, Math.min(7, (fh - headH - 2) / Math.max(1, atlas.entries.length * 1.4)))
  const bar = Math.max(0.8, Math.min(2, pitch * 0.35))
  const longest = Math.max(1, ...atlas.entries.map((e) => e.row.title.length))
  const rows: ReactNode[] = []
  let y = pad + headH + 2
  let group: string | null = null
  for (const [i, e] of atlas.entries.entries()) {
    const heads = e.group !== null && e.group !== group
    group = e.group
    if (y + (heads ? 2 : 1) * pitch > pad + fh) break
    if (heads) {
      rows.push(
        <rect
          key={`g${i}`}
          x={pad + 3}
          y={y + pitch * 0.4}
          width={Math.min(rail - 6, e.group.length * 0.9 + 3)}
          height={bar * 0.7}
          className="fill-muted/60"
        />,
      )
      y += pitch
    }
    if (i === 0) {
      rows.push(
        <g key="lit">
          <rect x={pad} y={y} width={rail} height={pitch} className="fill-raised" />
          <rect x={pad} y={y} width={1} height={pitch} className="fill-ink" />
        </g>,
      )
    }
    rows.push(
      <rect
        key={i}
        x={pad + 3}
        y={y + (pitch - bar) / 2}
        width={Math.max(3, (e.row.title.length / longest) * (rail - 8))}
        height={bar}
        className={i === 0 ? 'fill-ink' : 'fill-ink/60'}
      />,
    )
    y += pitch
  }
  return rows
}

/** The first entry's card: its name, two lines, a label and a value per attribute, its excerpt. */
function atlasCard(first: AtlasEntry | undefined, box: AtlasBox): ReactNode[] {
  const { pad, fw, fh, rail, headH } = box
  const cx = pad + rail + 4
  const cw = fw - rail - 8
  let cy = pad + headH + 3
  const card: ReactNode[] = [
    <rect key="name" x={cx} y={cy} width={cw * 0.4} height={2.5} className="fill-ink" />,
  ]
  cy += 5
  for (const k of [0, 1]) {
    card.push(
      <rect
        key={`line${k}`}
        x={cx}
        y={cy}
        width={cw * (k === 0 ? 0.9 : 0.55)}
        height={1.2}
        className="fill-muted/60"
      />,
    )
    cy += 3
  }
  cy += 2
  const facts = first?.values.length ?? 0
  for (let k = 0; k < facts && cy + 3 < pad + fh; k++) {
    card.push(
      <g key={`fact${k}`}>
        <rect x={cx} y={cy} width={cw * 0.2} height={1.2} className="fill-muted/60" />
        <rect
          x={cx + cw * 0.28}
          y={cy}
          width={cw * (0.6 - k * 0.1)}
          height={1.2}
          className="fill-ink/60"
        />
      </g>,
    )
    cy += 3.5
  }
  cy += 2
  if (first !== undefined && first.excerpt !== null && cy + 6 < pad + fh) {
    card.push(
      <rect
        key="code"
        x={cx}
        y={cy}
        width={cw}
        height={Math.min(12, pad + fh - cy - 2)}
        strokeWidth={0.5}
        className="fill-none stroke-rule-strong"
      />,
    )
  }
  return card
}

function AtlasThumb({ atlas, w, h }: { atlas: AtlasView; w: number; h: number }) {
  const pad = 4
  const fw = w - 2 * pad
  const fh = h - 2 * pad
  const box: AtlasBox = { pad, fw, fh, rail: Math.round(fw * 0.32), headH: Math.min(6, fh * 0.1) }
  return (
    <g>
      <rect x={pad} y={pad} width={fw} height={box.headH} className="fill-raised" />
      {atlasRail(atlas, box)}
      {atlasCard(atlas.entries.at(0), box)}
      <rect
        x={pad}
        y={pad}
        width={fw}
        height={fh}
        strokeWidth={1}
        className="fill-none stroke-rule-strong"
      />
      <line
        x1={pad + box.rail}
        x2={pad + box.rail}
        y1={pad}
        y2={pad + fh}
        strokeWidth={0.5}
        className="stroke-rule"
      />
      <line
        x1={pad}
        x2={pad + fw}
        y1={pad + box.headH}
        y2={pad + box.headH}
        strokeWidth={0.5}
        className="stroke-rule"
      />
    </g>
  )
}

// ── walkthroughs ──────────────────────────────────────────────────────────

/**
 * A walkthrough as its figure stands at its first question: the trail over it, the step's
 * heading and a card per option on the left, and the table beside it with a line per row.
 */
function WalkThumb({ walk, w, h }: { walk: WalkView; w: number; h: number }) {
  const fork = walk.steps.find((s) => s.options.length > 1) ?? walk.steps.at(0)
  const cards = Math.max(1, fork?.options.length ?? 1)
  const rows = Math.min(5, walk.table?.rows.length ?? 0)
  const top = PAD + 5
  const split = walk.table === null ? w - PAD : PAD + (w - 2 * PAD) * 0.58
  const cw = (split - PAD - 2 * (cards - 1)) / cards
  const ch = Math.max(6, Math.min(16, (h - top) * 0.3))
  const cy = h - PAD - ch
  const tx = split + 4
  const tw = w - PAD - tx
  const th = Math.min(h - top - PAD - 3, 8 + rows * 5)
  return (
    <g>
      <line
        x1={PAD}
        x2={w - PAD}
        y1={top}
        y2={top}
        strokeWidth={1}
        className="stroke-rule-strong"
      />
      <rect x={PAD} y={top + 5} width={(split - PAD) * 0.7} height={4} className="fill-ink" />
      <rect
        x={PAD}
        y={top + 12}
        width={(split - PAD) * 0.5}
        height={2}
        className="fill-rule-strong"
      />
      {Array.from({ length: cards }, (_, i) => (
        <rect
          key={i}
          x={PAD + i * (cw + 2)}
          y={cy}
          width={cw}
          height={ch}
          fill="none"
          strokeWidth={1}
          className="stroke-ink"
        />
      ))}
      {walk.table !== null && (
        <g>
          <rect
            x={tx}
            y={top + 4}
            width={tw}
            height={th}
            fill="none"
            strokeWidth={1.5}
            className="stroke-ink"
          />
          {Array.from({ length: rows }, (_, i) => (
            <line
              key={i}
              x1={tx + 3}
              x2={tx + tw - 3}
              y1={top + 10 + i * 5}
              y2={top + 10 + i * 5}
              strokeWidth={1}
              className="stroke-rule-strong"
            />
          ))}
        </g>
      )}
    </g>
  )
}

// ── flows ─────────────────────────────────────────────────────────────────

const PAD = 6
/** Ranks sit at most this far apart, so a short flow is drawn compact in the middle. */
const PITCH = 22

/** A step's letters: a claim's last dotted part, or a label's first words. */
const lettersOf = (s: Step): string => (s.row === null ? s.id.slice(0, 6) : stepLetters(s.id))

const hot = (s: Step | undefined): boolean => s?.row?.kind === 'breaking'

/** Where each rank's middle sits: `n` ranks, at most `PITCH` apart, centred in `h`. */
function rankYs(n: number, h: number, part: number): number[] {
  const room = h - 2 * PAD - part
  const pitch = n > 1 ? Math.min(PITCH, room / (n - 1)) : 0
  const top = PAD + part / 2 + (room - pitch * (n - 1)) / 2
  return Array.from({ length: n }, (_, i) => top + i * pitch)
}

/** A box around the parts a span holds, set out 2px further for each span inside it. */
function spanBoxes(
  flow: FlowView,
  box: ReadonlyMap<string, { x: number; y: number; w: number; h: number }>,
): ReactNode[] {
  return flow.spans.map((sp) => {
    const parts = sp.steps.flatMap((id) => box.get(id) ?? [])
    if (parts.length === 0) return null
    const inside = flow.spans.filter(
      (o) => o.depth > sp.depth && o.steps.every((id) => sp.steps.includes(id)),
    )
    const out = 2 + 2 * Math.max(0, ...inside.map((o) => o.depth - sp.depth))
    const x = Math.min(...parts.map((b) => b.x)) - out
    const y = Math.min(...parts.map((b) => b.y)) - out
    const r = Math.max(...parts.map((b) => b.x + b.w)) + out
    const b = Math.max(...parts.map((p) => p.y + p.h)) + out
    return (
      <rect
        key={sp.name}
        x={x}
        y={y}
        width={r - x}
        height={b - y}
        fill="none"
        strokeWidth={1}
        className="stroke-ink"
      />
    )
  })
}

/** A dashed loop out to the left of everything, from one part's left edge to another's. */
function Loop({ from, to, lx }: { from: Point; to: Point; lx: number }) {
  return (
    <path
      d={`M${from.x},${from.y} H${lx} V${to.y} H${to.x}`}
      fill="none"
      strokeWidth={1}
      strokeDasharray="2 2"
      className="stroke-rule-strong"
    />
  )
}

interface Point {
  readonly x: number
  readonly y: number
}

/** Rail: a square per step on one rule, and its letters beside it when they fit. */
function RailThumb({ flow, w, h }: { flow: FlowView; w: number; h: number }) {
  const n = flow.steps.length
  const slot = (h - 2 * PAD) / Math.max(1, n)
  const sq = Math.max(4, Math.min(9, slot - 3))
  const tw = Math.max(0, ...flow.steps.map((s) => wide(lettersOf(s))))
  const says = slot >= PX + 3 && sq + 3 + tw + 4 <= w - 2 * PAD
  const group = says ? sq + 3 + tw : sq
  const x0 = w / 2 - group / 2
  const ys = rankYs(n, h, sq)
  const box = new Map(
    flow.steps.map((s, i) => [
      s.id,
      { x: x0, y: (ys[i] ?? 0) - sq / 2, w: says ? group : sq, h: sq },
    ]),
  )
  return (
    <g>
      <line
        x1={x0 + sq / 2}
        x2={x0 + sq / 2}
        y1={ys[0]}
        y2={ys.at(-1)}
        strokeWidth={1}
        className="stroke-rule-strong"
      />
      {spanBoxes(flow, box)}
      {flow.steps.map((s, i) => {
        const y = ys[i] ?? 0
        // A label step has no number on the page, and a smaller square.
        const k = s.row === null ? sq * 0.6 : sq
        return (
          <g key={s.id}>
            <rect
              x={x0 + (sq - k) / 2}
              y={y - k / 2}
              width={k}
              height={k}
              strokeWidth={1}
              className="fill-ground stroke-rule-strong"
            />
            {says && (
              <text x={x0 + sq + 3} y={y + PX * 0.36} fontSize={PX} className="fill-ink">
                {lettersOf(s)}
              </text>
            )}
          </g>
        )
      })}
    </g>
  )
}

/**
 * Split: the map's own lanes and ranks (`layoutMap`), drawn compact and centred. Boxes
 * carry their letters when every lane's box can sit side by side with them.
 */
function SplitThumb({ flow, w, h }: { flow: FlowView; w: number; h: number }) {
  const map = layoutMap(flow)
  const byId = new Map(flow.steps.map((s) => [s.id, s]))
  const ranks = Math.max(0, ...map.stations.map((s) => s.rank)) + 1
  const low = Math.min(0, ...map.stations.map((s) => s.lane))
  const lanes = Math.max(0, ...map.stations.map((s) => s.lane)) - low + 1
  const slot = (h - 2 * PAD) / ranks
  const tw = Math.max(0, ...flow.steps.map((s) => wide(lettersOf(s)))) + 4
  // Loops run down the left, so the lanes keep 6px clear there.
  const room = w - 2 * PAD - 6
  const says = slot >= PX + 3 && lanes * tw + (lanes - 1) * 6 <= room
  const bh = Math.max(3, Math.min(says ? PX + 3 : 8, slot - 2))
  const bw = says ? tw : Math.max(8, Math.min(24, w * 0.2))
  const pitch = lanes > 1 ? Math.min((room - bw) / (lanes - 1), bw * 1.4) : 0
  const x0 = (w - (lanes - 1) * pitch) / 2 + 3
  const ys = rankYs(ranks, h, bh)
  const at = new Map(
    map.stations.map((s) => [s.id, { x: x0 + (s.lane - low) * pitch, y: ys[s.rank] ?? 0 }]),
  )
  const box = new Map(
    [...at].map(([id, c]) => [id, { x: c.x - bw / 2, y: c.y - bh / 2, w: bw, h: bh }]),
  )
  const left = Math.min(...[...box.values()].map((b) => b.x))
  const back = flow.hops.filter((hop) => hop.back)
  return (
    <g>
      {spanBoxes(flow, box)}
      {flow.hops.map((hop, i) => {
        const a = at.get(hop.from)
        const b = at.get(hop.to)
        if (a === undefined || b === undefined) return null
        if (hop.back) {
          return (
            <Loop
              key={i}
              from={{ x: a.x - bw / 2, y: a.y }}
              to={{ x: b.x - bw / 2, y: b.y }}
              lx={left - 3 - 2 * back.indexOf(hop)}
            />
          )
        }
        return (
          <line
            key={i}
            x1={a.x}
            y1={a.y + bh / 2}
            x2={b.x}
            y2={b.y - bh / 2}
            strokeWidth={1}
            className={hot(byId.get(hop.to)) ? 'stroke-breaking' : 'stroke-rule-strong'}
          />
        )
      })}
      {flow.steps.map((s) => {
        const b = box.get(s.id)
        if (b === undefined) return null
        return (
          <g key={s.id}>
            <rect
              x={b.x}
              y={b.y}
              width={b.w}
              height={b.h}
              strokeWidth={1}
              className={
                hot(s)
                  ? 'fill-breaking-tint stroke-breaking'
                  : s.row === null
                    ? 'fill-ground stroke-rule-strong'
                    : 'fill-ground stroke-ink'
              }
            />
            {says && (
              <text
                x={b.x + b.w / 2}
                y={b.y + b.h / 2 + PX * 0.36}
                fontSize={PX}
                textAnchor="middle"
                className="fill-ink"
              >
                {lettersOf(s)}
              </text>
            )}
          </g>
        )
      })}
    </g>
  )
}

/** Fan: the start on the left, its readers stacked on the right, breaking ones in the hue. */
function FanThumb({ flow, w, h }: { flow: FlowView; w: number; h: number }) {
  const start = flow.steps.at(0)
  if (start === undefined) return null
  const readers = flow.steps.slice(1)
  const n = Math.max(1, readers.length)
  const slot = (h - 2 * PAD) / n
  const rw = Math.max(0, ...readers.map((s) => wide(lettersOf(s)))) + 4
  const sw = wide(lettersOf(start)) + 4
  const says = slot >= PX + 3 && sw + rw + 16 <= w - 2 * PAD
  const bh = Math.max(3, Math.min(says ? PX + 3 : 8, slot - 2))
  const bw = says ? rw : Math.max(8, Math.min(24, w * 0.2))
  const sbw = says ? sw : bw
  const ys = rankYs(n, h, bh)
  const mid = ((ys[0] ?? 0) + (ys.at(-1) ?? 0)) / 2
  const rx = w - PAD - bw
  const part = (s: Step, x: number, y: number, bwide: number) => (
    <g key={s.id}>
      <rect
        x={x}
        y={y - bh / 2}
        width={bwide}
        height={bh}
        strokeWidth={1}
        className={hot(s) ? 'fill-breaking-tint stroke-breaking' : 'fill-ground stroke-ink'}
      />
      {says && (
        <text
          x={x + bwide / 2}
          y={y + PX * 0.36}
          fontSize={PX}
          textAnchor="middle"
          className="fill-ink"
        >
          {lettersOf(s)}
        </text>
      )}
    </g>
  )
  return (
    <g>
      {readers.map((s, i) => (
        <line
          key={s.id}
          x1={PAD + sbw}
          y1={mid}
          x2={rx}
          y2={ys[i]}
          strokeWidth={1}
          className={hot(s) ? 'stroke-breaking' : 'stroke-rule-strong'}
        />
      ))}
      {part(start, PAD, mid, sbw)}
      {readers.map((s, i) => part(s, rx, ys[i] ?? 0, bw))}
    </g>
  )
}

// ── code ──────────────────────────────────────────────────────────────────

/** How many lines a file changed; nothing is counted without the commit's hunks. */
const size = (f: CodeBar): number =>
  f.counts === undefined ? 0 : f.counts.added + f.counts.removed

/**
 * A row per file: its letters, then one bar whose length grows with the square root of
 * its changed lines, added then removed, in the diff's pale tints outlined in their hues.
 * Without the commit's hunks nothing is counted, and every file draws one hairline bar.
 */
function CodeThumb({ files, w, h }: { files: readonly CodeBar[]; w: number; h: number }) {
  const says = h >= 40
  const gut = says ? Math.max(...files.map((f) => wide(f.letters))) + 5 : 0
  const rowH = Math.max(3, Math.min(says ? PX + 3 : 7, (h - 2 * PAD) / files.length - 3))
  const gap = Math.min(5, rowH * 0.7)
  const used = files.length * rowH + (files.length - 1) * gap
  const y0 = Math.max(PAD, (h - used) / 2)
  const room = w - 2 * PAD - gut
  const max = Math.max(1, ...files.map(size))
  return (
    <g>
      {files.map((f, i) => {
        const y = y0 + i * (rowH + gap)
        const len = Math.max(6, Math.sqrt(size(f) / max) * room)
        const added = f.counts === undefined ? 0 : (f.counts.added / (size(f) || 1)) * len
        return (
          <g key={f.path}>
            {says && (
              <text x={PAD} y={y + rowH / 2 + PX * 0.36} fontSize={PX} className="fill-muted">
                {f.letters}
              </text>
            )}
            {f.counts === undefined ? (
              <rect
                x={PAD + gut}
                y={y}
                width={len}
                height={rowH}
                strokeWidth={0.75}
                className="fill-raised stroke-rule-strong"
              />
            ) : (
              <>
                <rect
                  x={PAD + gut}
                  y={y}
                  width={added}
                  height={rowH}
                  strokeWidth={0.75}
                  className="fill-added-bg stroke-added/60"
                />
                <rect
                  x={PAD + gut + added}
                  y={y}
                  width={len - added}
                  height={rowH}
                  strokeWidth={0.75}
                  className="fill-removed-bg stroke-removed/60"
                />
              </>
            )}
          </g>
        )
      })}
    </g>
  )
}

// ── figures ───────────────────────────────────────────────────────────────

/** A line of a pane: its runs, each drawn as itself or tinted as a change on this side. */
type PaneLine = readonly Run[]

const plainLines = (text: string): PaneLine[] =>
  text
    .replace(/\n$/, '')
    .split('\n')
    .map((t) => [{ text: t, glyph: false, changed: false }])

/** A shift's words, as lines a pane of about forty characters would wrap them to. */
function wrapped(markdown: string): PaneLine[] {
  const out: PaneLine[] = []
  for (const line of textOf(markdown).split('\n')) {
    if (line.trim() === '') continue
    for (let i = 0; i < line.length; i += 40) {
      out.push([{ text: line.slice(i, i + 40), glyph: false, changed: false }])
    }
  }
  return out
}

const CHANGED = { before: 'fill-removed', after: 'fill-added' } as const

/**
 * A pane of text: its label or byte count over it when there is room, then its lines in
 * 7px mono, or as bars as long as each line where the pane is too narrow to read. A
 * changed stretch takes its side's hue, and glyphs are muted, as the full figure draws them.
 */
function Pane({
  x,
  y,
  w,
  h,
  lines,
  head,
  side,
  ground,
  edge,
}: {
  x: number
  y: number
  w: number
  h: number
  lines: readonly PaneLine[]
  head: string | null
  side: keyof typeof CHANGED | null
  ground: string
  edge: boolean
}) {
  const says = w >= 30
  const top = says && head !== null ? PX + 2 : 0
  const lh = says ? PX + 3 : 4
  const longest = Math.max(12, ...lines.map((l) => l.reduce((n, r) => n + r.text.length, 0)))
  const cw = (w - 6) / longest
  return (
    <g>
      {says && head !== null && (
        <text x={x} y={y + PX - 1} fontSize={PX} className="fill-muted">
          {head}
        </text>
      )}
      <rect
        x={x}
        y={y + top}
        width={w}
        height={h - top}
        strokeWidth={1}
        className={`${ground} ${edge ? 'stroke-rule-strong' : 'stroke-none'}`}
      />
      <svg x={x} y={y + top} width={w} height={h - top}>
        {lines.map((runs, i) => {
          const ly = 4 + i * lh
          if (says) {
            return (
              <text key={i} x={3} y={ly + PX - 1} fontSize={PX} className="fill-ink">
                {runs.map((r, j) => (
                  <tspan
                    key={j}
                    className={
                      r.changed && side !== null
                        ? CHANGED[side]
                        : r.glyph
                          ? 'fill-muted'
                          : undefined
                    }
                  >
                    {r.text}
                  </tspan>
                ))}
              </text>
            )
          }
          let at = 3
          return (
            <g key={i}>
              {runs.map((r, j) => {
                const bw = r.text.length * cw
                const rx = at
                at += bw
                const mark = r.changed && side !== null
                return (
                  <rect
                    key={j}
                    x={rx}
                    y={mark ? ly - 1 : ly}
                    width={bw}
                    height={mark ? 4 : 2}
                    className={mark ? CHANGED[side] : r.glyph ? 'fill-rule-strong' : 'fill-ink/70'}
                  />
                )
              })}
            </g>
          )
        })}
      </svg>
    </g>
  )
}

const bytes = (t: ShownText | undefined): string | null => (t === undefined ? null : `${t.bytes} B`)

function FigureThumb({
  figure,
  shown,
  w,
  h,
}: {
  figure: Picture
  shown: readonly ShownText[] | null
  w: number
  h: number
}) {
  const pad = 4
  if (figure.type === 'table') return <TableThumb figure={figure} w={w} h={h} />
  if (figure.type === 'compare') return <CompareThumb figure={figure} w={w} h={h} />
  if (figure.type === 'excerpt' || figure.type === 'cases' || figure.type === 'sketch') {
    // A diff is drawn as its after, and cases as the first case's first text: a tile has room for one.
    const text = shown?.[0]
    const first = figure.type === 'cases' ? figure.cases[0]?.blocks[0] : undefined
    const raw =
      figure.type === 'cases'
        ? (first?.text ?? '')
        : figure.type === 'sketch'
          ? figure.text
          : (figure.text ?? figure.after ?? '')
    const src = figure.type === 'sketch' ? null : figure.type === 'cases' ? first?.src : figure.src
    return (
      <Pane
        x={pad}
        y={pad}
        w={w - 2 * pad}
        h={h - 2 * pad}
        lines={text === undefined ? plainLines(raw) : text.lines}
        head={
          bytes(text) ??
          (figure.type === 'sketch'
            ? 'SKETCH'
            : figure.type === 'cases'
              ? `EXAMPLE · ${figure.cases.length}`
              : src === 'derived'
                ? 'DERIVED'
                : 'AS WRITTEN')
        }
        side={null}
        ground={figure.type === 'excerpt' ? 'fill-raised' : 'fill-none'}
        edge
      />
    )
  }
  const pw = (w - 2 * pad - 3) / 2
  if (figure.type === 'before-after') {
    return (
      <g>
        {(['before', 'after'] as const).map((side, i) => {
          const text = shown?.[i]
          return (
            <Pane
              key={side}
              x={pad + i * (pw + 3)}
              y={pad}
              w={pw}
              h={h - 2 * pad}
              lines={text === undefined ? plainLines(figure[side].text) : text.lines}
              head={bytes(text)}
              side={side}
              ground="fill-none"
              edge
            />
          )
        })}
      </g>
    )
  }
  if (figure.type === 'shift') {
    // Before on the ground in a hairline, After on the sand tint with no edge, as the figure.
    return (
      <g>
        {(['before', 'after'] as const).map((side, i) => (
          <Pane
            key={side}
            x={pad + i * (pw + 3)}
            y={pad}
            w={pw}
            h={h - 2 * pad}
            lines={wrapped(figure[side])}
            head={side.toUpperCase()}
            side={null}
            ground={side === 'after' ? 'fill-shift-tint' : 'fill-none'}
            edge={side === 'before'}
          />
        ))}
      </g>
    )
  }
  return null
}

/** How long a cell counts as at most, so one long cell does not squeeze the rest to nothing. */
const LONGEST = 60

/**
 * Columns as wide as their longest cell, as the page's table sets them, every cell a bar
 * as long as its text and every row drawn, thinned to fit. Headings are cut to what their
 * column holds, in muted uppercase, when the tile is tall enough to letter.
 */
function TableThumb({
  figure,
  w,
  h,
}: {
  figure: Extract<Figure, { type: 'table' }>
  w: number
  h: number
}) {
  const pad = 4
  const len = (s: string): number => textOf(s).length
  // A data table's preview has its file's headings and rows read in (`model.ts`).
  const columns = figure.columns ?? []
  const rows = figure.rows ?? []
  const longest = columns.map((c, i) => Math.max(len(c), ...rows.map((r) => len(r[i] ?? ''))))
  const sum = longest.reduce((a, b) => a + Math.min(b, LONGEST), 0) || 1
  const share = longest.map((m) => Math.max(0.12, Math.min(m, LONGEST) / sum))
  const k = share.reduce((a, b) => a + b, 0)
  const inner = w - 2 * pad
  const xs: number[] = []
  share.reduce((x, c) => (xs.push(x), x + (c / k) * inner), pad)
  const widths = share.map((c) => (c / k) * inner - 2)
  const says = h >= 40 && widths.every((cw) => cw >= PX * 1.8)
  const headH = says ? PX + 4 : 5
  const avail = h - 2 * pad - headH - 2
  const rh = Math.min(6, avail / Math.max(1, rows.length))
  const used = headH + 2 + rows.length * rh
  const dy = Math.max(0, (h - 2 * pad - used) / 2)
  return (
    <g transform={`translate(0 ${dy})`}>
      {columns.map((c, i) => {
        const x = xs[i] ?? pad
        const cw = widths[i] ?? 0
        const word = textOf(c)
        return says && word !== '' ? (
          <text key={i} x={x} y={pad + PX - 1} fontSize={PX} className="fill-muted uppercase">
            {word.slice(0, Math.min(6, Math.max(2, Math.floor(cw / (PX * 0.62)))))}
          </text>
        ) : (
          <rect
            key={i}
            x={x}
            y={pad}
            width={Math.min(cw, word.length * 2 + 4)}
            height={2}
            className="fill-muted"
          />
        )
      })}
      <line
        x1={pad}
        x2={w - pad}
        y1={pad + headH}
        y2={pad + headH}
        strokeWidth={1}
        className="stroke-rule-strong"
      />
      {rows.map((r, j) => {
        const y = pad + headH + 2 + j * rh
        return (
          <g key={j}>
            {r.map((cell, i) => (
              <rect
                key={i}
                x={xs[i] ?? pad}
                y={y + rh * 0.3}
                width={Math.max(2, Math.min(1, len(cell) / (longest[i] || 1)) * (widths[i] ?? 0))}
                height={Math.max(0.6, Math.min(2, rh * 0.4))}
                className="fill-rule-strong"
              />
            ))}
            {rh >= 3.5 && (
              <line
                x1={pad}
                x2={w - pad}
                y1={y + rh}
                y2={y + rh}
                strokeWidth={0.5}
                className="stroke-rule"
              />
            )}
          </g>
        )
      })}
    </g>
  )
}

const MARK_FILL = { yes: 'fill-added', no: 'fill-removed', mixed: 'fill-muted' } as const

/** The geometry every row of a comparison's thumbnail shares. */
interface CompareGrid {
  readonly pad: number
  readonly w: number
  readonly label: number
  readonly mid: number
  readonly half: number
  readonly rh: number
  /** How long the longest verdict is, which takes most of a half. */
  readonly longest: number
}

/** A bar for a name or a verdict, a third of the way down its row. */
function Bar({
  x,
  y,
  width,
  g,
  ink,
}: {
  x: number
  y: number
  width: number
  g: CompareGrid
  ink: string
}) {
  return (
    <rect
      x={x}
      y={y + g.rh * 0.35}
      width={width}
      height={Math.max(0.8, Math.min(2, g.rh * 0.3))}
      className={ink}
    />
  )
}

/** One aspect: its name, then the left verdict ending at the line and the right one starting there. */
function CompareThumbRow({ row, y, g }: { row: CompareRow; y: number; g: CompareGrid }) {
  const sq = Math.min(4, g.rh * 0.5)
  const length = (v: string): number =>
    Math.max(3, (Math.min(v.length, g.longest) / g.longest) * g.half * 0.8)
  const lw = length(row.left.verdict)
  const right = row.others.at(0)
  return (
    <g>
      {right?.fails === true && (
        <rect
          x={g.mid + 1}
          y={y + 0.5}
          width={g.half + 4}
          height={g.rh - 1}
          className="fill-removed-bg"
        />
      )}
      <Bar
        x={g.pad + 3}
        y={y}
        width={Math.min(g.label - 6, row.name.length * 1.2 + 4)}
        g={g}
        ink="fill-ink/60"
      />
      <Bar
        x={g.mid - 3 - lw - (row.left.mark === null ? 0 : sq + 2)}
        y={y}
        width={lw}
        g={g}
        ink="fill-ink/70"
      />
      {row.left.mark !== null && (
        <rect
          x={g.mid - 3 - sq}
          y={y + (g.rh - sq) / 2}
          width={sq}
          height={sq}
          className={MARK_FILL[row.left.mark]}
        />
      )}
      {right !== undefined && (
        <Bar
          x={g.mid + 3 + (right.mark === null ? 0 : sq + 2)}
          y={y}
          width={length(right.verdict)}
          g={g}
          ink="fill-ink/70"
        />
      )}
      {right !== undefined && right.mark !== null && (
        <rect
          x={g.mid + 3}
          y={y + (g.rh - sq) / 2}
          width={sq}
          height={sq}
          className={MARK_FILL[right.mark]}
        />
      )}
      <line
        x1={g.pad}
        x2={g.w - g.pad}
        y1={y + g.rh}
        y2={y + g.rh}
        strokeWidth={0.5}
        className="stroke-rule"
      />
    </g>
  )
}

/**
 * A comparison: the label column on `raised`, the left option's verdicts as bars ending at
 * the line and the first option facing it starting from it, a mark a square beside its
 * bar, a red tint behind a cell that option was set aside on, and each shared row one bar
 * across the middle. The figure may open on every option at once; a tile has room for one.
 * Every row is drawn, thinned to fit.
 */
function CompareThumb({
  figure,
  w,
  h,
}: {
  figure: Extract<Figure, { type: 'compare' }>
  w: number
  h: number
}) {
  const c = compareView(figure)
  const pad = 4
  const label = Math.round((w - 2 * pad) * 0.26)
  const n = c.rows.length + c.shared.length
  const headH = 5
  const rh = Math.min(9, (h - 2 * pad - headH - 2) / Math.max(1, n))
  const verdicts = c.rows.flatMap((r) => [r.left, ...r.others]).map((a) => a.verdict.length)
  const g: CompareGrid = {
    pad,
    w,
    label,
    mid: pad + label + (w - 2 * pad - label) / 2,
    half: (w - 2 * pad - label) / 2 - 6,
    rh,
    longest: Math.max(1, ...verdicts),
  }
  const top = pad + headH + 2
  const used = headH + 2 + n * rh
  return (
    <g transform={`translate(0 ${Math.max(0, (h - 2 * pad - used) / 2)})`}>
      <rect x={pad} y={pad} width={label} height={used} className="fill-raised" />
      <line
        x1={pad + label}
        x2={w - pad}
        y1={top - 1}
        y2={top - 1}
        strokeWidth={1}
        className="stroke-rule-strong"
      />
      <line
        x1={g.mid}
        x2={g.mid}
        y1={pad}
        y2={top + c.rows.length * rh}
        strokeWidth={1}
        className="stroke-rule-strong"
      />
      {c.rows.map((row, i) => (
        <CompareThumbRow key={row.name} row={row} y={top + i * rh} g={g} />
      ))}
      {c.shared.map((s, i) => {
        const y = top + (c.rows.length + i) * rh
        const sw = Math.min(g.half, s.explanation.length * 0.8 + 6)
        return (
          <g key={s.name}>
            <Bar
              x={pad + 3}
              y={y}
              width={Math.min(label - 6, s.name.length * 1.2 + 4)}
              g={g}
              ink="fill-ink/60"
            />
            <Bar x={g.mid - sw / 2} y={y} width={sw} g={g} ink="fill-rule-strong" />
            <line
              x1={pad}
              x2={w - pad}
              y1={y + rh}
              y2={y + rh}
              strokeWidth={0.5}
              className="stroke-rule"
            />
          </g>
        )
      })}
    </g>
  )
}
