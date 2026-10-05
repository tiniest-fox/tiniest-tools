import { Annotated, type DrawLines, type Note } from '@tiniestfox/kit/ui/annotated'
import { CodeLine, Coloured } from '@tiniestfox/kit/ui/code'
import { PseudoMark } from '@tiniestfox/kit/ui/marks'
import { pseudoRuns } from '@tiniestfox/kit/ui/pseudo'
import type { Runs } from '@tiniestfox/kit/ui/syntax'
import { Fragment } from 'react'
import type { Range, TakeFile } from '../experiment/model.ts'

/*
 * A file read by its pseudo: the pseudo of each of its ranges, in file order, one group per
 * range, with the real lines each group stands for beside it, drawn by the kit's annotated
 * overlay as walkdown draws a sketch beside its claims. Pointing at a range lights its group.
 *
 * A group's lines are numbered through the whole block, because the overlay places a row by
 * the lines it names; the numbers are never shown. A range without pseudo has no group and no
 * row here: the source view still draws it.
 */

interface Group {
  readonly range: Range
  readonly pseudo: readonly string[]
  readonly runs: readonly Runs[]
  /** Its first line's place in the block, from 1. */
  readonly start: number
}

interface RangeNote extends Note {
  readonly group: Group
}

/** Whether Method can draw a file by its pseudo: any range of it carries some. */
export const hasPseudo = (file: TakeFile): boolean => file.ranges.some((r) => r.pseudo !== null)

function groupsOf(file: TakeFile): Group[] {
  let start = 1
  return file.ranges.flatMap((range) => {
    if (range.pseudo === null) return []
    const text = range.pseudo.replace(/\n+$/, '')
    const group = { range, pseudo: text.split('\n'), runs: pseudoRuns(text), start }
    start += group.pseudo.length
    return [group]
  })
}

const spanOf = (r: Range): string =>
  r.from === r.to ? `line ${r.from}` : `lines ${r.from}–${r.to}`

export function PseudoView({
  file,
  syntax,
}: {
  file: TakeFile
  /** The file's runs, a line each, for the real lines beside each group. */
  syntax: readonly Runs[]
}) {
  const groups = groupsOf(file)
  const notes: RangeNote[] = groups.map((g) => ({
    id: String(g.range.from),
    from: g.start,
    to: g.start + g.pseudo.length - 1,
    tag: spanOf(g.range),
    group: g,
  }))
  const draw: DrawLines = ({ lit, dim, gaps }) => (
    <PseudoMark>
      <div className="tf-code sr-pseudo" data-wrap="true">
        {groups.map((g) => (
          <div key={g.start} className="sr-pseudogroup">
            {g.pseudo.map((line, k) => {
              const n = g.start + k
              const gap = gaps?.get(n) ?? 0
              const on = lit !== null && n >= lit.from && n <= lit.to
              return (
                <Fragment key={n}>
                  {gap > 0 ? <div data-gap="" style={{ height: gap }} /> : null}
                  <div
                    data-line={n}
                    className="sr-pseudoline"
                    style={lit !== null && !on ? { opacity: dim } : undefined}
                  >
                    {line === '' ? ' ' : <Coloured text={line} runs={g.runs[k]} />}
                  </div>
                </Fragment>
              )
            })}
          </div>
        ))}
      </div>
    </PseudoMark>
  )
  return (
    <div className="sr-pseudoview">
      <Annotated
        draw={draw}
        notes={notes}
        row={(n) => (
          <div className="sr-pseudorow">
            {n.group.range.says === null ? null : (
              <div data-title="" className="sr-pseudosays">
                {n.group.range.says}
              </div>
            )}
            <div className="tf-code" data-wrap="true">
              {n.group.range.lines.map((text, k) => {
                const at = n.group.range.from + k
                const line = <CodeLine n={at} text={text} runs={syntax[at - 1]} tone="range" />
                // Without a sentence, the first real line is what is held level with the group.
                return k === 0 && n.group.range.says === null ? (
                  <div key={at} data-title="">
                    {line}
                  </div>
                ) : (
                  <Fragment key={at}>{line}</Fragment>
                )
              })}
            </div>
          </div>
        )}
      />
    </div>
  )
}
