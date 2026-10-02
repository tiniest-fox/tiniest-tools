import { useState } from 'react'
import type { CompareAnswer, CompareView } from '../view/model.ts'
import { sameWords } from '../view/model.ts'
import { PickButtons } from './lens.tsx'
import { MarkdownView } from './markdown.tsx'
import { Rich } from './rich.tsx'

/*
 * A comparison, as the comparison-figure round settled it (`.atelier/2026-10/
 * comparison-figure/2026-10-02-final/mirror-spine-v2.tsx`): the aspect names in a column on
 * `raised`, and two value columns split by one line down the middle, the left side
 * right-aligned against it and the right side left-aligned, so the two answers to an aspect
 * meet at the line. The line is each left cell's right edge, and every cell is padded
 * inside, so the edges meet and run unbroken from the header to the last row that differs.
 * A shared row is one answer across both columns, so nothing divides it.
 *
 * With more than one option facing the left, the flow's lens strip in the bar picks which:
 * all of them at once, stacked and each named, with the explanations left to the single
 * lenses; or one at a time, with why it was set aside under the figure.
 *
 * Only the desk was drawn. Under the `@2xl` container width the label column narrows, so
 * the two answers keep their room; a phone round has not settled it.
 */

const GLYPH = { yes: '✓', no: '✕', mixed: '◐' } as const
const SQUARE = {
  yes: 'bg-added-bg text-added',
  no: 'bg-removed-bg text-removed',
  mixed: 'bg-raised text-muted',
} as const

/** A verdict's mark: its glyph on a 16px square of its tint, with no edge. */
function Mark({ mark }: { mark: CompareAnswer['mark'] }) {
  if (mark === null) return null
  return (
    <span
      data-mark={mark}
      className={`inline-flex size-4 shrink-0 items-center justify-center font-mono text-[11px] leading-none ${SQUARE[mark]}`}
    >
      {GLYPH[mark]}
    </span>
  )
}

/** One option's answer: the verdict and its mark against the line, the explanation under it. */
function Answer({ a, right, stacked }: { a: CompareAnswer; right: boolean; stacked: boolean }) {
  return (
    <div
      className={`flex flex-col gap-0.5 ${right ? 'items-start text-left' : 'items-end text-right'}`}
    >
      <div className="flex items-center gap-1.5 font-mono text-small">
        {stacked && <span className="mr-2 font-sans text-tag text-muted">{a.option}</span>}
        {right && <Mark mark={a.mark} />}
        <span>
          <Rich text={a.verdict} />
        </span>
        {!right && <Mark mark={a.mark} />}
      </div>
      {!stacked && a.explanation !== null && (
        <div className="max-w-80 leading-normal text-muted">
          <MarkdownView text={a.explanation} size="meta" />
        </div>
      )}
    </div>
  )
}

const COLS =
  'grid grid-cols-[7rem_minmax(0,1fr)_minmax(0,1fr)] @2xl:grid-cols-[12rem_minmax(0,1fr)_minmax(0,1fr)]'
const LABEL = 'bg-raised px-3 py-2 text-small text-ink'
const CELL = 'px-4 py-2'
const LINE = 'border-r border-rule-strong'
// The standard table header's type (`TH`), on the figure's own padding.
const HEAD =
  'px-4 py-1.5 font-mono text-label font-medium text-muted uppercase [&_code]:normal-case'

export function CompareFigure({ c }: { c: CompareView }) {
  const [picked, setPicked] = useState(0)
  // Lens 0 faces every other option at once; lens n, the nth alone.
  const facing =
    c.lenses.length === 0 || picked === 0 ? c.others : c.others.slice(picked - 1, picked)
  const names = new Set(facing.map((o) => o.name))
  const stacked = facing.length > 1
  const alone = stacked ? undefined : facing.at(0)
  return (
    <div className="@container">
      <figure className="m-0 flex flex-col gap-2">
        <div className="flex flex-col gap-2">
          <div className="flex items-baseline gap-2 font-mono text-label text-muted uppercase">
            <span>Compare</span>
            {(c.heading !== null || c.lenses.length > 0) && (
              <span className="normal-case">
                {c.heading !== null && <Rich text={c.heading} />}
                {c.lenses.length > 0 &&
                  `${c.heading === null ? '' : ' · '}${c.lenses.length} lenses`}
              </span>
            )}
          </div>
          {c.lenses.length > 0 && (
            <div data-lenses className="flex flex-wrap gap-1.5">
              <PickButtons names={c.lenses} picked={picked} onPick={setPicked} />
            </div>
          )}
        </div>
        <div className="flex flex-col">
          <div className={`${COLS} border-b border-rule-strong`}>
            <div className="bg-raised" />
            <div className={`${HEAD} ${LINE} flex flex-col justify-end text-right`}>
              <span>
                <Rich text={c.left} />
              </span>
            </div>
            <div data-facing={alone?.name ?? ''} className={`${HEAD} flex flex-col justify-end`}>
              <span>
                <Rich text={alone?.name ?? c.lenses.at(0) ?? ''} />
              </span>
            </div>
          </div>
          {c.rows.map((r) => (
            <div key={r.name} data-aspect={r.name} className={`${COLS} border-b border-rule`}>
              <div className={LABEL}>
                <Rich text={r.name} marks />
              </div>
              <div className={`${CELL} ${LINE}`}>
                <Answer a={r.left} right={false} stacked={false} />
              </div>
              <div className={`${CELL} flex flex-col gap-1`}>
                {r.others
                  .filter((a) => names.has(a.option))
                  .map((a) => (
                    <div
                      key={a.option}
                      data-fails={a.fails ? '' : undefined}
                      className={a.fails ? 'bg-removed-bg px-1' : ''}
                    >
                      <Answer a={a} right stacked={stacked} />
                    </div>
                  ))}
              </div>
            </div>
          ))}
          {c.shared.map((s) => (
            <div key={s.name} data-shared={s.name} className={`${COLS} border-b border-rule`}>
              <div className={LABEL}>
                <Rich text={s.name} marks />
              </div>
              <div className={`${CELL} col-span-2 flex flex-col items-center gap-0.5 text-center`}>
                <div className="font-mono text-small">{sameWords(c)}</div>
                <div className="max-w-120 leading-normal text-muted">
                  <MarkdownView text={s.explanation} size="meta" />
                </div>
              </div>
            </div>
          ))}
        </div>
        {alone !== undefined && alone.because !== null && (
          <Under label="Set aside because" hue="text-removed" text={alone.because} />
        )}
        {c.cost !== null && <Under label="Cost" hue="text-tradeoff" text={c.cost} />}
      </figure>
    </div>
  )
}

/** A line under the figure, led by its mono label in its hue. */
function Under({ label, hue, text }: { label: string; hue: string; text: string }) {
  return (
    <div className="flex items-baseline gap-2">
      <span className={`shrink-0 font-mono text-label uppercase ${hue}`}>{label}</span>
      <MarkdownView text={text} size="small" />
    </div>
  )
}
