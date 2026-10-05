import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { hopKey } from '@tiniestfox/kit/flow/graph'
import type { FlowHop, FlowStep } from '../src/experiment/model.ts'
import { endsOf, graphOf, layoutAcross, lightPath, MAP, zoomOf } from '../src/page/flowmap.ts'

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

describe('a map across', () => {
  const heights = new Map([['judge', 140]])
  const map = layoutAcross(
    graph,
    (id) => heights.get(id) ?? 100,
    () => ({ w: 80, h: 28 }),
  )
  const at = new Map(map.stations.map((s) => [s.id, s]))
  const x = (id: string) => at.get(id)?.x ?? Number.NaN
  const y = (id: string) => at.get(id)?.y ?? Number.NaN

  it('runs its steps left to right and stacks a fork’s branches down', () => {
    assert.ok(x('extract') < x('check') && x('check') < x('judge'))
    assert.equal(x('sure'), x('judge'))
    assert.notEqual(y('sure'), y('judge'))
    for (const s of map.stations) assert.equal(s.w, MAP.station)
  })

  it('gives every station the tallest one’s room across the lanes', () => {
    for (const s of map.stations) assert.equal(s.h, 140)
    assert.equal(Math.abs(y('sure') - y('judge')), 140 + MAP.lanes)
  })

  it('makes a gap no labelled hop crosses short, and one that is as wide as its labels', () => {
    assert.equal(x('check') - x('extract') - MAP.station, MAP.bare)
    assert.equal(x('judge') - x('check') - MAP.station, 80 + 2 * MAP.labelRoom)
  })
})

describe('the zoom', () => {
  it('draws whole when the map fits, shrinks to fit, and stops at the floor', () => {
    assert.equal(zoomOf(400, 800), 1)
    assert.equal(zoomOf(1000, 900), 0.9)
    assert.equal(zoomOf(2000, 500), MAP.floor)
  })
})
