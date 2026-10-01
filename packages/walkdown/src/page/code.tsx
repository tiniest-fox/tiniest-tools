import type { ReactNode, RefObject } from 'react'
import {
  createContext,
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import type { Syntax } from '../record/embed.ts'
import { SYNTAX_HUES } from '../record/vocabulary.ts'
import { parseHunkRef } from '../record/walk.ts'
import type { FoldedHunk, HunkLine, Annotation, StepCode } from '../view/model.ts'
import { countsOf, lineTag, linesOf } from '../view/model.ts'
import { indentOf, STATION_CODE, stationRows } from './map.ts'
import type { OpenPage } from './row.tsx'
import { ClaimRow } from './row.tsx'

/*
 * Code from the commit, as the code-forms round settled it (`.atelier/2026-09/code-forms/
 * 2026-09-27-final/in-the-box.tsx`): code sits inside what it belongs to. A block is the
 * code after the change, removed lines left out and added ones on the `added-bg` tint, the
 * new file's numbers beside it, and `⋯` for lines a slice leaves out. A `code | diff`
 * switch in its head shows the change. It never wraps: it scrolls across in its own box.
 *
 * The same block draws a snippet in a body, a flow step's code under its row, and the code
 * of an annotated snippet, opened by gaps so its annotations, claim rows beside it, sit
 * level with the lines they explain. A map's station draws only its step's key lines, smaller, wrapped under themselves (`StationLines`).
 */

type CodeView = 'code' | 'diff'

/**
 * The width an element actually gets: the column beside the outline, not the window,
 * decides whether a flow or an annotated snippet is drawn for a phone.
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

/** A range of a hunk's printed lines, or a text's drawn lines, to set off, the rest dimmed. */
export interface Lit {
  readonly from: number
  readonly to: number
}

/** The runs a view draws: `code` leaves removed lines out, and a run left empty goes with its gap. */
const shownRuns = (h: FoldedHunk, view: CodeView): HunkLine[][] =>
  h.state !== 'read'
    ? []
    : h.runs
        .map((r) => (view === 'code' ? r.filter((l) => l.kind !== 'removed') : [...r]))
        .filter((r) => r.length > 0)

const TINT: Readonly<Record<HunkLine['kind'], string>> = {
  context: '',
  added: 'bg-added-bg',
  removed: 'bg-removed-bg',
}
const INK: Readonly<Record<HunkLine['kind'], string>> = {
  context: 'text-ink',
  added: 'text-added',
  removed: 'text-removed',
}
const SIGN: Readonly<Record<HunkLine['kind'], string>> = { context: '', added: '+', removed: '−' }

/**
 * The syntax colour `build` worked out for the page's hunks (`src/html/syntax.ts`). Empty
 * where the page was built before it, or the component is drawn without a built page.
 */
export const SyntaxRuns = createContext<Syntax>({})

/**
 * The same for the record's quoted texts with a `lang`, by `textKey`: an excerpt's, a case
 * block's, a before-after's sides. Empty where the page was built before it, and the text is
 * drawn in ink.
 */
export const TextRuns = createContext<Syntax>({})

const HUE: Readonly<Record<(typeof SYNTAX_HUES)[number], string>> = {
  keyword: 'text-syntax-keyword',
  string: 'text-syntax-string',
  constant: 'text-syntax-constant',
  tag: 'text-syntax-tag',
  name: 'text-syntax-name',
  call: 'text-syntax-call',
  comment: 'text-syntax-comment italic',
}

/**
 * A line's text in its syntax runs, less the `cut` of indent every line of the block
 * loses. Runs are over the line as written, so the cut is taken off the front of them.
 */
export function coloured(
  text: string,
  runs: readonly number[] | undefined,
  cut: number,
): ReactNode {
  if (runs === undefined || runs.length === 0) return text.slice(cut)
  const out: ReactNode[] = []
  let at = 0
  for (let i = 0; i + 1 < runs.length; i += 2) {
    const end = at + (runs[i] ?? 0)
    // 0 is plain, and `at(-1)` would read it as the last hue.
    const n = runs[i + 1] ?? 0
    const hue = n > 0 ? SYNTAX_HUES.at(n - 1) : undefined
    const from = Math.max(at, cut)
    if (end > from) {
      const piece = text.slice(from, end)
      out.push(
        hue === undefined ? (
          piece
        ) : (
          <span key={at} className={HUE[hue]}>
            {piece}
          </span>
        ),
      )
    }
    at = end
  }
  if (at < text.length) out.push(text.slice(Math.max(at, cut)))
  return out
}

/** How far the lit lines' others fade, as the code-forms round drew it. */
const DIM = 0.4

/**
 * The lines of one block: a number, a mark column, the text. `⋯` between runs has no
 * number. In `code` an added line is tinted and marked nothing else; in `diff` every line
 * is tinted and signed as a diff marks it, and a removed line shows its old number. The
 * text is in its syntax colours in both views, so the kind is the tint's and the sign's to
 * say: a removed line in `removed` ink would lose its syntax, and one in syntax colours on
 * `removed-bg` still reads as removed.
 */
function CodeLines({
  hunk,
  view,
  lit,
  dim,
  gaps,
}: {
  hunk: FoldedHunk
  view: CodeView
  lit: Lit | null
  dim: number
  gaps: ReadonlyMap<number, number> | undefined
}) {
  const runs = shownRuns(hunk, view)
  const syntax = useContext(SyntaxRuns)[parseHunkRef(hunk.ref).id]
  // Dedented over every line, not the view's, so switching views does not shift the text.
  const cut = indentOf(linesOf(hunk))
  const digits = Math.max(1, ...linesOf(hunk).map((l) => String(l.new ?? l.old ?? 0).length))
  const num = { width: `calc(${digits}ch + 0.75rem)` }
  const on = (l: HunkLine) => lit !== null && l.at >= lit.from && l.at <= lit.to
  return (
    <div className="relative overflow-x-auto font-mono text-code">
      <div className="w-max min-w-full py-1">
        {runs.map((run, k) => (
          <div key={k}>
            {k > 0 && (
              <div data-elided className="flex text-muted select-none">
                <span className="shrink-0" style={num} />
                <span className="w-3 shrink-0" />
                <span>⋯</span>
              </div>
            )}
            {run.map((l) => {
              const tint = view === 'diff' || l.kind === 'added' ? TINT[l.kind] : ''
              const text = l.text.slice(cut)
              const gap = gaps?.get(l.at) ?? 0
              return (
                <Fragment key={l.at}>
                  {gap > 0 && <div data-gap style={{ height: gap }} />}
                  <div
                    data-line={l.at}
                    data-kind={l.kind}
                    className={`flex ${on(l) ? 'bg-raised' : tint}`}
                    style={lit !== null && !on(l) ? { opacity: dim } : undefined}
                  >
                    <span className="shrink-0 pr-2 text-right text-muted select-none" style={num}>
                      {view === 'diff' && l.kind === 'removed' ? l.old : l.new}
                    </span>
                    <span className={`w-3 shrink-0 text-center select-none ${INK[l.kind]}`}>
                      {view === 'diff' ? SIGN[l.kind] : ''}
                    </span>
                    <span className="pr-3 whitespace-pre text-ink">
                      {text === '' ? ' ' : coloured(l.text, syntax?.[l.at - 1], cut)}
                    </span>
                  </div>
                </Fragment>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}

/** The `code | diff` switch: two mono words, the one showing in ink and underlined. */
function ViewSwitch({
  view,
  set,
  hunk,
}: {
  view: CodeView
  set: (v: CodeView) => void
  hunk: FoldedHunk
}) {
  const n = countsOf([hunk])
  const word = (v: CodeView) =>
    `cursor-pointer px-1 font-mono text-tag ${view === v ? 'text-ink underline decoration-ink underline-offset-4' : 'text-muted hover:text-ink'}`
  return (
    <span data-switch className="inline-flex items-center gap-1">
      <button
        type="button"
        aria-pressed={view === 'code'}
        onClick={() => set('code')}
        className={word('code')}
      >
        code
      </button>
      <button
        type="button"
        aria-pressed={view === 'diff'}
        onClick={() => set('diff')}
        className={word('diff')}
      >
        diff
        {n.added + n.removed > 0 && (
          <span className="ml-1">
            <span className="text-added">+{n.added}</span>{' '}
            <span className="text-removed">−{n.removed}</span>
          </span>
        )}
      </button>
    </span>
  )
}

/**
 * One block: the directory muted, the base name in ink and the new file's `Ln–m`, then the
 * switch; then its lines. The directory gives way where the block is narrow. A hunk that
 * was not read draws its reference, and why, as the files at a page's foot do.
 *
 * A source block is the same block with the change taken out, as the source-block round
 * settled it (`.atelier/2026-10/source-block/2026-10-01-final/quiet-twin.tsx`): every line
 * is context, so nothing is tinted, and where the switch would sit the head says the commit
 * the lines are at, `@ 879ac22`. A whole file is drawn uncut under its path alone.
 */
export function CodeBlock({
  hunk,
  lit = null,
  dim = DIM,
  view: fixed,
  gaps,
}: {
  hunk: FoldedHunk
  lit?: Lit | null
  /** How far the lines `lit` leaves out fade. */
  dim?: number
  /** An annotated snippet keeps its view itself, since its annotations light it. */
  view?: { readonly view: CodeView; readonly set: (v: CodeView) => void }
  /** Blank height to open before a line, by its place in the hunk, so a row beside it sits level. */
  gaps?: ReadonlyMap<number, number> | undefined
}) {
  const [own, setOwn] = useState<CodeView>('code')
  const view = fixed?.view ?? own
  const set = fixed?.set ?? setOwn
  const path = parseHunkRef(hunk.ref).file
  const slash = path.lastIndexOf('/')
  const source = hunk.state === 'read' ? hunk.source : null
  const tag = source?.whole === true ? null : lineTag(linesOf(hunk))
  return (
    <div data-code={hunk.ref} className="@container min-w-0 border border-rule-strong bg-ground">
      <div className="flex h-8 items-center gap-2 border-b border-rule px-3 font-mono text-tag">
        <span className="min-w-0 truncate">
          <span className="hidden text-muted @md:inline">{path.slice(0, slash + 1)}</span>
          <span className="text-ink">{path.slice(slash + 1)}</span>
          {tag !== null && <span className="text-muted"> {tag}</span>}
        </span>
        {source !== null ? (
          <span data-at={source.sha} className="ml-auto shrink-0 text-muted">
            @ {source.sha.slice(0, 7)}
          </span>
        ) : (
          hunk.state === 'read' && (
            <span className="ml-auto shrink-0">
              <ViewSwitch view={view} set={set} hunk={hunk} />
            </span>
          )
        )}
      </div>
      {hunk.state === 'read' ? (
        <CodeLines hunk={hunk} view={view} lit={lit} dim={dim} gaps={gaps} />
      ) : (
        <div className="bg-raised px-3 py-1 font-mono text-meta text-muted">
          {hunk.ref}
          {hunk.state === 'missing' && ` — ${hunk.reason}`}
        </div>
      )}
    </div>
  )
}

/** A step's code in full, under its row on Rail, in Split's column and on a fan. */
export function StepCodeBlocks({ code }: { code: StepCode | null }) {
  if (code === null) return null
  return (
    <div data-step-code className="mt-1 flex flex-col gap-2">
      {code.lines.map((h, i) => (
        <CodeBlock key={i} hunk={h} />
      ))}
    </div>
  )
}

/**
 * A station's key lines under its title: 11px mono, no numbers, each line wrapped at
 * spaces and hung 2ch under itself. On the station being read, which is ink, they are in
 * the ground's colour, and an added line's tint is the ground's at 15%.
 */
export function StationLines({ code, reading }: { code: StepCode | null; reading: boolean }) {
  const rows = stationRows(code?.key ?? [])
  if (rows.length === 0) return null
  const C = STATION_CODE
  const tint = reading ? 'bg-ground/15' : 'bg-added-bg'
  const lineBg = (l: HunkLine) => (l.kind === 'added' ? tint : '')
  return (
    <div
      data-station-code
      className={`mt-1.5 border-t pt-1 font-mono ${reading ? 'border-ground/25' : 'border-rule'}`}
      style={{ fontSize: C.size, lineHeight: `${C.row}px` }}
    >
      {rows.map((r, k) =>
        r.kind === 'gap' ? (
          <div
            key={k}
            data-elided
            className={reading ? 'text-ground/60' : 'text-muted'}
            style={{ paddingLeft: C.mark }}
          >
            ⋯
          </div>
        ) : (
          <div key={k} className={`flex ${lineBg(r.line)}`}>
            <span className="shrink-0" style={{ width: C.mark }} />
            <span
              className={`min-w-0 break-words whitespace-pre-wrap ${reading ? 'text-ground' : 'text-ink'}`}
              style={{ paddingLeft: '2ch', textIndent: '-2ch' }}
            >
              {r.text === '' ? ' ' : r.text}
            </span>
          </div>
        ),
      )}
    </div>
  )
}

/** The code's or text's width beside its annotations, and the gutter its connectors cross. */
const CODE_W = 560
const GUTTER = 24
/** Narrower than this, the annotations stack under the code. */
const SIDE_BY_SIDE = CODE_W + 44 + 300
/** How far the first row may rise over the block's top, rather than open a gap under its head. */
const RISE = 16
/** The room between one row's foot and the next row's top. */
const ROW_GAP = 8
/** How far the lines a pointed row does not name fade, as the bracket round dialled it. */
const SIDE_DIM = 0.6

function RangeTag({ annotation, on }: { annotation: Annotation; on: boolean }) {
  return (
    <span data-range className={`font-mono text-tag ${on ? 'text-ink' : 'text-muted'}`}>
      {annotation.tag ?? `lines ${annotation.from}–${annotation.to}`}
    </span>
  )
}

/**
 * The row the reader is pointing at, which lights its lines. A wheel or trackpad scroll
 * carries rows under a pointer that rests over the column, and the browser fires
 * `mouseenter`, and in Chrome a `pointermove`, as each passes, so taking those as pointing
 * would flicker the code's lines from row to row as the page scrolls. A move counts only
 * when the pointer's place in the window differs from the last move anywhere on the page
 * (none seen yet counts as no move), and a scroll of the window clears it.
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

/** A shown line's top and foot inside the snippet, with the gaps opened above it taken out. */
interface Span {
  readonly top: number
  readonly foot: number
}

/** What the layout is worked out from: none of it moves when a gap opens. */
interface Measured {
  /** Each shown line by its place in the hunk, in the order drawn. */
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
 */
function measure(box: HTMLElement, rows: readonly (HTMLElement | null)[]): Measured {
  const top = box.getBoundingClientRect().top
  const lines = new Map<number, Span>()
  let opened = 0
  for (const el of box.querySelectorAll<HTMLElement>('[data-gap], [data-line]')) {
    const r = el.getBoundingClientRect()
    if (el.hasAttribute('data-gap')) {
      opened += r.height
      continue
    }
    lines.set(Number(el.getAttribute('data-line')), {
      top: Math.round(r.top - top - opened),
      foot: Math.round(r.bottom - top - opened),
    })
  }
  return {
    lines,
    rows: rows.map((el) => {
      if (el === null) return { h: 0, title: 0 }
      const r = el.getBoundingClientRect()
      const t = el.querySelector('[data-title]')?.getClientRects()[0]
      return {
        h: Math.round(r.height),
        title: t === undefined ? 0 : Math.round(t.top + t.height / 2 - r.top),
      }
    }),
  }
}

/** Where each row sits, the gaps the code opens so it can, and each row's connector. */
interface Placed {
  readonly tops: readonly number[]
  readonly gaps: ReadonlyMap<number, number>
  readonly wires: readonly ({
    readonly a: number
    readonly b: number
    readonly y: number
    readonly one: boolean
  } | null)[]
  readonly foot: number
}

/**
 * Each row's title level with the first line of its range. A row that would sit over the
 * one above it is pushed down, and the code opens a gap of the same height before that line,
 * so everything under it moves with the row and no row drifts from its lines. Only the first
 * may rise over the block's top, by `RISE`. The view model hands the annotations over in the
 * order of their lines, so a range can only start on the first line of one already placed, never
 * above it. Such a range cannot be caught up by a gap: one opened before its line would move
 * that earlier range's lines down and leave its row over blank code. So its row drifts under the
 * one above, opening no gap, and its connector slopes inside its bracket instead. A gap
 * therefore only ever opens below every first line already placed.
 */
function place(annotations: readonly Annotation[], m: Measured | null): Placed {
  const shown = [...(m?.lines ?? new Map<number, Span>())]
  const gaps = new Map<number, number>()
  // The gaps opened so far, and the lowest natural top of any placed range's first line,
  // whether or not a gap opened for it: a row that is level without one still has lines a
  // later gap above them would move.
  let extra = 0
  let lowest = Number.NEGATIVE_INFINITY
  let floor = -RISE
  const tops = annotations.map((n, i) => {
    const row = m?.rows[i] ?? { h: 0, title: 0 }
    const first = shown.find(([at]) => at >= n.from && at <= n.to)
    if (first === undefined || first[1].top <= lowest) {
      const t = Math.max(floor, 0)
      floor = t + row.h + ROW_GAP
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
    floor = t + row.h + ROW_GAP
    return t
  })
  const drawn = (natural: number) =>
    natural +
    [...gaps].reduce((s, [at, g]) => s + ((m?.lines.get(at)?.top ?? 0) <= natural ? g : 0), 0)
  const wires = annotations.map((n, i) => {
    const on = shown.filter(([at]) => at >= n.from && at <= n.to).map(([, l]) => l)
    const f = on.at(0)
    const l = on.at(-1)
    if (f === undefined || l === undefined) return null
    const a = drawn(f.top)
    const b = drawn(l.top) + (l.foot - l.top)
    const to = (tops[i] ?? 0) + (m?.rows[i]?.title ?? 0)
    return { a, b, y: Math.min(Math.max(to, a + 3), b - 3), one: on.length === 1 }
  })
  return { tops, gaps, wires, foot: floor - ROW_GAP }
}

/**
 * One row's connector across the gutter. A range of two or more lines is bracketed in the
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
 * What an annotated figure draws on its left: its lines, the range a pointed row names
 * lit and the rest faded by `dim`, and side by side, opened by `gaps` so each row sits level.
 * The lines carry `data-line` with their place, and a gap `data-gap`, which is what the
 * layout measures.
 */
export type DrawLines = (p: {
  readonly lit: Lit | null
  readonly dim: number
  readonly gaps: ReadonlyMap<number, number> | undefined
}) => ReactNode

interface AnnotatedProps {
  readonly draw: DrawLines
  readonly annotations: readonly Annotation[]
  readonly current: string | null
  readonly onOpen: OpenPage
  /** Drawn under an annotation's row: a sketch's links to its code. */
  readonly under?: ((i: number) => ReactNode) | undefined
}

/**
 * The code on the left, scrolling with the page, and each annotation's claim row beside it
 * with its title level with its range's first line, tied to it by a bracket and a line
 * (`.atelier/2026-09/annotated-code/2026-09-28-final/bracket-pin.tsx`). Rows are taller than
 * the lines they explain, so the code opens blank gaps between its lines to keep each row
 * level (`place`). Pointing at a row lights its lines, until the pointer leaves it or the
 * page scrolls (`usePointed`).
 *
 * The code was pinned for a while, with the row at the reading line lighting its lines, so
 * that rows pushed ever further below their lines stayed tied to them. Opening gaps in the
 * code keeps every row level instead, and the person picked that over pinning.
 */
function SideBySide({ draw, annotations, current, onOpen, under }: AnnotatedProps) {
  const { pointed, point, leave } = usePointed()
  const litNote = pointed === null ? null : (annotations[pointed] ?? null)
  const box = useRef<HTMLDivElement>(null)
  const rows = useRef<(HTMLDivElement | null)[]>([])
  const [m, setM] = useState<Measured | null>(null)
  const read = useCallback(() => {
    const el = box.current
    if (el === null) return
    const next = measure(el, rows.current.slice(0, annotations.length))
    // Only a change sets state, or reading after every render would never settle.
    setM((was) => (sameMeasure(was, next) ? was : next))
  }, [annotations.length])
  // After every render, for the view's switch, and on any resize: a leaf opening in place,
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
  const { tops, gaps, wires, foot } = place(annotations, m)
  return (
    <div
      ref={box}
      data-annotated
      className="relative flex items-start"
      style={{ minHeight: Math.max(foot, 0) }}
    >
      <div className="shrink-0" style={{ width: CODE_W }}>
        {draw({ lit: litNote, dim: SIDE_DIM, gaps })}
      </div>
      <svg
        className="absolute top-0 overflow-visible"
        style={{ left: CODE_W }}
        width={GUTTER}
        height={Math.max(foot, 1)}
        aria-hidden="true"
      >
        {wires.map((w, i) =>
          w === null ? null : (
            <path
              key={i}
              data-connector={annotations[i]?.row.id}
              d={wirePath(w)}
              fill="none"
              className={pointed === i ? 'stroke-ink' : 'stroke-rule-strong'}
              strokeWidth={pointed === i ? 1.5 : 1}
            />
          ),
        )}
      </svg>
      <div className="relative min-w-0 flex-1 self-stretch" style={{ marginLeft: GUTTER }}>
        {annotations.map((n, i) => (
          <div
            key={n.row.id}
            ref={(el) => {
              rows.current[i] = el
            }}
            data-annotation={n.row.id}
            data-lit={pointed === i ? '' : undefined}
            onPointerMove={(e) => point(i, e.clientX, e.clientY)}
            onPointerLeave={leave}
            className="absolute right-0 left-0 flex flex-col"
            style={{ top: tops[i] ?? 0 }}
          >
            <div className="flex">
              <ClaimRow row={n.row} current={n.row.id === current} onOpen={onOpen} rule={false} />
            </div>
            {under?.(i)}
          </div>
        ))}
      </div>
    </div>
  )
}

/**
 * Where there is no room beside the code, as on a phone: the rows stack under it, each
 * with its range tag, which a tap lights its lines by. A tap on the row opens it.
 */
function Stacked({ draw, annotations, current, onOpen, under }: AnnotatedProps) {
  const [lit, setLit] = useState<number | null>(null)
  const litNote = lit === null ? null : (annotations[lit] ?? null)
  return (
    <div data-annotated>
      {draw({ lit: litNote, dim: DIM, gaps: undefined })}
      <div className="mt-3 flex flex-col gap-2">
        {annotations.map((n, i) => (
          <div
            key={n.row.id}
            data-annotation={n.row.id}
            className={`border-l-2 ${lit === i ? 'border-ink' : 'border-rule'}`}
          >
            <button
              type="button"
              aria-pressed={lit === i}
              onClick={() => setLit(lit === i ? null : i)}
              className="cursor-pointer pt-1 pl-3"
            >
              <RangeTag annotation={n} on={lit === i} />
            </button>
            <div className="flex">
              <ClaimRow row={n.row} current={n.row.id === current} onOpen={onOpen} rule={false} />
            </div>
            {under?.(i)}
          </div>
        ))}
      </div>
    </div>
  )
}

/**
 * Lines with claims beside them, as the annotated snippet lays them out, whatever the lines
 * are: code, a quoted text, a sketch. Side by side where there is room, the rows stacked
 * under the lines where there is not, as on a phone.
 */
export function Annotated(props: AnnotatedProps) {
  const box = useRef<HTMLDivElement>(null)
  const w = useWidth(box)
  return (
    <div ref={box}>
      {w === 0 ? null : w < SIDE_BY_SIDE ? <Stacked {...props} /> : <SideBySide {...props} />}
    </div>
  )
}

/** A snippet in a body: its blocks, or with annotations, the code and its claims beside it. */
export function SnippetView({
  code,
  annotations,
  current,
  onOpen,
}: {
  code: readonly FoldedHunk[]
  annotations: readonly Annotation[]
  current: string | null
  onOpen: OpenPage
}) {
  // The annotated block keeps its view, since its annotations light it in either.
  const [view, setView] = useState<CodeView>('code')
  const only = code.at(0)
  if (annotations.length === 0 || only === undefined) {
    return (
      <div className="flex flex-col gap-2">
        {code.map((h, i) => (
          <CodeBlock key={i} hunk={h} />
        ))}
      </div>
    )
  }
  return (
    <Annotated
      draw={({ lit, dim, gaps }) => (
        <CodeBlock hunk={only} lit={lit} dim={dim} gaps={gaps} view={{ view, set: setView }} />
      )}
      annotations={annotations}
      current={current}
      onOpen={onOpen}
    />
  )
}
