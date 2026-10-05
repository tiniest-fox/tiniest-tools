import type { ReactNode } from 'react'
import { createContext, Fragment, useContext, useState } from 'react'
import { Annotated as Overlay, type DrawLines, type Lit } from '@tiniestfox/kit/ui/annotated'
import { spansOf, type Runs, type SyntaxHue } from '@tiniestfox/kit/ui/syntax'
import type { Syntax } from '../record/embed.ts'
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

const HUE: Readonly<Record<SyntaxHue, string>> = {
  keyword: 'text-syntax-keyword',
  string: 'text-syntax-string',
  constant: 'text-syntax-constant',
  tag: 'text-syntax-tag',
  name: 'text-syntax-name',
  call: 'text-syntax-call',
  comment: 'text-syntax-comment italic',
  rule: 'text-syntax-rule font-medium',
  hole: 'text-syntax-hole',
}

/**
 * A line's text in its syntax runs, less the `cut` of indent every line of the block
 * loses. Runs are over the line as written, so the cut is taken off the front of them.
 */
export function coloured(text: string, runs: Runs | undefined, cut: number): ReactNode {
  if (runs === undefined || runs.length === 0) return text.slice(cut)
  return spansOf(text, runs, cut).map((s, i) =>
    s.hue === null ? (
      s.text
    ) : (
      <span key={i} className={HUE[s.hue]}>
        {s.text}
      </span>
    ),
  )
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

/**
 * Lines with claims beside them, as the annotated snippet lays them out, whatever the lines
 * are: code, a quoted text, a sketch. The layout is the kit's overlay; walkdown's rows are
 * the annotations' claim rows.
 */
export function Annotated({
  draw,
  annotations,
  current,
  onOpen,
  under,
}: {
  draw: DrawLines
  annotations: readonly Annotation[]
  current: string | null
  onOpen: OpenPage
  /** Drawn under an annotation's row: a sketch's links to its code. */
  under?: ((i: number) => ReactNode) | undefined
}) {
  return (
    <Overlay
      draw={draw}
      notes={annotations.map((a) => ({ ...a, id: a.row.id }))}
      row={(n) => (
        <div className="flex">
          <ClaimRow row={n.row} current={n.row.id === current} onOpen={onOpen} rule={false} />
        </div>
      )}
      under={under}
    />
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
