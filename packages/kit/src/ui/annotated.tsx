import type { ReactNode, RefObject } from 'react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

/*
 * Lines with rows beside them, each row's title level with the first of its lines and tied to
 * them by a bracket and a wire, as walkdown's annotated snippet drew them
 * (`.atelier/2026-09/annotated-code/2026-09-28-final/bracket-pin.tsx`). Whatever the lines
 * are, code, a quoted text, a sketch, pseudo-code over its source, and whatever the rows
 * are: the tool draws both, and this lays them out. walkdown's rows are claims; stillroom's
 * are a file's ranges. Styled by `controls.css`.
 *
 * Moved here from walkdown unchanged but for its styling, so both tools' overlays behave
 * alike. The layout measures what is drawn, so the lines and rows decide the sizes, and a
 * size changed here moves the wires.
 *
 * A second guide, `bar`, is the compact one the PR review study chose
 * (`.atelier/2026-10/pr-review-page/2026-10-22-final/`, its notes' last edits): the lines
 * take every pixel left of a narrow column of rows, and each row is tied to its range by a
 * coloured bar beside the lines with a short stub out to the row, its marks thicker stretches
 * of that bar. It is never scaled, since the lines give way instead; where even they have no
 * room, the rows stack as the bracket's do. The same placement holds both guides' rows level.
 */

/**
 * The width an element actually gets: the column it is drawn in, not the window, decides
 * whether the rows sit beside the lines or under them.
 */
export function useWidth(ref: RefObject<HTMLElement | null>): number {
  const [w, setW] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (el === null) return undefined
    const ro = new ResizeObserver(() => setW(el.clientWidth))
    ro.observe(el)
    setW(el.clientWidth)
    return () => ro.disconnect()
  }, [ref])
  return w
}

/** A range of the drawn lines to set off, the rest dimmed. */
export interface Lit {
  readonly from: number
  readonly to: number
}

/** One row's place among the lines, by the numbers the lines carry in `data-line`. */
export interface Note extends Lit {
  /** Unique among the notes: the row's key, and its `data-annotation`. */
  readonly id: string
  /** What the row is tagged with where it stacks under the lines; `lines 3–5` without one. */
  readonly tag: string | null
  /** The bar guide's hue: `risk` for a worry, the accent without one. The bracket has none. */
  readonly tone?: 'risk' | undefined
  /** Lines inside the range the bar guide picks out with a thicker stretch of its bar. */
  readonly marks?: readonly number[] | undefined
}

/**
 * How a row is tied to its lines: walkdown's bracket and wire beside lines held at 560px, or
 * the compact bar beside lines as wide as the room allows.
 */
export type Guide = 'bracket' | 'bar'

/**
 * What draws the lines: the range a pointed row names `lit` and the rest faded by `dim`, and
 * side by side, opened by `gaps` so each row sits level. The lines carry `data-line` with
 * their place, and a gap `data-gap`, which is what the layout measures.
 */
export type DrawLines = (p: {
  readonly lit: Lit | null
  readonly dim: number
  readonly gaps: ReadonlyMap<number, number> | undefined
}) => ReactNode

export interface AnnotatedProps<N extends Note> {
  readonly draw: DrawLines
  readonly notes: readonly N[]
  /**
   * A note's row. Its title carries `data-title`, which the wire meets and which is held
   * level with the note's first line; a row without one is held by its top.
   */
  readonly row: (note: N, i: number) => ReactNode
  /** Drawn under a note's row: a sketch's links to its code. */
  readonly under?: ((i: number) => ReactNode) | undefined
  /** `bracket` without one. */
  readonly guide?: Guide | undefined
}

/** The lines' width beside their rows, and the gutter the wires cross. */
const LINES_W = 560
const GUTTER = 24
/** The width the lines and rows are laid out for side by side. */
const SIDE_BY_SIDE = LINES_W + 44 + 300
/**
 * Narrower than `SIDE_BY_SIDE`, the whole side-by-side layout is scaled down to the column,
 * down to this; narrower still, the rows stack under the lines. Scaling keeps the wires and
 * the pointing a stacked list loses, and the narrow-column round chose it with this floor
 * (`.atelier/2026-10/annotated-narrow/2026-10-21-final/notes.md`; the design file there still
 * holds the 0.8 it was drawn at, which the person's choice overrode).
 */
const MIN_SCALE = 0.75
/**
 * The bar guide's sizes, as the study's last edit tightened them: the bar 2px at the gutter's
 * left, a 6px stub out of it to the row, and the rows' column 208px.
 */
const BAR_GUTTER = 8
const BAR_ROWS_W = 208
/** The room between two rows under the bar guide, the study's. */
const BAR_ROW_GAP = 12
/** Narrower lines than this beside the bar's rows and the rows stack under them instead. */
const BAR_MIN_LINES = 320
/** How far the first row may rise over the block's top, rather than open a gap under its head. */
const RISE = 16
/** The room between one row's foot and the next row's top. */
const ROW_GAP = 8
/** How far the lines a pointed row does not name fade, as the bracket round dialled it. */
const SIDE_DIM = 0.6
/** How far they fade where the rows stack, as the code-forms round drew a lit range. */
const STACK_DIM = 0.4

/**
 * The row the reader is pointing at, which lights its lines. A wheel or trackpad scroll
 * carries rows under a pointer that rests over the column, and the browser fires
 * `mouseenter`, and in Chrome a `pointermove`, as each passes, so taking those as pointing
 * would flicker the lines from row to row as the page scrolls. A move counts only when the
 * pointer's place in the window differs from the last move anywhere on the page (none seen
 * yet counts as no move), and a scroll of the window clears it.
 */
function usePointed(): {
  pointed: number | null
  point: (i: number, x: number, y: number) => void
  leave: () => void
} {
  const [pointed, setPointed] = useState<number | null>(null)
  // Kept by the window, which hears a move after the row has, so a row reads the one before.
  const at = useRef<{ x: number; y: number } | null>(null)
  useEffect(() => {
    const scrolled = () => setPointed(null)
    const moved = (e: PointerEvent) => {
      at.current = { x: e.clientX, y: e.clientY }
    }
    window.addEventListener('scroll', scrolled)
    window.addEventListener('pointermove', moved)
    return () => {
      window.removeEventListener('scroll', scrolled)
      window.removeEventListener('pointermove', moved)
    }
  }, [])
  return {
    pointed,
    point: (i, x, y) => {
      const was = at.current
      if (was === null || (was.x === x && was.y === y)) return
      setPointed(i)
    },
    leave: () => setPointed(null),
  }
}

/** A drawn line's top and foot inside the block, with the gaps opened above it taken out. */
interface Span {
  readonly top: number
  readonly foot: number
}

/** What the layout is worked out from: none of it moves when a gap opens. */
interface Measured {
  /** Each drawn line by its place, in the order drawn. */
  readonly lines: ReadonlyMap<number, Span>
  /** Each row's height, and where its title's first line is centred below its top. */
  readonly rows: readonly { readonly h: number; readonly title: number }[]
}

const sameMeasure = (a: Measured | null, b: Measured): boolean =>
  a !== null &&
  a.lines.size === b.lines.size &&
  [...b.lines].every(
    ([at, l]) => a.lines.get(at)?.top === l.top && a.lines.get(at)?.foot === l.foot,
  ) &&
  a.rows.length === b.rows.length &&
  b.rows.every((r, i) => a.rows[i]?.h === r.h && a.rows[i]?.title === r.title)

/**
 * Reads the lines and rows as drawn. A line's place is taken less every gap drawn above it,
 * so what is read does not depend on the gaps it is used to open, and the layout settles in
 * one pass. Rounded, or a fraction of a pixel would open a gap that moves the next reading.
 * The window's rectangles are scaled where the layout is, so each is divided by `k` to read
 * in the layout's own units, which is what the gaps and tops are set in.
 */
function measure(box: HTMLElement, rows: readonly (HTMLElement | null)[], k: number): Measured {
  const top = box.getBoundingClientRect().top
  const lines = new Map<number, Span>()
  let opened = 0
  for (const el of box.querySelectorAll<HTMLElement>('[data-gap], [data-line]')) {
    const r = el.getBoundingClientRect()
    if (el.hasAttribute('data-gap')) {
      opened += r.height / k
      continue
    }
    lines.set(Number(el.getAttribute('data-line')), {
      top: Math.round((r.top - top) / k - opened),
      foot: Math.round((r.bottom - top) / k - opened),
    })
  }
  return {
    lines,
    rows: rows.map((el) => {
      if (el === null) return { h: 0, title: 0 }
      const r = el.getBoundingClientRect()
      const t = el.querySelector('[data-title]')?.getClientRects()[0]
      return {
        h: Math.round(r.height / k),
        title: t === undefined ? 0 : Math.round((t.top + t.height / 2 - r.top) / k),
      }
    }),
  }
}

/** Where each row sits, the gaps the lines open so it can, and each row's wire. */
interface Placed {
  readonly tops: readonly number[]
  readonly gaps: ReadonlyMap<number, number>
  readonly wires: readonly ({
    readonly a: number
    readonly b: number
    readonly y: number
    readonly one: boolean
    /** Where the bar guide thickens, each a line's top and foot. */
    readonly marks: readonly { readonly a: number; readonly b: number }[]
  } | null)[]
  readonly foot: number
}

/**
 * Each row's title level with the first line of its range. A row that would sit over the
 * one above it is pushed down, and the lines open a gap of the same height before that line,
 * so everything under it moves with the row and no row drifts from its lines. Only the first
 * may rise over the block's top, by `RISE`. The notes come in the order of their lines, so a
 * range can only start on the first line of one already placed, never above it. Such a range
 * cannot be caught up by a gap: one opened before its line would move that earlier range's
 * lines down and leave its row over blank lines. So its row drifts under the one above,
 * opening no gap, and its wire slopes inside its bracket instead. A gap therefore only ever
 * opens below every first line already placed.
 */
function place(notes: readonly Note[], m: Measured | null, rowGap: number): Placed {
  const shown = [...(m?.lines ?? new Map<number, Span>())]
  const gaps = new Map<number, number>()
  // The gaps opened so far, and the lowest natural top of any placed range's first line,
  // whether or not a gap opened for it: a row that is level without one still has lines a
  // later gap above them would move.
  let extra = 0
  let lowest = Number.NEGATIVE_INFINITY
  let floor = -RISE
  const tops = notes.map((n, i) => {
    const row = m?.rows[i] ?? { h: 0, title: 0 }
    const first = shown.find(([at]) => at >= n.from && at <= n.to)
    if (first === undefined || first[1].top <= lowest) {
      const t = Math.max(floor, 0)
      floor = t + row.h + rowGap
      return t
    }
    const [at, line] = first
    const want = line.top + extra + (line.foot - line.top) / 2 - row.title
    const t = Math.max(floor, want)
    if (t > want) {
      gaps.set(at, (gaps.get(at) ?? 0) + t - want)
      extra += t - want
    }
    lowest = line.top
    floor = t + row.h + rowGap
    return t
  })
  const drawn = (natural: number) =>
    natural +
    [...gaps].reduce((s, [at, g]) => s + ((m?.lines.get(at)?.top ?? 0) <= natural ? g : 0), 0)
  const wires = notes.map((n, i) => {
    const on = shown.filter(([at]) => at >= n.from && at <= n.to).map(([, l]) => l)
    const f = on.at(0)
    const l = on.at(-1)
    if (f === undefined || l === undefined) return null
    const a = drawn(f.top)
    const b = drawn(l.top) + (l.foot - l.top)
    const to = (tops[i] ?? 0) + (m?.rows[i]?.title ?? 0)
    const marks = (n.marks ?? []).flatMap((at) => {
      const line = m?.lines.get(at)
      return line === undefined || at < n.from || at > n.to
        ? []
        : [{ a: drawn(line.top), b: drawn(line.top) + (line.foot - line.top) }]
    })
    return { a, b, y: Math.min(Math.max(to, a + 3), b - 3), one: on.length === 1, marks }
  })
  return { tops, gaps, wires, foot: floor - rowGap }
}

/**
 * One row's wire across the gutter. A range of two or more lines is bracketed in the
 * gutter's first half, its spine at the middle, and a level line runs from the spine to the
 * row across the second half; a one-line range has nothing to span, so its line crosses the
 * whole gutter. The line meets the row's title because the title is level with the range.
 */
function wirePath(w: { a: number; b: number; y: number; one: boolean }): string {
  const half = GUTTER / 2
  if (w.one) return `M1,${w.y} H${GUTTER}`
  return `M1,${w.a + 3} H${half} V${w.b - 3} H1 M${half},${w.y} H${GUTTER}`
}

/**
 * The bar guide's: a bar down the range, inset a pixel at each end so two ranges that meet
 * read as two, and a level stub from it to the row. Its centre is 2px in, so a 2px stroke
 * sits flush with the gutter's left.
 */
function barPath(w: { a: number; b: number; y: number }): string {
  return `M2,${w.a + 1} V${w.b - 1} M2,${w.y} H${BAR_GUTTER}`
}

/**
 * The lines on the left, scrolling with the page, and each note's row beside them with its
 * title level with its range's first line. Rows are taller than the lines they explain, so
 * the lines open blank gaps to keep each row level (`place`). Pointing at a row lights its
 * lines, until the pointer leaves it or the page scrolls (`usePointed`).
 *
 * The lines were pinned for a while, with the row at the reading line lighting its lines, so
 * that rows pushed ever further below their lines stayed tied to them. Opening gaps keeps
 * every row level instead, and the person picked that over pinning.
 */
function SideBySide<N extends Note>({
  draw,
  notes,
  row,
  under,
  guide = 'bracket',
  k,
}: AnnotatedProps<N> & { readonly k: number }) {
  const bar = guide === 'bar'
  const { pointed, point, leave } = usePointed()
  const litNote = pointed === null ? null : (notes[pointed] ?? null)
  const box = useRef<HTMLDivElement>(null)
  const rows = useRef<(HTMLDivElement | null)[]>([])
  const [m, setM] = useState<Measured | null>(null)
  const read = useCallback(() => {
    const el = box.current
    if (el === null) return
    const next = measure(el, rows.current.slice(0, notes.length), k)
    // Only a change sets state, or reading after every render would never settle.
    setM((was) => (sameMeasure(was, next) ? was : next))
  }, [notes.length, k])
  // After every render, for a view's switch, and on any resize: a leaf opening in place,
  // a typeface arriving, the column narrowing.
  useLayoutEffect(read)
  useEffect(() => {
    const el = box.current
    if (el === null) return undefined
    const ro = new ResizeObserver(read)
    ro.observe(el)
    for (const r of rows.current) if (r !== null) ro.observe(r)
    return () => ro.disconnect()
  }, [read])
  const { tops, gaps, wires, foot } = place(notes, m, bar ? BAR_ROW_GAP : ROW_GAP)
  return (
    <div
      ref={box}
      // The guide rides on `data-annotated`, never an attribute of its own: walkdown's
      // `[data-guide]` is its guide section, and an overlay inside one must not read as another.
      data-annotated={guide}
      className="tf-annotated-side"
      style={{ minHeight: Math.max(foot, 0) }}
    >
      <div className="tf-annotated-lines" style={bar ? undefined : { width: LINES_W }}>
        {draw({ lit: litNote, dim: SIDE_DIM, gaps })}
      </div>
      <svg
        className="tf-annotated-wires"
        style={bar ? { right: BAR_ROWS_W } : { left: LINES_W }}
        width={bar ? BAR_GUTTER : GUTTER}
        height={Math.max(foot, 1)}
        aria-hidden="true"
      >
        {wires.map((w, i) =>
          w === null ? null : (
            <path
              key={i}
              data-connector={notes[i]?.id}
              data-on={pointed === i ? '' : undefined}
              data-tone={notes[i]?.tone}
              d={bar ? barPath(w) : wirePath(w)}
              className="tf-annotated-wire"
            />
          ),
        )}
        {bar &&
          wires.flatMap((w, i) =>
            (w?.marks ?? []).map((at, j) => (
              <path
                key={`${i}.${j}`}
                data-mark={notes[i]?.id}
                d={`M2,${at.a + 1} V${at.b - 1}`}
                className="tf-annotated-mark"
              />
            )),
          )}
      </svg>
      <div
        className="tf-annotated-rows"
        style={
          bar ? { marginLeft: BAR_GUTTER, flex: 'none', width: BAR_ROWS_W } : { marginLeft: GUTTER }
        }
      >
        {notes.map((n, i) => (
          <div
            key={n.id}
            ref={(el) => {
              rows.current[i] = el
            }}
            data-annotation={n.id}
            data-lit={pointed === i ? '' : undefined}
            data-tone={n.tone}
            onPointerMove={(e) => point(i, e.clientX, e.clientY)}
            onPointerLeave={leave}
            className="tf-annotated-row"
            style={{ top: tops[i] ?? 0 }}
          >
            {row(n, i)}
            {under?.(i)}
          </div>
        ))}
      </div>
    </div>
  )
}

/**
 * Where there is no room beside the lines, as on a phone: the rows stack under them, each
 * with its range tag, which a tap lights its lines by.
 */
function Stacked<N extends Note>({ draw, notes, row, under }: AnnotatedProps<N>) {
  const [lit, setLit] = useState<number | null>(null)
  const litNote = lit === null ? null : (notes[lit] ?? null)
  return (
    <div data-annotated>
      {draw({ lit: litNote, dim: STACK_DIM, gaps: undefined })}
      <div className="tf-annotated-stack">
        {notes.map((n, i) => (
          <div
            key={n.id}
            data-annotation={n.id}
            data-on={lit === i ? '' : undefined}
            className="tf-annotated-item"
          >
            <button
              type="button"
              aria-pressed={lit === i}
              onClick={() => setLit(lit === i ? null : i)}
              className="tf-annotated-range"
            >
              <span data-range className="tf-annotated-tag">
                {n.tag ?? `lines ${n.from}–${n.to}`}
              </span>
            </button>
            {row(n, i)}
            {under?.(i)}
          </div>
        ))}
      </div>
    </div>
  )
}

/**
 * Side by side in a column narrower than it is laid out for: drawn at its full width and
 * shrunk by `k` as one piece. A transform leaves the layout box at full size, so the box
 * around it is held to the scaled height, or the page under it would sit as far down as the
 * unscaled overlay reaches. Nothing is clipped, so the first row may still rise over the top.
 */
function Scaled<N extends Note>(props: AnnotatedProps<N> & { readonly k: number }) {
  const inner = useRef<HTMLDivElement>(null)
  const [h, setH] = useState(0)
  // Before paint, or the first frame draws the box at no height and the page jumps.
  useLayoutEffect(() => {
    const el = inner.current
    if (el === null) return undefined
    const ro = new ResizeObserver(() => setH(el.offsetHeight))
    ro.observe(el)
    setH(el.offsetHeight)
    return () => ro.disconnect()
  }, [])
  return (
    <div className="tf-annotated-scaled" style={{ height: h * props.k }}>
      <div ref={inner} style={{ width: SIDE_BY_SIDE, transform: `scale(${props.k})` }}>
        <SideBySide {...props} />
      </div>
    </div>
  )
}

/**
 * Lines with rows beside them: side by side where there is room, scaled down to the column
 * where there is a little less, and the rows stacked under the lines where there is not, as
 * on a phone. Under the bar guide the lines take whatever room the rows leave, so there is
 * nothing to scale: side by side, or stacked.
 */
export function Annotated<N extends Note>(props: AnnotatedProps<N>) {
  const box = useRef<HTMLDivElement>(null)
  const w = useWidth(box)
  const k = w / SIDE_BY_SIDE
  if (props.guide === 'bar') {
    return (
      <div ref={box}>
        {w === 0 ? null : w >= BAR_MIN_LINES + BAR_GUTTER + BAR_ROWS_W ? (
          <SideBySide {...props} k={1} />
        ) : (
          <Stacked {...props} />
        )}
      </div>
    )
  }
  return (
    <div ref={box}>
      {w === 0 ? null : k >= 1 ? (
        <SideBySide {...props} k={1} />
      ) : k >= MIN_SCALE ? (
        <Scaled {...props} k={k} />
      ) : (
        <Stacked {...props} />
      )}
    </div>
  )
}
