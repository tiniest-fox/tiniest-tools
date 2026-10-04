import type { Score } from '../experiment/model.ts'
import { textOf, type Label } from './gold.ts'
import type { Table } from './table.ts'

/*
 * Precision, recall and F1 of a table's answer against a gold set, one split at a time, over
 * the rows a lens lets through. Worked out here, from the labels and every row, so a number on
 * a card is never one the agent typed.
 *
 * An answer is positive when it is one of the gold set's `positive` labels, or `true`, and a
 * label the same; one definition per gold set, so two cards cannot score it two ways. A
 * labelled key with no row is a negative prediction, counted and shown: leaving it out would
 * overstate recall whenever a filter upstream drops a positive. A key with two rows is refused
 * rather than counted twice or picked between, because which row is the answer is the
 * agent's to say, with a lens.
 */

/** The labels and key a table is scored against, and the column holding its answer. */
export interface Against {
  readonly labels: ReadonlyMap<string, Label>
  readonly key: string
  readonly answer: string
  readonly positive: readonly string[]
}

/** Splits in the order a card draws them: tuning, then hold-out, then any other. */
const SPLITS = ['tune', 'holdout']

const ratio = (a: number, b: number): number | null => (b === 0 ? null : a / b)

/** Every split's score; or the first key two of the rows share, which is not scored. */
export function scoresOf(
  table: Table,
  picked: readonly number[],
  against: Against,
): { scores: Score[] } | { twice: string } {
  const k = table.columns.indexOf(against.key)
  const a = table.columns.indexOf(against.answer)
  const yes = (v: string): boolean => v === 'true' || against.positive.includes(v)
  const answers = new Map<string, string>()
  for (const n of picked) {
    const row = table.rows[n] ?? []
    const id = textOf(row[k])
    if (!against.labels.has(id)) continue
    if (answers.has(id)) return { twice: id }
    answers.set(id, a === -1 ? '' : textOf(row[a]))
  }
  const splits = [...new Set([...against.labels.values()].map((l) => l.split))].toSorted(
    (x, y) =>
      (SPLITS.includes(x) ? SPLITS.indexOf(x) : SPLITS.length) -
        (SPLITS.includes(y) ? SPLITS.indexOf(y) : SPLITS.length) || x.localeCompare(y),
  )
  const scores = splits.map((split): Score => {
    let tp = 0
    let fp = 0
    let fn = 0
    let keys = 0
    let missing = 0
    for (const [id, label] of against.labels) {
      if (label.split !== split) continue
      keys++
      const answer = answers.get(id)
      if (answer === undefined) missing++
      const said = answer !== undefined && yes(answer)
      const truth = yes(label.label)
      if (said && truth) tp++
      else if (said) fp++
      else if (truth) fn++
    }
    const precision = ratio(tp, tp + fp)
    const recall = ratio(tp, tp + fn)
    // The harmonic mean of the two, written so it has a value whenever either does.
    const f1 = ratio(2 * tp, 2 * tp + fp + fn)
    return { split, tp, fp, fn, precision, recall, f1, keys, missing }
  })
  return { scores }
}
