import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Note, Row } from '../src/read/model.ts'
import { chunksOf, fold, opened, unfolded } from '../src/view/layout.ts'

const row = (n: number, tone: Row['tone'] = null): Row => ({
  n,
  was: n,
  tone,
  text: `line ${n}`,
  runs: null,
})
const note = (from: number, to: number): Note => ({ from, to, md: `on ${from}`, kind: 'block' })

describe('folding a change', () => {
  const rows = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => row(n, n === 5 ? 'add' : null))

  it('keeps two lines either side of a change and folds the rest', () => {
    const drawn = fold(rows, 2)
    assert.deepEqual(
      drawn.map((d) => ('gap' in d ? `gap ${d.gap.length}` : d.row.n)),
      ['gap 2', 3, 4, 5, 6, 7, 'gap 3'],
    )
  })

  it('opens a fold in place by its key', () => {
    const drawn = fold(rows, 2)
    const first = drawn[0]
    assert.ok(first !== undefined && 'gap' in first)
    assert.equal(opened(drawn, new Set([first.key])).length, drawn.length + 1)
  })

  it('leaves a single unchanged line drawn rather than folding it', () => {
    const drawn = fold([row(1), row(2, 'del'), row(3), row(4), row(5)], 2)
    assert.ok(drawn.every((d) => 'row' in d))
  })
})

describe('cutting a block at its notes', () => {
  it('starts a chunk at each note’s first line, which covers its lines', () => {
    const chunks = chunksOf(unfolded([1, 2, 3, 4, 5, 6].map((n) => row(n))), [
      note(3, 4),
      note(6, 6),
    ])
    assert.deepEqual(
      chunks.map((c) => [c.from, c.to, c.note?.from ?? null, c.covered]),
      [
        [0, 2, null, 0],
        [2, 5, 3, 2],
        [5, 6, 6, 1],
      ],
    )
  })

  it('keeps one note per first line', () => {
    const chunks = chunksOf(unfolded([row(1), row(2)]), [note(1, 1), note(1, 2)])
    assert.equal(chunks.length, 1)
    assert.equal(chunks[0]?.note?.to, 1)
  })
})
