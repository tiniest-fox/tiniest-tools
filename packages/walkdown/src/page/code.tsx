import type { RefObject } from 'react'
import { useEffect, useRef, useState } from 'react'
import { parseHunkRef } from '../record/walk.ts'
import type { FoldedHunk, HunkLine, Annotation, StepCode } from '../view/model.ts'
import { countsOf, lineTag, linesOf } from '../view/model.ts'
import { indentOf, READING_LINE, STATION_CODE, stationRows } from './map.ts'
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
 * of an annotated snippet, pinned while its annotations, claim rows beside it, scroll past
 * and light the lines they explain. A map's station draws only its step's key lines, smaller, wrapped under themselves (`StationLines`).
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

/** A range of a hunk's printed lines to set off, the rest dimmed. */
interface Lit {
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

/** How far the lit lines' others fade, as the round drew it. */
const DIM = 0.4

/**
 * The lines of one block: a number, a mark column, the text. `⋯` between runs has no
 * number. In `code` an added line is tinted and marked nothing else; in `diff` every line
 * is marked as a diff marks it, and a removed line shows its old number.
 */
function CodeLines({
  hunk,
  view,
  lit,
  room,
}: {
  hunk: FoldedHunk
  view: CodeView
  lit: Lit | null
  room: number | undefined
}) {
  const box = useRef<HTMLDivElement>(null)
  const from = lit?.from ?? null
  const to = lit?.to ?? null
  // Centres the lit lines in a block that scrolls, as the map glides to its station.
  useEffect(() => {
    const el = box.current
    if (el === null || room === undefined || from === null || to === null) return
    if (el.scrollHeight <= el.clientHeight) return
    const shown = [...el.querySelectorAll<HTMLElement>('[data-line]')].filter((l) => {
      const at = Number(l.getAttribute('data-line'))
      return at >= from && at <= to
    })
    const first = shown.at(0)
    const last = shown.at(-1)
    if (first === undefined || last === undefined) return
    const mid = (first.offsetTop + last.offsetTop + last.offsetHeight) / 2
    el.scrollTo({ top: mid - el.clientHeight / 2, behavior: 'smooth' })
  }, [from, to, room, view])
  const runs = shownRuns(hunk, view)
  // Dedented over every line, not the view's, so switching views does not shift the text.
  const cut = indentOf(linesOf(hunk))
  const digits = Math.max(1, ...linesOf(hunk).map((l) => String(l.new ?? l.old ?? 0).length))
  const num = { width: `calc(${digits}ch + 0.75rem)` }
  const on = (l: HunkLine) => lit !== null && l.at >= lit.from && l.at <= lit.to
  return (
    <div
      ref={box}
      className={`relative font-mono text-code ${room === undefined ? 'overflow-x-auto' : 'overflow-auto'}`}
      style={room === undefined ? undefined : { maxHeight: room }}
    >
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
              const ink = view === 'diff' ? INK[l.kind] : 'text-ink'
              const text = l.text.slice(cut)
              return (
                <div
                  key={l.at}
                  data-line={l.at}
                  data-kind={l.kind}
                  className={`flex ${on(l) ? 'bg-raised' : tint}`}
                  style={lit !== null && !on(l) ? { opacity: DIM } : undefined}
                >
                  <span className="shrink-0 pr-2 text-right text-muted select-none" style={num}>
                    {view === 'diff' && l.kind === 'removed' ? l.old : l.new}
                  </span>
                  <span className={`w-3 shrink-0 text-center select-none ${ink}`}>
                    {view === 'diff' ? SIGN[l.kind] : ''}
                  </span>
                  <span className={`pr-3 whitespace-pre ${ink}`}>{text === '' ? ' ' : text}</span>
                </div>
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
 */
export function CodeBlock({
  hunk,
  lit = null,
  view: fixed,
  room,
}: {
  hunk: FoldedHunk
  lit?: Lit | null
  /** An annotated snippet keeps its view itself, since its annotations light it. */
  view?: { readonly view: CodeView; readonly set: (v: CodeView) => void }
  /**
   * The most its lines may take, for a block pinned in the window; past it they scroll
   * inside the block and follow the lit lines. Left out, the block is as tall as its code.
   */
  room?: number
}) {
  const [own, setOwn] = useState<CodeView>('code')
  const view = fixed?.view ?? own
  const set = fixed?.set ?? setOwn
  const path = parseHunkRef(hunk.ref).file
  const slash = path.lastIndexOf('/')
  const tag = lineTag(linesOf(hunk))
  return (
    <div data-code={hunk.ref} className="@container min-w-0 border border-rule-strong bg-ground">
      <div className="flex h-8 items-center gap-2 border-b border-rule px-3 font-mono text-tag">
        <span className="min-w-0 truncate">
          <span className="hidden text-muted @md:inline">{path.slice(0, slash + 1)}</span>
          <span className="text-ink">{path.slice(slash + 1)}</span>
          {tag !== null && <span className="text-muted"> {tag}</span>}
        </span>
        {hunk.state === 'read' && (
          <span className="ml-auto shrink-0">
            <ViewSwitch view={view} set={set} hunk={hunk} />
          </span>
        )}
      </div>
      {hunk.state === 'read' ? (
        <CodeLines hunk={hunk} view={view} lit={lit} room={room} />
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

/** The code's width beside its annotations, and the gutter between them. */
const CODE_W = 560
const GUTTER = 44
/** Narrower than this, the annotations stack under the code. */
const SIDE_BY_SIDE = CODE_W + GUTTER + 300
/** The code's pin from the window's top, and the room it leaves under it. */
const PIN = 16
/** A block's head and its borders, over and under its lines. */
const HEAD = 34

function RangeTag({ annotation, on }: { annotation: Annotation; on: boolean }) {
  return (
    <span data-range className={`font-mono text-tag ${on ? 'text-ink' : 'text-muted'}`}>
      {annotation.tag ?? `lines ${annotation.from}–${annotation.to}`}
    </span>
  )
}

/** The window's height, kept current. */
function useWindowHeight(): number {
  const [h, setH] = useState(() => window.innerHeight)
  useEffect(() => {
    const on = () => setH(window.innerHeight)
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return h
}

/**
 * Which annotation is being read: the last whose top has passed the reading line, as a
 * flow's column picks its step. None before the first has passed it, so code the reader has
 * not reached is not dimmed, and none once the snippet's foot has, so code scrolled past
 * is left as it was drawn.
 */
function useAnnotationRead(box: RefObject<HTMLElement | null>): number | null {
  const [at, setAt] = useState<number | null>(null)
  useEffect(() => {
    const on = () => {
      const el = box.current
      if (el === null) return
      const line = window.innerHeight * READING_LINE
      let best: number | null = null
      if (el.getBoundingClientRect().bottom > line) {
        el.querySelectorAll('[data-annotation]').forEach((n, i) => {
          if (n.getBoundingClientRect().top <= line) best = i
        })
      }
      setAt(best)
    }
    on()
    document.addEventListener('scroll', on, true)
    window.addEventListener('resize', on)
    return () => {
      document.removeEventListener('scroll', on, true)
      window.removeEventListener('resize', on)
    }
  }, [box])
  return at
}

/**
 * The row the reader is pointing at, which lights its lines over the reading line's. A
 * wheel or trackpad scroll carries rows under a pointer that rests over the column, and
 * the browser fires `mouseenter`, and in Chrome a `pointermove`, as each passes, so taking
 * those as pointing would light the row under the pointer in place of the row being read.
 * A move counts only when the pointer's place in the window differs from the last move
 * anywhere on the page (none seen yet counts as no move), and a scroll of the window
 * clears it. Only the window's: the code block scrolling itself to the pointed
 * row's lines must not clear the pointing that moved it.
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

/**
 * The code pinned on the left, as a branching flow's map is, and the annotations' rows in a
 * column beside it that scrolls past. The annotation being read lights its lines and dims
 * the rest, and code taller than the window scrolls inside its block to keep those lines in
 * view. Moving the pointer onto a row lights its lines instead, until the pointer leaves
 * it or the page scrolls (`usePointed`).
 *
 * The rows used to sit level with their lines, pushed down past the one above, with an
 * elbow from each to its lines. They drifted further below their lines at each row, and
 * code longer than the window scrolled away from the rows explaining its foot; pinning the
 * code and lighting the lines ties each row to its lines at any length.
 */
function SideBySide({
  hunk,
  annotations,
  current,
  onOpen,
}: {
  hunk: FoldedHunk
  annotations: readonly Annotation[]
  current: string | null
  onOpen: OpenPage
}) {
  const [view, setView] = useState<CodeView>('code')
  const box = useRef<HTMLDivElement>(null)
  const read = useAnnotationRead(box)
  const { pointed, point, leave } = usePointed()
  const lit = pointed ?? read
  const litNote = lit === null ? null : (annotations[lit] ?? null)
  const room = useWindowHeight() - 2 * PIN - HEAD
  return (
    <div ref={box} data-annotated className="flex items-start">
      <div data-pinned className="sticky shrink-0 self-start" style={{ top: PIN, width: CODE_W }}>
        <CodeBlock hunk={hunk} lit={litNote} view={{ view, set: setView }} room={room} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2" style={{ paddingLeft: GUTTER }}>
        {annotations.map((n, i) => (
          <div
            key={n.row.id}
            data-annotation={n.row.id}
            data-read={read === i ? '' : undefined}
            onPointerMove={(e) => point(i, e.clientX, e.clientY)}
            onPointerLeave={leave}
            className={`flex flex-col border-l-2 ${lit === i ? 'border-ink' : 'border-rule'}`}
          >
            <div className="pt-1 pl-3">
              <RangeTag annotation={n} on={lit === i} />
            </div>
            <div className="flex">
              <ClaimRow row={n.row} current={n.row.id === current} onOpen={onOpen} rule={false} />
            </div>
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
function Stacked({
  hunk,
  annotations,
  current,
  onOpen,
}: {
  hunk: FoldedHunk
  annotations: readonly Annotation[]
  current: string | null
  onOpen: OpenPage
}) {
  const [lit, setLit] = useState<number | null>(null)
  const litNote = lit === null ? null : (annotations[lit] ?? null)
  return (
    <div data-annotated>
      <CodeBlock hunk={hunk} lit={litNote} />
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
          </div>
        ))}
      </div>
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
  const box = useRef<HTMLDivElement>(null)
  const w = useWidth(box)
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
    <div ref={box}>
      {w === 0 ? null : w < SIDE_BY_SIDE ? (
        <Stacked hunk={only} annotations={annotations} current={current} onOpen={onOpen} />
      ) : (
        <SideBySide hunk={only} annotations={annotations} current={current} onOpen={onOpen} />
      )}
    </div>
  )
}
