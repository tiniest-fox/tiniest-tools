import type { ReactNode } from 'react'
import { Fragment } from 'react'
import type { BodyBlock, Drawn } from '../view/model.ts'
import type { ShownText } from '../view/whitespace.ts'
import { AtlasFigure } from './atlas.tsx'
import { SnippetView } from './code.tsx'
import { CompareFigure } from './compare.tsx'
import { DataTableView } from './data.tsx'
import { bytesLabel, FigureView, hang, ShownRuns } from './figure.tsx'
import { FlowBlock } from './flow.tsx'
import { GalleryView } from './gallery.tsx'
import { MarkdownView } from './markdown.tsx'
import type { OpenPage } from './row.tsx'
import { ShiftView } from './shift.tsx'
import { TableView } from './table.tsx'
import { CasesView, ExcerptView, SketchView } from './text.tsx'
import { WalkBlock } from './walk.tsx'

/*
 * A claim's body, block by block in the order written: markdown, and the figures. Every
 * block keeps to the measure except a Split flow, whose map sits beside its steps, an
 * annotated snippet, whose rows sit beside its code, and a walkthrough, whose table sits
 * beside its step: those need the page's full width.
 */

/** A figure other than a flow, drawn as the record holds it or with its whitespace shown. */
function FigureBlock({
  figure,
  shown,
  colour,
}: {
  figure: Drawn
  shown: readonly ShownText[] | null
  colour: readonly [string, string] | null
}) {
  if (figure.type === 'table') {
    return (
      <TableView
        columns={figure.columns ?? []}
        rows={figure.rows ?? []}
        caption={figure.caption ?? null}
      />
    )
  }
  if (figure.type === 'image') {
    return (
      <figure className="m-0">
        <img src={figure.src} alt={figure.alt} className="max-w-full border border-rule" />
        {figure.caption !== undefined && (
          <figcaption className="mt-1.5 text-muted">
            <MarkdownView text={figure.caption} size="small" />
          </figcaption>
        )}
      </figure>
    )
  }
  if (figure.type === 'gallery') return <GalleryView groups={figure.groups} />
  if (figure.type === 'shift') return <ShiftView before={figure.before} after={figure.after} />
  if (figure.type === 'before-after') {
    return (
      <div>
        <FigureView
          sides={[
            {
              label: 'before',
              ...figure.before,
              shown: shown?.[0] ?? null,
              colour: colour?.[0] ?? null,
            },
            {
              label: 'after',
              ...figure.after,
              shown: shown?.[1] ?? null,
              colour: colour?.[1] ?? null,
            },
          ]}
        />
        {figure.how !== undefined && (
          <div className="mt-1.5 text-muted">
            <MarkdownView text={figure.how} size="small" />
          </div>
        )}
      </div>
    )
  }
  return <ExcerptFigure figure={figure} shown={shown?.[0]} />
}

/** A plain excerpt, as written or with its whitespace shown: one with more is a text block. */
function ExcerptFigure({
  figure,
  shown: text,
}: {
  figure: Extract<Drawn, { type: 'excerpt' }>
  shown: ShownText | undefined
}) {
  return (
    <figure className="border border-rule">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-rule px-3 py-1.5">
        <span className="font-mono text-label text-muted uppercase">
          {figure.src === 'derived' ? 'Derived' : 'As written'}
          {text !== undefined && <span data-bytes=""> · {bytesLabel(text)}</span>}
        </span>
        <span className="font-mono text-where text-muted">{figure.where}</span>
      </div>
      {text === undefined ? (
        <>
          {/* Line by line, so a long line wraps under its own start, as a before-after's does. */}
          <div className="max-h-72 overflow-auto bg-raised py-2.5 pr-3 font-mono text-code">
            {/* A block scalar's closing newline is not a line the author wrote. */}
            {(figure.text ?? '')
              .replace(/\n$/, '')
              .split('\n')
              .map((line, i) => (
                <div
                  key={i}
                  className="min-h-[1lh] break-words whitespace-pre-wrap [overflow-wrap:anywhere]"
                  style={hang(line, '0.75rem')}
                >
                  {line}
                </div>
              ))}
          </div>
        </>
      ) : (
        <pre className="max-h-72 overflow-auto bg-raised px-3 py-2.5 font-mono text-code whitespace-pre-wrap">
          {text.lines.map((runs, i) => (
            // The glyph ␊ ends a line but breaks nothing, so the break is ours.
            <Fragment key={i}>
              {i > 0 && '\n'}
              <ShownRuns runs={runs} side={null} />
            </Fragment>
          ))}
        </pre>
      )}
      {figure.how !== undefined && (
        <figcaption className="border-t border-rule px-3 py-1.5 text-muted">
          <MarkdownView text={figure.how} size="small" />
        </figcaption>
      )}
    </figure>
  )
}

/** A table read from its data file, a comparison or an atlas. */
function resolvedBlock(
  b: Extract<BodyBlock, { kind: 'data' | 'compare' | 'atlas' }>,
  i: number,
  current: string | null,
  onOpen: OpenPage,
): ReactNode {
  if (b.kind === 'data') {
    return (
      <div key={i} data-figure="table" className="max-w-measure">
        <DataTableView data={b.data} />
      </div>
    )
  }
  if (b.kind === 'compare') {
    return (
      // Two answers face each other beside the aspect names, past the measure.
      <div key={i} data-figure="compare" className="max-w-wide">
        <CompareFigure c={b.compare} />
      </div>
    )
  }
  return (
    <div key={i} data-figure="atlas" className="max-w-measure">
      <AtlasFigure a={b.atlas} current={current} onOpen={onOpen} />
    </div>
  )
}

/**
 * `current` is the claim a link landed on, a leaf drawn on this page, so its step or row is lit;
 * `arrival` counts the reader's arrivals, so a flow can show it again each time (`FlowBlock`).
 * `data-figure` names each figure for `walkdown audit`, which screenshots one per figure.
 */
export function Body({
  body,
  current,
  arrival,
  onOpen,
}: {
  body: readonly BodyBlock[]
  current: string | null
  arrival: number
  onOpen: OpenPage
}) {
  if (body.length === 0) return null
  return (
    <div className="mt-6 flex flex-col gap-6">
      {body.map((b, i) => {
        if (b.kind === 'flow') {
          return (
            <div
              key={i}
              data-figure="flow"
              // Split's map and steps take the page's width; Rail and a fan keep the measure.
              className={b.flow.shape === 'split' ? '' : 'max-w-measure'}
            >
              <FlowBlock flow={b.flow} current={current} arrival={arrival} onOpen={onOpen} />
            </div>
          )
        }
        if (b.kind === 'walkthrough') {
          return (
            // The step and its table sit side by side, past the measure.
            <div key={i} data-figure="walkthrough" className="max-w-wide">
              <WalkBlock walk={b.walk} current={current} arrival={arrival} onOpen={onOpen} />
            </div>
          )
        }
        if (b.kind === 'excerpt' || b.kind === 'cases' || b.kind === 'sketch') {
          // An annotated text's claims sit beside it, past the measure, as a snippet's do.
          const annotated =
            b.kind === 'cases'
              ? b.cases.some((c) => c.blocks.some((t) => t.annotations.length > 0))
              : b.block.annotations.length > 0
          return (
            <div
              key={i}
              data-figure={b.kind}
              className={annotated ? 'max-w-wide' : 'max-w-measure'}
            >
              {b.kind === 'excerpt' && <ExcerptView b={b} current={current} onOpen={onOpen} />}
              {b.kind === 'cases' && <CasesView b={b} current={current} onOpen={onOpen} />}
              {b.kind === 'sketch' && <SketchView b={b} current={current} onOpen={onOpen} />}
            </div>
          )
        }
        if (b.kind === 'data' || b.kind === 'compare' || b.kind === 'atlas') {
          return resolvedBlock(b, i, current, onOpen)
        }
        if (b.kind === 'snippet') {
          return (
            <div
              key={i}
              data-figure="snippet"
              // An annotated snippet's rows sit beside its code, past the measure.
              className={b.annotations.length > 0 ? 'max-w-wide' : 'max-w-measure'}
            >
              <SnippetView
                code={b.code}
                annotations={b.annotations}
                current={current}
                onOpen={onOpen}
              />
            </div>
          )
        }
        return (
          <div
            key={i}
            data-figure={b.kind === 'markdown' ? undefined : b.figure.type}
            className="max-w-measure"
          >
            {b.kind === 'markdown' ? (
              <MarkdownView text={b.text} size="body" />
            ) : (
              <FigureBlock figure={b.figure} shown={b.shown} colour={b.colour} />
            )}
          </div>
        )
      })}
    </div>
  )
}
