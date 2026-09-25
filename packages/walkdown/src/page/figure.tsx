import type { Figure as FigureModel, FigureSide } from '../view/model.ts'
import type { SourceLine, Span } from './source.ts'
import { sourceLines } from './source.ts'
import { TableView } from './table.tsx'

/*
 * A stage's figure: the record's own text, before and after, drawn as source, or a table
 * drawn as a detail table is. Nothing in it is highlighted — no computed diff tint and no
 * author emphasis. The stage's line and its claims do the pointing.
 *
 * A grid rather than two flex columns. Side by side, the labels share one row and the
 * boxes share the next, so the two line up and the shorter box takes the taller one's
 * height. Below the `@xl` container width the grid flows by row instead: label, box,
 * label, box, each box at its own height. A container query rather than a viewport
 * breakpoint, because the same stage is drawn full width on a page and narrower in a
 * drawer.
 */

const LABEL: Readonly<Record<FigureSide['label'], string>> = {
  before: 'Before',
  after: 'After',
  'as written': 'As written',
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

function Line({ line }: { line: SourceLine }) {
  const box = 'pr-2.5 pl-2 break-words whitespace-pre-wrap [overflow-wrap:anywhere]'
  if (line.kind === 'blank') return <div className={`${box} min-h-[0.8em]`} />
  if (line.kind === 'elided') return <div className={`${box} text-muted italic`}>{line.text}</div>
  if (line.kind === 'heading') {
    return (
      <div className={`${box} font-semibold`}>
        <span className="font-normal text-muted">{line.marks} </span>
        {line.text}
      </div>
    )
  }
  if (line.kind === 'key') {
    return (
      <div className={box}>
        {line.lead}
        <span className="font-semibold">{line.key}</span>
        {line.rest}
      </div>
    )
  }
  return (
    <div className={box}>
      {line.kind === 'item' && <span className="text-muted">- </span>}
      <Spans spans={line.spans} />
    </div>
  )
}

function Side({ side, index }: { side: FigureSide; index: number }) {
  return (
    <>
      <div className={`flex min-w-0 flex-col gap-0.5 ${index > 0 ? 'mt-2.5 @xl:mt-0' : ''}`}>
        <span className="font-mono text-label text-muted uppercase">{LABEL[side.label]}</span>
        <span className="font-mono text-where text-muted">{side.where}</span>
      </div>
      <div
        data-figure-side={side.label}
        className="min-w-0 self-stretch border border-rule-strong bg-ground py-2.5 font-mono text-code"
      >
        {sourceLines(side.text).map((line, i) => (
          <Line key={i} line={line} />
        ))}
      </div>
    </>
  )
}

export function FigureView({ figure }: { figure: FigureModel }) {
  if (figure.kind === 'table') {
    return <TableView columns={figure.columns} rows={figure.rows} caption={figure.caption} />
  }
  const pair = figure.sides.length > 1
  return (
    <div className="@container">
      <figure
        className={`m-0 grid grid-flow-row grid-cols-[minmax(0,1fr)] gap-x-4 gap-y-1.5 ${
          pair ? '@xl:grid-flow-col @xl:grid-cols-2 @xl:grid-rows-[auto_1fr]' : ''
        }`}
      >
        {figure.sides.map((side, i) => (
          <Side key={side.label} side={side} index={i} />
        ))}
      </figure>
    </div>
  )
}
