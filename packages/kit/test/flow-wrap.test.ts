import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { flowGraph, type GraphInput } from '../src/flow/graph.ts'
import { layoutWrap, wrapRows, type WrapDrawn, type WrapSizes } from '../src/flow/wrap.ts'

/** The sizes stillroom's flow-wrap round settled, in a width whose rows are easy to count. */
const sizes = (width: number): WrapSizes => ({
  width,
  pad: 14,
  min: 160,
  max: 280,
  gap: { bare: 36, label: 130 },
  rowGap: 44,
  stack: 12,
})

const drawn: WrapDrawn = { h: () => 40, label: () => ({ w: 100, h: 28 }) }

const inputOf = (flow: GraphInput) => {
  const graph = flowGraph(flow)
  return {
    steps: graph.order.map((id) => ({ id, rank: graph.rank.get(id) ?? 0 })),
    hops: graph.hops,
  }
}

/** Eight steps joined in order. */
const straight = inputOf({ steps: ['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8'] })

/** Eight steps with one fork that rejoins, its labelled hops as the round's fixture has them. */
const forked = inputOf({
  steps: ['extract', 'parse', 'check', 'sure', 'judge', 'shortlist', 'review', 'move'],
  hops: [
    { from: 'extract', to: 'parse' },
    { from: 'parse', to: 'check' },
    { from: 'check', to: 'sure', label: 'same name' },
    { from: 'check', to: 'judge', label: 'flagged' },
    { from: 'sure', to: 'shortlist' },
    { from: 'judge', to: 'shortlist', label: 'keeps' },
    { from: 'shortlist', to: 'review' },
    { from: 'review', to: 'move', label: 'approved' },
  ],
})

const placed = (map: ReturnType<typeof layoutWrap>) => {
  const at = new Map(map.stations.map((s) => [s.id, s]))
  return (id: string) => {
    const s = at.get(id)
    assert.ok(s !== undefined, id)
    return s
  }
}

describe('a flow in rows', () => {
  it('fills each row while every station stays at least the narrowest width', () => {
    // 1160px inside the pads: six stations and five bare gaps take 1140, a seventh 1336.
    const { rows, w } = wrapRows(straight, sizes(1188))
    assert.deepEqual(rows, [
      [0, 1, 2, 3, 4, 5],
      [6, 7],
    ])
    assert.equal(w, Math.floor((1160 - 5 * 36) / 6))
  })

  it('stretches stations to the widest width and no further when every rank fits', () => {
    const { rows, w } = wrapRows(straight, sizes(4000))
    assert.equal(rows.length, 1)
    assert.equal(w, 280)
  })

  it('starts each row again at the left, below the one before', () => {
    const map = layoutWrap(straight, sizes(1188), drawn)
    const at = placed(map)
    assert.equal(at('s1').x, 14)
    assert.equal(at('s7').x, 14)
    assert.equal(at('s7').row, 1)
    assert.equal(at('s7').y, 40 + 44)
    assert.equal(map.h, 40 + 44 + 40)
    assert.equal(map.w, 1188)
  })

  it('joins neighbouring steps of a row side to side at their middles', () => {
    const map = layoutWrap(straight, sizes(1188), drawn)
    const at = placed(map)
    const wire = map.wires.find((x) => x.from === 's1')
    assert.equal(
      wire?.d,
      `M${14 + at('s1').w},20 C${(14 + at('s1').w + at('s2').x - 1) / 2},20 ${(14 + at('s1').w + at('s2').x - 1) / 2},20 ${at('s2').x - 1},20`,
    )
  })

  it('draws a return wire from the end of a row, back through the gap, into the next', () => {
    const map = layoutWrap(straight, sizes(1188), drawn)
    const at = placed(map)
    const wire = map.wires.find((x) => x.from === 's6')
    assert.ok(wire !== undefined)
    assert.equal(wire.end, `${at('s7').x - 1},${at('s7').y + 20}`)
    // It leaves the station's side, drops to the middle of the gap, and runs back left.
    assert.match(wire.d, new RegExp(`^M${at('s6').x + at('s6').w},20 `))
    assert.match(wire.d, / Q\d+(\.\d+)?,62 /)
    assert.match(wire.d, / Q6,62 /)
  })
})

describe('a forked flow in rows', () => {
  it('keeps a fork and its rejoin on one row when the row can hold them', () => {
    assert.deepEqual(wrapRows(forked, sizes(1188)).rows, [
      [0, 1, 2, 3, 4],
      [5, 6],
    ])
  })

  it('ends a row before a fork rather than inside it', () => {
    // 1000px inside: extract to the fork's branches fit, the rejoin does not, so the row
    // ends before check and the fork starts the next.
    assert.deepEqual(wrapRows(forked, sizes(1028)).rows, [[0, 1], [2, 3, 4, 5], [6]])
  })

  it('breaks a fork wider than a row where the row is full, its branches crossing the break', () => {
    const { rows } = wrapRows(forked, sizes(476))
    assert.deepEqual(rows, [[0, 1], [2], [3], [4, 5], [6]])
    const map = layoutWrap(forked, sizes(476), drawn)
    const out = map.wires.filter((x) => x.from === 'check')
    const lanes = out.map((x) => x.ly)
    assert.equal(lanes.length, 2)
    assert.equal(Math.abs((lanes[0] ?? 0) - (lanes[1] ?? 0)), 7)
  })

  it('leaves no row short for a fork with uneven branches that no row can hold', () => {
    // check forks into m1 → m2 → m3 and drop, which rejoin at join: ranks 1 to 5, 944px wide.
    const uneven = inputOf({
      steps: ['a', 'check', 'm1', 'drop', 'm2', 'm3', 'join', 'c', 'd', 'e'],
      hops: [
        { from: 'a', to: 'check' },
        { from: 'check', to: 'm1' },
        { from: 'm1', to: 'm2' },
        { from: 'm2', to: 'm3' },
        { from: 'm3', to: 'join' },
        { from: 'check', to: 'drop' },
        { from: 'drop', to: 'join' },
        { from: 'join', to: 'c' },
        { from: 'c', to: 'd' },
        { from: 'd', to: 'e' },
      ],
    })
    assert.deepEqual(wrapRows(uneven, sizes(900)).rows, [[0, 1, 2, 3], [4, 5, 6, 7], [8]])
    assert.deepEqual(wrapRows(uneven, sizes(476)).rows, [[0, 1], [2, 3], [4, 5], [6, 7], [8]])
    // Where the whole fork fits a row, it is carried there whole.
    assert.deepEqual(wrapRows(uneven, sizes(972)).rows, [[0], [1, 2, 3, 4, 5], [6, 7, 8]])
  })

  it('stacks a fork’s branches down their column, centred on the row', () => {
    const map = layoutWrap(forked, sizes(1188), drawn)
    const at = placed(map)
    assert.equal(at('sure').x, at('judge').x)
    assert.equal(at('judge').y - at('sure').y, 40 + 12)
    // The column of two is 92px tall, so a single station sits 26px down it.
    assert.equal(at('extract').y, 26)
  })

  it('opens a gap a labelled hop crosses to the wider width', () => {
    const map = layoutWrap(forked, sizes(1188), drawn)
    const at = placed(map)
    const w = at('extract').w
    assert.equal(at('parse').x - at('extract').x - w, 36)
    assert.equal(at('sure').x - at('check').x - w, 130)
  })

  it('draws one arrowhead where two hops join', () => {
    const map = layoutWrap(forked, sizes(1188), drawn)
    const into = map.wires.filter((x) => x.to === 'shortlist')
    assert.equal(into.length, 2)
    assert.equal(into[0]?.end, into[1]?.end)
    assert.deepEqual(
      into.map((x) => x.head),
      [true, false],
    )
  })

  it('makes a gap between rows tall enough for a label on its return wire', () => {
    const tall: WrapDrawn = { h: () => 40, label: () => ({ w: 100, h: 60 }) }
    const map = layoutWrap(forked, sizes(476), tall)
    const at = placed(map)
    // check sits alone on its row; its two labelled hops run in the gap under it.
    const gap = at('sure').y - (at('check').y + 40)
    assert.equal(gap, 7 + 60 + 8)
  })
})
