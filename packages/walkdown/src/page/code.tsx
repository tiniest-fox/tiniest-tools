import type { RefObject } from 'react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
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
 * of an annotated snippet, whose annotations are claim rows beside the lines they explain. A map's
 * station draws only its step's key lines, smaller, wrapped under themselves (`StationLines`).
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
function CodeLines({ hunk, view, lit }: { hunk: FoldedHunk; view: CodeView; lit: Lit | null }) {
  const runs = shownRuns(hunk, view)
  // Dedented over every line, not the view's, so switching views does not shift the text.
  const cut = indentOf(linesOf(hunk))
  const digits = Math.max(1, ...linesOf(hunk).map((l) => String(l.new ?? l.old ?? 0).length))
  const num = { width: `calc(${digits}ch + 0.75rem)` }
  const on = (l: HunkLine) => lit !== null && l.at >= lit.from && l.at <= lit.to
  return (
    <div className="overflow-x-auto font-mono text-code">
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
}: {
  hunk: FoldedHunk
  lit?: Lit | null
  /** An annotated snippet keeps its view itself, since its annotations are placed by it. */
  view?: { readonly view: CodeView; readonly set: (v: CodeView) => void }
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
        <CodeLines hunk={hunk} view={view} lit={lit} />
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

/** A block's head and its top border, and the room above its first line and each line's height. */
const HEAD = 34
const CODE_TOP = 4
const LINE = 20
/** The code's width beside its annotations, and the gutter the connectors run in. */
const CODE_W = 560
const GUTTER = 44
/** Narrower than this, the annotations stack under the code. */
const SIDE_BY_SIDE = CODE_W + GUTTER + 300
/** An annotation's range tag over its row, and the row's padding and address line over its title. */
const TAG_H = 18
const TITLE_AT = TAG_H + 12 + 17

/** Where each shown line sits in a block, by its place in the hunk, and the block's height. */
function lineYs(hunk: FoldedHunk, view: CodeView): { ys: Map<number, number>; h: number } {
  const ys = new Map<number, number>()
  let y = HEAD + CODE_TOP
  shownRuns(hunk, view).forEach((run, k) => {
    if (k > 0) y += LINE
    for (const l of run) {
      ys.set(l.at, y)
      y += LINE
    }
  })
  return { ys, h: y + CODE_TOP }
}

function RangeTag({ annotation, on }: { annotation: Annotation; on: boolean }) {
  return (
    <span data-range className={`font-mono text-tag ${on ? 'text-ink' : 'text-muted'}`}>
      {annotation.tag ?? `lines ${annotation.from}–${annotation.to}`}
    </span>
  )
}

/**
 * The code on the left and each annotation's row on the right, level with its lines where it
 * can be: rows are taller than the lines they explain, so each is measured and pushed down
 * past the one above it, and a bracket on the code's edge with an elbow to the row keeps a
 * pushed row tied to its lines. Pointing at a row lights its lines and dims the rest.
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
  const [lit, setLit] = useState<number | null>(null)
  const boxes = useRef<(HTMLDivElement | null)[]>([])
  const [hs, setHs] = useState<readonly number[]>(() => annotations.map(() => 72))
  useLayoutEffect(() => {
    const now = annotations.map((_, i) => boxes.current[i]?.offsetHeight ?? 72)
    if (now.some((h, i) => h !== hs[i])) setHs(now)
  })
  const { ys, h: codeH } = lineYs(hunk, view)
  let floor = 0
  const placed = annotations.map((n, i) => {
    const on = [...ys.entries()].filter(([at]) => at >= n.from && at <= n.to).map(([, y]) => y)
    const a = on.length === 0 ? null : Math.min(...on)
    const b = on.length === 0 ? null : Math.max(...on) + LINE
    const top = Math.max(floor, (a ?? floor) - TITLE_AT)
    floor = top + (hs[i] ?? 72) + 8
    return { a, b, top }
  })
  const height = Math.max(codeH + 2, floor)
  const litNote = lit === null ? null : (annotations[lit] ?? null)
  return (
    <div data-annotated className="relative flex items-start" style={{ height }}>
      <div className="shrink-0" style={{ width: CODE_W }}>
        <CodeBlock hunk={hunk} lit={litNote} view={{ view, set: setView }} />
      </div>
      <svg className="shrink-0 overflow-visible" width={GUTTER} height={height} aria-hidden="true">
        {placed.map((p, i) => {
          if (p.a === null || p.b === null) return null
          const mid = (p.a + p.b) / 2
          const to = p.top + TITLE_AT + 10
          return (
            <path
              key={i}
              data-connector
              d={`M1,${p.a + 3} H6 V${p.b - 3} H1 M6,${mid} H${GUTTER / 2} V${to} H${GUTTER - 4}`}
              fill="none"
              className={lit === i ? 'stroke-ink' : 'stroke-rule-strong'}
              strokeWidth={lit === i ? 1.5 : 1}
            />
          )
        })}
      </svg>
      <div className="relative min-w-0 flex-1 self-stretch">
        {annotations.map((n, i) => (
          <div
            key={n.row.id}
            ref={(el) => {
              boxes.current[i] = el
            }}
            data-annotation={n.row.id}
            onMouseEnter={() => setLit(i)}
            onMouseLeave={() => setLit(null)}
            className="absolute right-0 left-0 flex flex-col"
            style={{ top: placed[i]?.top ?? 0 }}
          >
            <div className="pl-3">
              <RangeTag annotation={n} on={lit === i} />
            </div>
            <div className="flex">
              <ClaimRow
                row={n.row}
                current={n.row.opens !== null && n.row.opens === current}
                onOpen={onOpen}
                rule={false}
              />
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
              <ClaimRow
                row={n.row}
                current={n.row.opens !== null && n.row.opens === current}
                onOpen={onOpen}
                rule={false}
              />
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
