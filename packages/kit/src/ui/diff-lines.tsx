import type { ReactNode } from 'react'
import { Fragment } from 'react'

/*
 * Lines of a diff, one row each: a line number, a sign, and the text, with the added and
 * removed lines on their tints. They never wrap: the lines scroll across in their own box,
 * set as wide as the longest line so every line's tint runs the whole scroll. Moved here
 * from walkdown's code block and guide file, which drew the same rows twice, so a second
 * tool's diff draws them alike.
 *
 * `pinned` holds the number and sign still while only the text scrolls, and holds whatever
 * a row carries `under` it at the box's left, as the PR review study needed for a comment
 * under a line (`.atelier/2026-10/pr-review-page/2026-10-22-final/shared.tsx`). Without it
 * the whole row scrolls, as walkdown's do.
 *
 * Each line carries `data-line` with its place and a gap `data-gap`, so the annotated
 * overlay (`annotated.tsx`) can draw beside them. Sizes are custom properties with the code
 * block's value as the default, for a tool to set where it puts the lines:
 * `--tf-diff-size` the type, `--tf-diff-num-pad` what the number column adds to its digits,
 * `--tf-diff-sign` and `--tf-diff-sign-align` the sign column, `--tf-diff-pad` the room
 * after the text, `--tf-diff-ink` the text's colour, `--tf-diff-ground` the pinned gutter's
 * ground under its tint. Styled by `controls.css`.
 */

/** What a diff did to a line. */
export type DiffKind = 'context' | 'added' | 'removed'

export interface DiffLine {
  readonly kind: DiffKind
  /** Unique among the rows: the row's key. */
  readonly key: string | number
  /** Its place, which the overlay measures it by; drawn as `data-line`. */
  readonly at?: number | undefined
  /** The number in the gutter: a side's line number, or nothing. */
  readonly num: number | null
  /** Whether the line is on its kind's tint; a context line has none. */
  readonly tint: boolean
  /** Whether its sign, `+` or `−`, is drawn. */
  readonly sign: boolean
  /** The text, already in its syntax colour. */
  readonly text: ReactNode
  /** Set off on the raised ground, as a pointed note lights its lines. */
  readonly lit?: boolean | undefined
  /** How far it fades, where other lines are lit. */
  readonly faded?: number | undefined
  /** Blank height opened above it, so a note beside it sits level. */
  readonly gap?: number | undefined
  /** Drawn under the line, across the box: a comment, a draft. */
  readonly under?: ReactNode
}

/** Where lines are left out: a mark in the number column, and the tool's words for how many. */
export interface DiffElided {
  readonly kind: 'elided'
  readonly key: string | number
  readonly mark?: ReactNode
  readonly label: ReactNode
  /** Set off between rules on the ground, where the lines either side are a file's parts. */
  readonly ruled?: boolean | undefined
}

export type DiffRow = DiffLine | DiffElided

const SIGN: Readonly<Record<DiffKind, string>> = { context: '', added: '+', removed: '−' }

/**
 * The rows, in a box that scrolls across. `digits` sizes the number column, the widest
 * number's length, so it does not jump between blocks of one file.
 */
export function DiffLines({
  rows,
  digits,
  pinned = false,
}: {
  rows: readonly DiffRow[]
  digits: number
  pinned?: boolean
}) {
  const num = { width: `calc(${digits}ch + var(--tf-diff-num-pad, 0.75rem))` }
  return (
    <div className="tf-diff" data-pinned={pinned ? '' : undefined}>
      <div className="tf-diff-wide">
        {rows.map((r) =>
          r.kind === 'elided' ? (
            <div
              key={r.key}
              data-elided
              data-ruled={r.ruled === true ? '' : undefined}
              className="tf-diff-elided"
            >
              <span className="tf-diff-gutter">
                <span className="tf-diff-num" style={num}>
                  {r.mark}
                </span>
                <span className="tf-diff-sign" />
              </span>
              {r.label}
            </div>
          ) : (
            <Fragment key={r.key}>
              {(r.gap ?? 0) > 0 && <div data-gap style={{ height: r.gap }} />}
              <div
                data-line={r.at}
                data-kind={r.kind}
                data-tint={r.tint && r.kind !== 'context' ? r.kind : undefined}
                data-lit={r.lit === true ? '' : undefined}
                className="tf-diff-row"
                style={r.faded === undefined ? undefined : { opacity: r.faded }}
              >
                <span className="tf-diff-gutter">
                  <span className="tf-diff-num" style={num}>
                    {r.num}
                  </span>
                  <span className="tf-diff-sign" data-kind={r.kind}>
                    {r.sign ? SIGN[r.kind] : ''}
                  </span>
                </span>
                <span className="tf-diff-text">{r.text}</span>
              </div>
              {r.under !== undefined && <div className="tf-diff-under">{r.under}</div>}
            </Fragment>
          ),
        )}
      </div>
    </div>
  )
}
