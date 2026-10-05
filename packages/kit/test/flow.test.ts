import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { flowGraph, hopKey, lightRoute } from '../src/flow/graph.ts'
import type { MapSizes } from '../src/flow/layout.ts'
import { layoutMap, MAP_GAP, turnMap } from '../src/flow/layout.ts'

/** A check, a fork on its outcome, and a join where the two sides meet again. */
const forked = {
  steps: ['check', 'cheap', 'model', 'merge'],
  hops: [
    { from: 'check', to: 'cheap', label: 'sure' },
    { from: 'check', to: 'model', label: 'unsure' },
    { from: 'cheap', to: 'merge' },
    { from: 'model', to: 'merge' },
  ],
}

const sizes: MapSizes = { w: 100, h: () => 40 }

const mapOf = (flow: Parameters<typeof flowGraph>[0], s: MapSizes = sizes) => {
  const graph = flowGraph(flow)
  return layoutMap(
    {
      steps: graph.order.map((id) => ({ id, rank: graph.rank.get(id) ?? 0 })),
      hops: graph.hops,
      spans: graph.spans,
    },
    s,
  )
}

describe('a flow’s graph', () => {
  it('ranks a fork and its join, and reads the fork’s sides in the order written', () => {
    const graph = flowGraph(forked)
    assert.deepEqual(graph.order, ['check', 'cheap', 'model', 'merge'])
    assert.deepEqual(
      [...graph.rank],
      [
        ['check', 0],
        ['cheap', 1],
        ['model', 1],
        ['merge', 2],
      ],
    )
    assert.equal(graph.shape, 'split')
    assert.deepEqual(graph.unreachable, [])
  })

  it('joins the steps in order when no hops are written', () => {
    const graph = flowGraph({ steps: ['a', 'b', 'c'] })
    assert.equal(graph.shape, 'rail')
    assert.deepEqual(
      graph.hops.map((h) => [h.from, h.to, h.label, h.back]),
      [
        ['a', 'b', null, false],
        ['b', 'c', null, false],
      ],
    )
  })

  it('marks a hop back to an earlier step as a loop, and names a step nothing reaches', () => {
    const graph = flowGraph({
      steps: ['a', 'b', 'lost'],
      hops: [
        { from: 'a', to: 'b' },
        { from: 'b', to: 'a', label: 'again' },
        { from: 'b', to: 'nowhere' },
      ],
    })
    assert.deepEqual(
      graph.hops.map((h) => [h.from, h.to, h.back]),
      [
        ['a', 'b', false],
        ['b', 'a', true],
      ],
    )
    assert.deepEqual(graph.unreachable, ['lost'])
  })

  it('draws a start with a hop to every other step and nothing further as a fan', () => {
    const graph = flowGraph({
      steps: ['in', 'x', 'y'],
      hops: [
        { from: 'in', to: 'x' },
        { from: 'in', to: 'y' },
      ],
    })
    assert.equal(graph.shape, 'fan')
  })
})

describe('a named route', () => {
  it('lights every hop between two of its steps, unless told which it took', () => {
    const graph = flowGraph({
      steps: ['a', 'b', 'c'],
      hops: [
        { from: 'a', to: 'b' },
        { from: 'b', to: 'c' },
        { from: 'a', to: 'c' },
      ],
    })
    const both = lightRoute(graph, graph.order, ['c', 'a', 'b'])
    assert.deepEqual(both.steps, ['a', 'b', 'c'])
    assert.ok(both.hops.has(hopKey('a', 'c')))
    const taken = lightRoute(
      graph,
      graph.order,
      ['a', 'b', 'c'],
      [
        { from: 'a', to: 'b' },
        { from: 'b', to: 'c' },
      ],
    )
    assert.deepEqual([...taken.hops], [hopKey('a', 'b'), hopKey('b', 'c')])
    assert.deepEqual(taken.ends, ['c'])
  })

  it('ends where it takes no hop out, and drops steps the flow does not have', () => {
    const graph = flowGraph(forked)
    const lit = lightRoute(graph, graph.order, ['check', 'model', 'ghost'])
    assert.deepEqual(lit.steps, ['check', 'model'])
    assert.deepEqual([...lit.hops], [hopKey('check', 'model')])
    assert.deepEqual(lit.ends, ['model'])
  })
})

describe('a flow’s map', () => {
  it('sets a fork’s sides side by side at the station width and gap given', () => {
    const map = mapOf(forked)
    const at = new Map(map.stations.map((s) => [s.id, s]))
    assert.equal(at.get('cheap')?.x, 0)
    assert.equal(at.get('model')?.x, 100 + MAP_GAP.x)
    // Outside the fork, on the main line centred over both lanes.
    assert.equal(at.get('check')?.x, (100 + MAP_GAP.x) / 2)
    assert.equal(at.get('merge')?.y, 2 * (40 + MAP_GAP.y))
    assert.equal(map.w, 2 * 100 + MAP_GAP.x)
    assert.equal(map.h, 3 * 40 + 2 * MAP_GAP.y)
  })

  it('takes each station’s height and the gaps from the tool', () => {
    const map = mapOf(forked, {
      w: 80,
      h: (id) => (id === 'model' ? 90 : 40),
      gap: { x: 10, y: 20 },
    })
    const at = new Map(map.stations.map((s) => [s.id, s]))
    assert.equal(at.get('model')?.h, 90)
    // The rank is as tall as its tallest station.
    assert.equal(at.get('merge')?.y, 40 + 20 + 90 + 20)
    assert.equal(at.get('model')?.x, 90)
  })

  it('draws one arrowhead where the hops into a join meet', () => {
    const map = mapOf(forked)
    const into = map.wires.filter((w) => w.to === 'merge')
    assert.equal(into.length, 2)
    assert.equal(new Set(into.map((w) => w.end)).size, 1)
    assert.deepEqual(
      into.map((w) => w.head),
      [true, false],
    )
  })

  it('measures labels by the tool’s width, so a wider one pushes them apart', () => {
    const wide = mapOf(
      {
        steps: ['a', 'b', 'c'],
        hops: [
          { from: 'a', to: 'b', label: 'yes' },
          { from: 'a', to: 'c', label: 'no' },
        ],
      },
      { ...sizes, labelWidth: () => 300 },
    )
    const [yes, no] = wide.wires
    assert.ok(yes !== undefined && no !== undefined)
    assert.ok(no.lx - yes.lx >= 300, `${yes.lx} ${no.lx}`)
  })

  it('gives each gap between ranks its own size when the tool asks', () => {
    const map = mapOf(forked, { ...sizes, rankGap: (r) => (r === 0 ? 80 : 10) })
    const at = new Map(map.stations.map((s) => [s.id, s]))
    assert.equal(at.get('cheap')?.y, 40 + 80)
    assert.equal(at.get('merge')?.y, 40 + 80 + 40 + 10)
    assert.equal(map.h, 40 * 3 + 80 + 10)
    // The fork's hops turn halfway down the gap they cross.
    const fork = map.wires.find((w) => w.to === 'model')
    assert.match(fork?.d ?? '', / V80 /)
  })
})

describe('a map turned across', () => {
  it('swaps every coordinate, so ranks run left to right and branches stack down', () => {
    const down = mapOf(forked)
    const across = turnMap(down)
    assert.equal(across.w, down.h)
    assert.equal(across.h, down.w)
    for (const [i, s] of across.stations.entries()) {
      const d = down.stations[i]
      assert.deepEqual([s.x, s.y, s.w, s.h], [d?.y, d?.x, d?.h, d?.w])
    }
    const fork = down.wires.find((w) => w.to === 'model')
    const turned = across.wires.find((w) => w.to === 'model')
    assert.equal(fork?.d, 'M114,40 V55 H178 V69')
    assert.equal(turned?.d, 'M40,114 H55 V178 H69')
    assert.equal(turned.end, '69,178')
    assert.deepEqual([turned.lx, turned.ly], [fork.ly, fork.lx])
  })
})
