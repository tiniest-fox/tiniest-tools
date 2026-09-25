import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { layoutMap, PAN_BUFFER, panBounds, STATION } from '../src/page/map.ts'
import { loadRecord } from '../src/record/load.ts'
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

  it('runs the loop up the left edge, dashed, and makes room for it', () => {
    const map = layoutMap(flowOf('drawer:route'))
    const loops = map.wires.filter((w) => w.back)
    assert.deepEqual(
      loops.map((w) => [w.from, w.to, w.label]),
      [['route.answer', 'route.turn', 'next turn']],
    )
    assert.match(loops[0]?.d ?? '', /H-14 /)
    assert.equal(map.loops, 14)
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
