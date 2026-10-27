// # The code block
//
// A code block with its right margin, as the chosen document view draws it
// (`.atelier/2026-10/doc-view/2026-10-22-final/shared.tsx`, `CodeBlock`): the lines at full
// width, their ground running to the view's left edge with the text on the prose's edge and
// the numbers in the room left of it, and each note in a margin beside its first line.
//
// The block is cut into chunks at each note's first line, and each chunk is one grid row, so
// a note taller than its lines opens a gap under them, shaded on its own, rather than drifting
// below. The lines a note covers carry a rule down their right edge. That is CSS grid and
// nothing measured, which is why this is not the kit's `Annotated`: that one draws a fixed
// column of lines with wires to rows beside it, a different design from the one chosen.

import { Fragment, useState, type CSSProperties } from 'react'
import { Coloured } from '@tiniestfox/kit/ui/code'
import type { Note, Row } from '../read/model.ts'
import { chunksOf, opened, type Drawn } from './layout.ts'
import { Md } from './markdown.tsx'

/** The sign a diff draws before an added or a deleted line. */
const SIGN = { add: '+', del: '−' } as const

/** One line: its numbers, a diff's sign, and its coloured text. */
function LineRow({ r, diff }: { r: Row; diff: boolean }) {
  return (
    <div className="lh-ln" data-tone={r.tone ?? undefined}>
      {diff ? <span className="lh-ln-n">{r.was ?? ''}</span> : null}
      <span className="lh-ln-n" data-last="">
        {r.tone === 'del' ? '' : (r.n ?? '')}
      </span>
      {diff ? (
        <span className="lh-ln-sign" data-sign={r.tone ?? undefined}>
          {r.tone === null ? '' : SIGN[r.tone]}
        </span>
      ) : null}
      <span className="lh-ln-t">
        {r.text === '' ? ' ' : <Coloured text={r.text} runs={r.runs ?? undefined} />}
      </span>
    </div>
  )
}

/** What sits before a line's text: its number columns, a diff's sign, the gap after them. */
const leadOf = (diff: boolean): string => `${(diff ? 80 : 40) + 2 + 16 + (diff ? 14 : 0)}px`

/** Inline style that may set custom properties. */
type Style = CSSProperties & Record<`--${string}`, string>

/**
 * Lines on the left at full width, notes in a right margin. `drawn` is the rows as folded;
 * a fold opens in place on click.
 */
export function CodeBlock({
  drawn,
  notes,
  diff = false,
}: {
  drawn: readonly Drawn[]
  notes: readonly Note[]
  diff?: boolean
}) {
  const [lit, setLit] = useState<number | null>(null)
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set())
  const visible = opened(drawn, open)
  const chunks = chunksOf(visible, notes)
  const style: Style = { '--lh-lead': leadOf(diff) }
  const line = (d: Drawn, key: number) =>
    'gap' in d ? (
      <button
        key={key}
        type="button"
        className="lh-gap"
        onClick={() => setOpen(new Set([...open, d.key]))}
      >
        ⋯ {d.gap.length} unchanged lines
      </button>
    ) : (
      <LineRow key={key} r={d.row} diff={diff} />
    )
  return (
    <div className="lh-code" style={style}>
      {chunks.map(({ from, to, note, index, covered: n }, ci) => {
        const span = visible.slice(from, to)
        const covered = span.slice(0, n)
        const rest = span.slice(n)
        const lighted = index !== null && lit === index
        return (
          <Fragment key={from}>
            <div className="lh-chunk-code" data-last={ci === chunks.length - 1 ? '' : undefined}>
              {covered.length > 0 ? (
                <div className="lh-covered" data-lit={lighted ? '' : undefined}>
                  {covered.map((d, j) => line(d, from + j))}
                </div>
              ) : null}
              {rest.map((d, j) => line(d, from + covered.length + j))}
              <div className="lh-fill" aria-hidden="true" />
            </div>
            <div className="lh-chunk-note">
              {note === null ? null : (
                <div
                  className="lh-note"
                  data-kind={note.kind}
                  data-lit={lighted ? '' : undefined}
                  onPointerEnter={() => setLit(index)}
                  onPointerLeave={() => setLit(null)}
                >
                  <Md md={note.md} />
                </div>
              )}
            </div>
          </Fragment>
        )
      })}
    </div>
  )
}
