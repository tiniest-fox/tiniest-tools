import { useContext } from 'react'
import type { Run, ShownText } from '../view/whitespace.ts'
import { linesOf } from '../record/texts.ts'
import { TextRuns } from './code.tsx'
import { coloured } from './syntax.tsx'
import type { SourceLine, Span } from './source.ts'
import { hangOf, sourceLines } from './source.ts'

/*
 * A `before-after`: the record's own text, before and after, drawn as source. Nothing in
 * it is highlighted — no computed diff tint and no author emphasis. The claim's title and
 * line do the pointing. With `whitespace: shown` it is drawn from the view's runs instead:
 * glyphs muted, and what one side has and the other lacks tinted as a removed or an added
 * diff line is, because that is what it is.
 *
 * A grid rather than two flex columns. Side by side, the labels share one row and the
 * boxes share the next, so the two line up and the shorter box takes the taller one's
 * height. Below the `@xl` container width the grid flows by row instead: label, box,
 * label, box, each box at its own height. A container query rather than a viewport
 * breakpoint, because the same figure is drawn full width on a page and narrower in a
 * column.
 */

/** One side of a before-after, drawn as the record holds it. */
interface FigureSide {
  readonly label: 'before' | 'after'
  /** Where the text came from, drawn under the label. */
  readonly where: string
  readonly text: string
  /** The side as `whitespace: shown` draws it, or null to draw it as source. */
  readonly shown: ShownText | null
  /** Its syntax colour's key, for a figure with a `lang`; null to draw it as source. */
  readonly colour: string | null
}

const LABEL: Readonly<Record<FigureSide['label'], string>> = {
  before: 'Before',
  after: 'After',
}

function Spans({ spans }: { spans: readonly Span[] }) {
  return spans.map((span, i) => {
    if (span.kind === 'bold') {
      return (
        <b key={i} className="font-semibold">
          <span className="font-normal text-muted">**</span>
          {span.text.slice(2, -2)}
          <span className="font-normal text-muted">**</span>
        </b>
      )
    }
    if (span.kind === 'code') {
      return (
        <code key={i} className="bg-raised px-0.75 outline outline-rule">
          {span.text}
        </code>
      )
    }
    return <span key={i}>{span.text}</span>
  })
}

/**
 * A line of source that wraps under its own start rather than at the box's edge: the
 * hanging indent is padding, and the first line is pulled back to `pad` by `text-indent`.
 */
export function hang(raw: string, pad = '0.5rem') {
  const ch = hangOf(raw)
  return { paddingLeft: `calc(${pad} + ${ch}ch)`, textIndent: `-${ch}ch` }
}

const BOX = 'pr-2.5 break-words whitespace-pre-wrap [overflow-wrap:anywhere]'

function Line({ line, raw }: { line: SourceLine; raw: string }) {
  const style = hang(raw)
  if (line.kind === 'blank') return <div className={`${BOX} min-h-[0.8em]`} style={style} />
  if (line.kind === 'elided') {
    return (
      <div className={`${BOX} text-muted italic`} style={style}>
        {line.text}
      </div>
    )
  }
  if (line.kind === 'heading') {
    return (
      <div className={`${BOX} font-semibold`} style={style}>
        <span className="font-normal text-muted">{line.marks} </span>
        {line.text}
      </div>
    )
  }
  if (line.kind === 'key') {
    return (
      <div className={BOX} style={style}>
        {line.lead}
        <span className="font-semibold">{line.key}</span>
        {line.rest}
      </div>
    )
  }
  return (
    <div className={BOX} style={style}>
      {line.kind === 'item' && <span className="text-muted">- </span>}
      <Spans spans={line.spans} />
    </div>
  )
}

const MARKED: Readonly<Record<FigureSide['label'], string>> = {
  before: 'bg-removed-bg text-removed',
  after: 'bg-added-bg text-added',
}

/** One line of a shown text: glyphs muted, and a changed stretch tinted for its side. */
export function ShownRuns({
  runs,
  side,
}: {
  runs: readonly Run[]
  side: FigureSide['label'] | null
}) {
  return runs.map((run, i) => {
    if (run.changed && side !== null) {
      return (
        <mark key={i} data-changed="" className={MARKED[side]}>
          {run.text}
        </mark>
      )
    }
    return run.glyph ? (
      <span key={i} className="text-muted">
        {run.text}
      </span>
    ) : (
      <span key={i}>{run.text}</span>
    )
  })
}

/** A text's size in bytes, beside its label, when its whitespace is shown. */
export const bytesLabel = (shown: ShownText): string => `${shown.bytes} B`

function Side({ side, index }: { side: FigureSide; index: number }) {
  // `sourceLines` splits the same way, so each line keeps its raw text for its indent.
  const raw = side.text.split('\n')
  const colours = useContext(TextRuns)[side.colour ?? '']
  return (
    <>
      <div className={`flex min-w-0 flex-col gap-0.5 ${index > 0 ? 'mt-2.5 @xl:mt-0' : ''}`}>
        <span className="font-mono text-label text-muted uppercase">
          {LABEL[side.label]}
          {side.shown !== null && <span data-bytes=""> · {bytesLabel(side.shown)}</span>}
        </span>
        <span className="font-mono text-where text-muted">{side.where}</span>
      </div>
      <div
        data-figure-side={side.label}
        className="min-w-0 self-stretch border border-rule-strong bg-ground py-2.5 font-mono text-code"
      >
        {side.colour !== null
          ? // A language colours the text as code, so its markdown-like marks are left as written.
            linesOf(side.text).map((line, i) => (
              <div key={i} className={`${BOX} min-h-[1lh]`} style={hang(line)}>
                {coloured(line, colours?.[i], 0)}
              </div>
            ))
          : side.shown === null
            ? sourceLines(side.text).map((line, i) => (
                <Line key={i} line={line} raw={raw[i] ?? ''} />
              ))
            : side.shown.lines.map((runs, i) => (
                <div key={i} className={`${BOX} min-h-[1.25rem] pl-2`}>
                  <ShownRuns runs={runs} side={side.label} />
                </div>
              ))}
      </div>
    </>
  )
}

export function FigureView({ sides }: { sides: readonly FigureSide[] }) {
  return (
    <div className="@container">
      <figure className="m-0 grid grid-flow-row grid-cols-[minmax(0,1fr)] gap-x-4 gap-y-1.5 @xl:grid-flow-col @xl:grid-cols-2 @xl:grid-rows-[auto_1fr]">
        {sides.map((side, i) => (
          <Side key={side.label} side={side} index={i} />
        ))}
      </figure>
    </div>
  )
}
