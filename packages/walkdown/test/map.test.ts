import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  labelWidth,
  layoutMap,
  PAN_BUFFER,
  panBounds,
  pinnedHeight,
  STATION,
} from '../src/page/map.ts'
import { loadRecord } from '../src/record/load.ts'
import { flowGraph } from '../src/record/flow.ts'
import type { FlowView } from '../src/view/model.ts'
import { buildView } from '../src/view/model.ts'
import { FIXTURE_INVENTED, page } from './support.ts'

function flowOf(id: string): FlowView {
  const loaded = loadRecord(FIXTURE_INVENTED)
  assert.ok(loaded.ok)
  const block = page(buildView(loaded.record, null), id).body.find((b) => b.kind === 'flow')
  assert.ok(block?.kind === 'flow')
  return block.flow
}

/** A flow written here, ranked as the view model ranks one. */
function invented(steps: string[], hops: [string, string, string?][]): FlowView {
  const graph = flowGraph({
    type: 'flow',
    steps,
    hops: hops.map(([from, to, label]) =>
      label === undefined ? { from, to } : { from, to, label },
    ),
  })
  return {
    shape: graph.shape,
    numbered: graph.order.length,
    hops: graph.hops,
    steps: graph.order.map((id, i) => ({
      id,
      label: null,
      row: {
        id,
        kind: null,
        title: id,
        line: '',
        claims: [],
        files: 0,
        opens: null,
        shows: null,
      },
      n: i + 1,
      rank: graph.rank.get(id) ?? 0,
      branch: null,
      next: [],
    })),
  }
}

describe('Split’s map', () => {
  it('fans a fork out across lanes and keeps the steps outside it on the centred main line', () => {
    const map = layoutMap(flowOf('drawer:route'))
    const at = new Map(map.stations.map((s) => [s.id, s]))
    assert.deepEqual(
      ['route.artifact', 'route.questions', 'route.stuck'].map((id) => at.get(id)?.lane),
      [0, 1, 2],
    )
    const mid = at.get('route.questions')?.x
    for (const id of ['route.turn', 'route.parse', 'route.next'])
      assert.equal(at.get(id)?.x, mid, id)
    assert.equal(map.h, 6 * STATION.h + 5 * 30)
  })

  it('draws a label step as a station with no number, titled by its words', () => {
    const map = layoutMap(flowOf('drawer:route.gate'))
    const label = map.stations.find((s) => s.id === 'the filed document')
    assert.deepEqual([label?.n, label?.title, label?.rank], [null, 'the filed document', 0])
    assert.equal(map.stations.find((s) => s.id === 'gate.checks')?.n, 1)
  })

  it('runs the loop up the left edge, dashed, and makes room for it and its label', () => {
    const map = layoutMap(flowOf('drawer:route'))
    const loops = map.wires.filter((w) => w.back)
    assert.deepEqual(
      loops.map((w) => [w.from, w.to, w.label]),
      [['route.answer', 'route.turn', 'next turn']],
    )
    assert.match(loops[0]?.d ?? '', /H-14 /)
    assert.equal(map.loops, 14 + 4 + labelWidth('next turn'))
  })

  it('puts a loop’s label left of the loop, clear of every station', () => {
    const map = layoutMap(
      invented(
        ['submit', 'write', 'flag', 'clear', 'later'],
        [
          ['submit', 'write'],
          ['write', 'flag'],
          ['flag', 'clear'],
          ['clear', 'later'],
          ['later', 'flag', 'same old version'],
        ],
      ),
    )
    const loop = map.wires.find((w) => w.back)
    assert.ok(loop !== undefined)
    assert.equal(loop.anchor, 'end')
    // Right-aligned at lx, so the whole label lies left of it, and left of the loop.
    assert.ok(loop.lx < -14, `${loop.lx}`)
    assert.ok(loop.lx - labelWidth('same old version') >= -map.loops)
  })

  it('takes a loop out of the top of a station with another beside it', () => {
    const map = layoutMap(
      invented(
        ['start', 'left', 'right', 'end'],
        [
          ['start', 'left', 'one'],
          ['start', 'right', 'two'],
          ['left', 'end'],
          ['right', 'end'],
          ['right', 'start', 'retry'],
        ],
      ),
    )
    const right = map.stations.find((s) => s.id === 'right')
    const loop = map.wires.find((w) => w.back)
    assert.ok(right !== undefined && loop !== undefined)
    assert.ok(loop.d.startsWith(`M${right.x + 12},${right.y} `), loop.d)
  })

  it('routes a hop that skips a step clear of it, with its label beside the step', () => {
    const map = layoutMap(
      invented(
        ['size', 'compare', 'lf', 'drop'],
        [
          ['size', 'compare', 'fits'],
          ['size', 'lf', 'too big'],
          ['compare', 'drop', 'equal'],
          ['compare', 'lf', 'differs'],
        ],
      ),
    )
    const at = new Map(map.stations.map((s) => [s.id, s]))
    const compare = at.get('compare')
    const lf = at.get('lf')
    const skip = map.wires.find((w) => w.label === 'too big')
    assert.ok(compare !== undefined && lf !== undefined && skip !== undefined)
    // The skipped step leaves the target's lane free, and the hop runs down it.
    assert.equal(compare.x, 0)
    assert.equal(skip.lx, lf.x + STATION.w / 2)
    const half = labelWidth('too big') / 2
    assert.ok(skip.lx - half > compare.x + STATION.w, 'label clear of the skipped step')
    assert.ok(skip.ly > compare.y && skip.ly < compare.y + STATION.h)
  })

  it('runs a skip down a channel right of the stations when no lane is clear', () => {
    const map = layoutMap(
      invented(
        ['a', 'b', 'c'],
        [
          ['a', 'b'],
          ['b', 'c'],
          ['a', 'c', 'shortcut'],
        ],
      ),
    )
    const skip = map.wires.find((w) => w.label === 'shortcut')
    assert.ok(skip !== undefined)
    assert.ok(skip.lx - labelWidth('shortcut') / 2 > STATION.w, `${skip.lx}`)
    assert.ok(map.w >= skip.lx + labelWidth('shortcut') / 2)
  })

  it('draws one arrowhead where hops join', () => {
    const map = layoutMap(flowOf('drawer:route.gate'))
    const into = map.wires.filter((w) => w.to === 'gate.close')
    assert.equal(into.length, 2)
    assert.equal(new Set(into.map((w) => w.end)).size, 1)
    assert.deepEqual(
      into.map((w) => w.head),
      [true, false],
    )
  })

  it('shrinks the pinned window to a short map', () => {
    const gate = layoutMap(flowOf('drawer:route.gate'))
    assert.equal(pinnedHeight(gate, 900), gate.h + 2 * PAN_BUFFER)
    assert.equal(pinnedHeight(gate, 100), 100)
  })

  it('stops a drag 24px past the map’s edge, and centres an axis the map fits along', () => {
    const map = layoutMap(flowOf('drawer:route'))
    const { fitsX, fitsY, bound } = panBounds(map, 420, 400)
    assert.equal(fitsX, false)
    assert.equal(fitsY, false)
    // Dragged far down and right, the map's top-left stops a buffer (and the loops) in.
    assert.deepEqual(bound({ x: 5000, y: 5000 }), { x: PAN_BUFFER + map.loops, y: PAN_BUFFER })
    // Dragged far up and left, its bottom-right stops a buffer in from the window's.
    assert.deepEqual(bound({ x: -5000, y: -5000 }), {
      x: 420 - map.w - PAN_BUFFER,
      y: 400 - map.h - PAN_BUFFER,
    })
    const gate = layoutMap(flowOf('drawer:route.gate'))
    const roomy = panBounds(gate, 800, 800)
    assert.ok(roomy.fitsX && roomy.fitsY)
    assert.deepEqual(roomy.bound({ x: 0, y: 0 }), roomy.bound({ x: 300, y: -300 }))
  })
})
