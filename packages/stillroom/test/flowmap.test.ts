import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { hopKey } from '@tiniestfox/kit/flow/graph'
import type { FlowHop, FlowStep } from '../src/experiment/model.ts'
import { endsOf, graphOf, layoutRows, lightPath, MAP, stationWidth } from '../src/page/flowmap.ts'

const step = (name: string): FlowStep => ({
  name,
  title: name,
  line: null,
  count: null,
  facts: [],
  example: null,
  error: null,
})

const hop = (from: string, to: string, label: string | null = null): FlowHop => ({
  from,
  to,
  label,
  count: null,
  facts: [],
  error: null,
})

/** A check, a fork on its outcome, both sides rejoining at a shortlist, and a drop. */
const steps = ['extract', 'check', 'sure', 'judge', 'shortlist', 'drop'].map(step)
const hops = [
  hop('extract', 'check'),
  hop('check', 'sure', 'same name'),
  hop('check', 'judge', 'flagged'),
  hop('check', 'drop', 'no signal'),
  hop('judge', 'shortlist', 'keeps'),
  hop('judge', 'drop', 'below the cut'),
  hop('sure', 'shortlist'),
]
const graph = graphOf(steps, hops)

describe('a lit path', () => {
  it('lights only the hops it took, not the other side of a fork that rejoins', () => {
    const lit = lightPath(graph, {
      name: 'model route',
      steps: ['extract', 'check', 'judge', 'shortlist'],
    })
    assert.ok(lit !== null)
    assert.deepEqual([...lit.steps], ['extract', 'check', 'judge', 'shortlist'])
    assert.deepEqual(
      [...lit.hops].toSorted(),
      [
        hopKey('check', 'judge'),
        hopKey('extract', 'check'),
        hopKey('judge', 'shortlist'),
      ].toSorted(),
    )
    // `sure` is off the path, so neither of its hops is lit.
    assert.ok(!lit.hops.has(hopKey('check', 'sure')))
    assert.ok(!lit.hops.has(hopKey('sure', 'shortlist')))
  })

  it('lights a path through the other side with its own hops', () => {
    const lit = lightPath(graph, {
      name: 'cheap route',
      steps: ['extract', 'check', 'sure', 'shortlist'],
    })
    assert.deepEqual(
      [...(lit?.hops ?? [])].toSorted(),
      [hopKey('extract', 'check'), hopKey('check', 'sure'), hopKey('sure', 'shortlist')].toSorted(),
    )
    assert.equal(lit?.steps.has('judge'), false)
  })

  it('lights nothing when no path is chosen, so every step and hop is drawn plain', () => {
    assert.equal(lightPath(graph, null), null)
  })

  it('fills the number of each step no hop leaves', () => {
    assert.deepEqual([...endsOf(graph)].toSorted(), ['drop', 'shortlist'])
  })
})

describe('a map in rows', () => {
  const heights = new Map([['judge', 140]])
  const mapAt = (width: number) =>
    layoutRows(
      graph,
      width,
      (id) => heights.get(id) ?? 100,
      () => ({ w: 80, h: 28 }),
    )
  const placed = (width: number) => {
    const at = new Map(mapAt(width).stations.map((s) => [s.id, s]))
    return (id: string) => {
      const s = at.get(id)
      assert.ok(s !== undefined, id)
      return s
    }
  }

  it('runs its steps left to right and stacks a fork’s branches down', () => {
    const at = placed(1600)
    assert.ok(at('extract').x < at('check').x && at('check').x < at('judge').x)
    assert.equal(at('sure').x, at('judge').x)
    assert.equal(at('judge').y - at('sure').y, 100 + MAP.lanes)
    assert.equal(at('drop').row, 0)
  })

  it('stretches every station to fill the row, up to the widest', () => {
    for (const s of mapAt(1600).stations) assert.equal(s.w, MAP.widest)
    assert.equal(stationWidth(graph, 1600), MAP.widest)
  })

  it('makes a gap no labelled hop crosses short, and one a labelled hop crosses wide', () => {
    const at = placed(1600)
    assert.equal(at('check').x - at('extract').x - MAP.widest, MAP.bare)
    assert.equal(at('sure').x - at('check').x - MAP.widest, MAP.labelled)
  })

  it('goes on in the next row on a narrow card, and grows to hold it', () => {
    const at = placed(476)
    assert.equal(at('extract').row, 0)
    assert.ok(at('drop').row > 0)
    assert.equal(at('drop').x, MAP.pad)
    assert.ok(mapAt(476).h > mapAt(1600).h)
    assert.ok(stationWidth(graph, 476) >= MAP.narrowest)
  })
})

describe('a flow with no hops', () => {
  it('joins its steps in the order written, so it draws as a map like any other', () => {
    const straight = graphOf(steps, [])
    const map = layoutRows(
      straight,
      476,
      () => 100,
      () => ({ w: 0, h: 0 }),
    )
    assert.deepEqual(
      map.wires.map((w) => `${w.from}>${w.to}`),
      ['extract>check', 'check>sure', 'sure>judge', 'judge>shortlist', 'shortlist>drop'],
    )
    assert.ok(map.stations.some((s) => s.row > 0))
  })
})
