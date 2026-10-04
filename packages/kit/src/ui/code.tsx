import { useState, type CSSProperties, type ReactNode } from 'react'
import { Icon } from './icons.tsx'
import { bracketFolds, foldedAway, segmentsOf, type CodeRange } from './code-rows.ts'
import { spansOf, synClass, type Runs } from './syntax.ts'

/*
 * A file of code, numbered and coloured, as the Method round drew it
 * (`.atelier/2026-10/stillroom-how/2026-10-02-final/`): a gutter on the raised ground, the
 * author's ranges tinted with an accent rule, the rest folded behind `⋯ N lines` rows that
 * open in place, and a margin beside each range for what it says. Without ranges it draws
 * the whole file, and blocks may fold.
 *
 * The colour comes in as runs (`syntax.ts`) the server worked out; the view never
 * highlights. Styled by `controls.css`; the gutter and margin widths are the tool's to set.
 */

/** A range with what the author says about it, drawn in the margin under its line numbers. */
export interface CodeNote extends CodeRange {
  readonly says?: ReactNode
}

/** `6` or `6–23`. */
export const lineSpan = (r: CodeRange): string =>
  r.from === r.to ? `${r.from}` : `${r.from}–${r.to}`

export interface CodeLineProps {
  /** The number in the gutter; null leaves it blank. */
  readonly n: number | null
  /** A second gutter, for a diff: the old side's number, with `n` the new side's. */
  readonly was?: number | null
  /** A diff line's sign column. */
  readonly sign?: 'add' | 'del' | 'same'
  readonly text: string
  readonly runs?: Runs | undefined
  /** `range` is tinted and ruled, `dim` faded, `add` and `del` a diff line's grounds. */
  readonly tone?: 'range' | 'dim' | 'add' | 'del' | undefined
  /** Characters dropped off the front, for a block drawn without its common indent. */
  readonly cut?: number
  /** Drawn at the start of the text cell: a fold toggle, a mark. */
  readonly lead?: ReactNode
  /** Drawn after the text: a folded block's count and closing line. */
  readonly trail?: ReactNode
}

/** A line's text in its runs. */
export function Coloured({
  text,
  runs,
  cut = 0,
}: {
  text: string
  runs?: Runs | undefined
  cut?: number
}) {
  return (
    <>
      {spansOf(text, runs, cut).map((s, i) =>
        s.hue === null ? (
          s.text
        ) : (
          <span key={i} className={synClass(s.hue)}>
            {s.text}
          </span>
        ),
      )}
    </>
  )
}

const SIGN = { add: '+', del: '−', same: '' } as const

/**
 * One numbered line. The code view is built of these, and a tool draws a diff with them, one
 * line per entry with both numbers and a sign: the view does not know a diff's shape, which
 * is the tool's.
 */
export function CodeLine({ n, was, sign, text, runs, tone, cut = 0, lead, trail }: CodeLineProps) {
  const diff = was !== undefined || sign !== undefined
  return (
    <div className="tf-code-line" data-tone={tone} data-diff={diff ? '' : undefined}>
      {diff ? <span className="tf-code-num">{was ?? ''}</span> : null}
      <span className="tf-code-num">{n ?? ''}</span>
      {diff ? (
        <span className="tf-code-sign" data-sign={sign}>
          {SIGN[sign ?? 'same']}
        </span>
      ) : null}
      <span className="tf-code-text">
        {lead}
        {/* An empty line keeps its height in a wrapping cell. */}
        {text.length - cut <= 0 ? ' ' : <Coloured text={text} runs={runs} cut={cut} />}
        {trail}
      </span>
    </div>
  )
}

/** A closed run of lines, as one row that opens it. */
export function GapRow({
  hidden,
  onOpen,
  label,
}: {
  hidden: number
  onOpen: () => void
  label?: string
}) {
  return (
    <button type="button" className="tf-code-gap" onClick={onOpen}>
      ⋯ {label ?? `${hidden} ${hidden === 1 ? 'line' : 'lines'}`}
    </button>
  )
}

export interface CodeViewProps {
  /** The whole file, a line each, without their `\n`. */
  readonly lines: readonly string[]
  /** Each line's runs, in order. Missing or null draws the file in ink. */
  readonly syntax?: readonly Runs[] | null
  /** The author's ranges. Given any, only they show and the rest folds into gaps. */
  readonly ranges?: readonly CodeNote[]
  /** Faded lines kept either side of a range next to a closed gap. */
  readonly context?: number
  /** A margin column this many pixels wide holds each range's numbers and `says`. */
  readonly margin?: number
  /**
   * Whole-file blocks that may fold, from their first line to their last. `true` finds them
   * by brackets (`bracketFolds`), which suits pretty-printed JSON.
   */
  readonly folds?: ReadonlyMap<number, number> | true
  /** Soft-wrap long lines under their number. */
  readonly wrap?: boolean
  /** The gutter's width in pixels; by default as wide as the last number needs. */
  readonly gutter?: number
  /** Drawn after a line of a whole file: a mark the tool puts on that line, or nothing. */
  readonly after?: (n: number) => ReactNode
}

function gutterFor(total: number): number {
  return Math.max(44, String(total).length * 8 + 20)
}

/** How many characters of whitespace a line opens with. */
const indentOf = (line: string): number => line.length - line.trimStart().length

type Style = CSSProperties & Record<`--${string}`, string>

/** A file, whole or by its ranges. Which gaps are open and which blocks folded is its own. */
export function CodeView(props: CodeViewProps) {
  const { lines, ranges = [], margin, gutter } = props
  // Custom properties, which React's CSSProperties has no keys for; widened, not cast.
  const style: Style = {
    '--tf-code-gutter': `${gutter ?? gutterFor(lines.length)}px`,
    ...(margin === undefined ? {} : { '--tf-code-margin': `${margin}px` }),
  }
  return ranges.length === 0 ? (
    <WholeCode {...props} style={style} />
  ) : (
    <RangedCode {...props} ranges={ranges} style={style} />
  )
}

/** Every line, with a toggle on each block that folds. */
function WholeCode({
  lines,
  syntax,
  folds,
  wrap = true,
  after,
  style,
}: CodeViewProps & { style: Style }) {
  const [folded, setFolded] = useState<ReadonlySet<number>>(new Set())
  const blocks = folds === true ? bracketFolds(lines) : (folds ?? new Map<number, number>())
  const hidden = foldedAway(blocks, folded)
  const toggle = (n: number) => {
    const next = new Set(folded)
    if (!next.delete(n)) next.add(n)
    setFolded(next)
  }
  return (
    <div
      className="tf-code"
      data-wrap={wrap}
      data-folds={blocks.size > 0 ? '' : undefined}
      style={style}
    >
      {lines.map((text, i) => {
        const n = i + 1
        if (hidden.has(n)) return null
        const end = blocks.get(n)
        const shut = end !== undefined && folded.has(n)
        return (
          <CodeLine
            key={n}
            n={n}
            text={text}
            runs={syntax?.[i]}
            lead={
              end === undefined ? null : (
                <button
                  type="button"
                  className="tf-code-fold"
                  aria-expanded={!shut}
                  aria-label={shut ? `Unfold lines ${n}–${end}` : `Fold lines ${n}–${end}`}
                  onClick={() => toggle(n)}
                >
                  {/* An icon, not ▸ ▾: the mono face has no such glyph and the fallback draws a dot. */}
                  <Icon name={shut ? 'chevron' : 'dropdown'} size={11} />
                </button>
              )
            }
            trail={
              <>
                {shut ? (
                  <>
                    <span className="tf-code-folded">{end - n - 1} lines</span>
                    {/* The indent is cut rather than trimmed: the runs are over the line as written. */}
                    <Coloured
                      text={lines[end - 1] ?? ''}
                      runs={syntax?.[end - 1]}
                      cut={indentOf(lines[end - 1] ?? '')}
                    />
                  </>
                ) : null}
                {after?.(n)}
              </>
            }
          />
        )
      })}
    </div>
  )
}

/** Only the ranges, with what they say in the margin, and the rest in gaps that open. */
function RangedCode({
  lines,
  syntax,
  ranges,
  context = 2,
  margin,
  wrap = true,
  style,
}: CodeViewProps & { ranges: readonly CodeNote[]; style: Style }) {
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set())
  const span = (from: number, to: number, tone?: 'range' | 'dim') =>
    Array.from({ length: to - from + 1 }, (_, i) => (
      <CodeLine
        key={from + i}
        n={from + i}
        text={lines[from + i - 1] ?? ''}
        runs={syntax?.[from + i - 1]}
        tone={tone}
      />
    ))
  const blank = margin === undefined ? null : <span className="tf-code-note" />
  return (
    <div
      className="tf-code"
      data-wrap={wrap}
      data-margin={margin === undefined ? undefined : ''}
      style={style}
    >
      {segmentsOf(lines.length, ranges, context, open).map((s) => {
        if (s.kind === 'gap') {
          return (
            <div key={`gap-${s.from}`} className="tf-code-seg">
              {blank}
              <GapRow
                hidden={s.to - s.from + 1}
                onOpen={() => setOpen(new Set([...open, s.key]))}
              />
            </div>
          )
        }
        if (s.kind === 'lines') {
          return (
            <div key={`lines-${s.from}`} className="tf-code-seg">
              {blank}
              <div>{span(s.from, s.to, s.dim ? 'dim' : undefined)}</div>
            </div>
          )
        }
        const says = ranges[s.index]?.says
        return (
          <div key={`range-${s.from}`} className="tf-code-seg" data-range="">
            {margin === undefined ? null : (
              <span className="tf-code-note">
                <span className="tf-code-span">{lineSpan(s)}</span>
                {says === undefined || says === null ? null : <span>{says}</span>}
              </span>
            )}
            <div>{span(s.from, s.to, 'range')}</div>
          </div>
        )
      })}
    </div>
  )
}
