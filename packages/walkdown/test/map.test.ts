import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  fitScale,
  LEAST_STATION,
  layoutMap,
  PAN_BUFFER,
  panBounds,
  pinnedHeight,
  STATION,
} from '../src/page/map.ts'
import { labelWidth } from '@tiniestfox/kit/flow/layout'
import { loadRecord } from '../src/record/load.ts'
import { flowGraph } from '../src/record/flow.ts'
import type { FlowView } from '../src/view/model.ts'
import { buildView } from '../src/view/model.ts'
import { FIXTURE_INVENTED, page } from './support.ts'

function flowOf(id: string): FlowView {
  const loaded = loadRecord(FIXTURE_INVENTED)
  assert.ok(loaded.ok)
  const block = page(
    buildView(loaded.record, null, Object.fromEntries(loaded.payloads)),
    id,
  ).body.find((b) => b.kind === 'flow')
  assert.ok(block?.kind === 'flow')
  return block.flow
}

/** A flow written here, ranked as the view model ranks one. */
function invented(
  steps: string[],
  hops: [string, string, string?][],
  spans: { name: string; steps: string[] }[] = [],
): FlowView {
  const graph = flowGraph({
    type: 'flow',
    steps,
    hops: hops.map(([from, to, label]) =>
      label === undefined ? { from, to } : { from, to, label },
    ),
    spans,
  })
  return {
    shape: graph.shape,
    numbered: graph.order.length,
    hops: graph.hops,
    spans: graph.spans,
    lenses: [],
    named: false,
    steps: graph.order.map((id, i) => ({
      id,
      label: null,
      row: {
        id,
        kind: null,
        context: [],
        title: id,
        line: '',
        claims: [],
        files: 0,
        opens: null,
        shows: null,
        concept: null,
        preview: [],
      },
      n: i + 1,
      rank: graph.rank.get(id) ?? 0,
      code: null,
    })),
  }
}

describe('Split’s map', () => {
  it('fans a fork out across lanes and keeps the steps outside it on the centred main line', () => {
    const map = layoutMap(flowOf('route'))
    const at = new Map(map.stations.map((s) => [s.id, s]))
    assert.deepEqual(
      // In reading order, as the column reads them: `questions` only loops, so it is last.
      ['route.artifact', 'route.stuck', 'route.questions'].map((id) => at.get(id)?.lane),
      [0, 1, 2],
    )
    const mid = at.get('route.stuck')?.x
    for (const id of ['route.turn', 'route.parse', 'route.next'])
      assert.equal(at.get(id)?.x, mid, id)
    // The one span frames the first two ranks, the turn and the check of its envelope.
    assert.deepEqual(
      map.frames.map((f) => f.name),
      ['one turn'],
    )
  })

  it('draws a label step as a station with no number, titled by its words', () => {
    const map = layoutMap(flowOf('route.gate'))
    const label = map.stations.find((s) => s.id === 'the filed document')
    assert.deepEqual([label?.n, label?.title, label?.rank], [null, 'the filed document', 0])
    assert.equal(map.stations.find((s) => s.id === 'gate.checks')?.n, 1)
  })

  it('runs the loop up the left edge, dashed, and makes room for it and its label', () => {
    const map = layoutMap(flowOf('route'))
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
        ['size', 'compare', 'drop', 'lf'],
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
    const map = layoutMap(flowOf('route.gate'))
    const into = map.wires.filter((w) => w.to === 'gate.close')
    assert.equal(into.length, 2)
    assert.equal(new Set(into.map((w) => w.end)).size, 1)
    assert.deepEqual(
      into.map((w) => w.head),
      [true, false],
    )
  })

  it('draws a span as a box round its stations, nested ones inside, the loop outside both', () => {
    const map = layoutMap(
      invented(
        ['open', 'check', 'flag', 'skip', 'save', 'commit'],
        [
          ['open', 'check'],
          ['check', 'flag', 'text changed'],
          ['check', 'skip', 'unchanged'],
          ['flag', 'save'],
          ['skip', 'save'],
          ['save', 'commit'],
          ['commit', 'open', 'again'],
        ],
        [
          { name: 'transaction', steps: ['open', 'check', 'flag', 'skip', 'save'] },
          { name: 'Document#save', steps: ['check', 'flag', 'skip', 'save'] },
        ],
      ),
    )
    const at = new Map(map.stations.map((s) => [s.id, s]))
    const [outer, inner] = map.frames
    assert.deepEqual(
      map.frames.map((f) => [f.name, f.depth]),
      [
        ['transaction', 0],
        ['Document#save', 1],
      ],
    )
    assert.ok(outer !== undefined && inner !== undefined)
    // Each box is 6px further out per level, and every station it holds is inside it.
    const flag = at.get('flag')
    const skip = at.get('skip')
    const commit = at.get('commit')
    assert.ok(flag !== undefined && skip !== undefined && commit !== undefined)
    assert.equal(inner.x, flag.x - 6)
    assert.equal(outer.x, flag.x - 12)
    assert.equal(inner.x + inner.w, skip.x + STATION.w + 6)
    assert.equal(outer.x, 0)
    for (const id of ['open', 'check', 'flag', 'skip', 'save']) {
      const s = at.get(id)
      assert.ok(s !== undefined && s.y > outer.y && s.y + STATION.h < outer.y + outer.h, id)
    }
    // Both close on `save`: the inner bottom 8px above the outer, and COMMIT below both.
    assert.equal(outer.y + outer.h - (inner.y + inner.h), 8)
    assert.ok(commit.y > outer.y + outer.h)
    // The gap over `check`, where the inner box opens, grows by 18px for its tab.
    const open = at.get('open')
    const check = at.get('check')
    assert.ok(open !== undefined && check !== undefined)
    assert.equal(check.y - (open.y + STATION.h), 30 + 18)
    assert.equal(open.y, 18)
    // The loop runs 14px outside the outer box, not along it.
    const loop = map.wires.find((w) => w.back)
    assert.match(loop?.d ?? '', /H-14 /)
    // The tab stops short of the hop into `check`, which enters it at its middle.
    assert.ok(inner.x + 8 + inner.tab < check.x + STATION.w / 2)
  })

  it('turns a fork and writes its labels above the tab of a box that opens on its branches', () => {
    const map = layoutMap(
      invented(
        ['a', 'b', 'c', 'd'],
        [
          ['a', 'b', 'yes'],
          ['a', 'c', 'no'],
          ['b', 'd'],
          ['c', 'd'],
        ],
        [{ name: 'both', steps: ['b', 'c'] }],
      ),
    )
    const a = map.stations.find((s) => s.id === 'a')
    const [box] = map.frames
    assert.ok(a !== undefined && box !== undefined)
    for (const w of map.wires.filter((x) => x.from === 'a')) {
      // The tab straddles the box's top edge, 8px above it at most.
      assert.ok(w.ly > a.y + STATION.h && w.ly + 8 < box.y - 8, `${w.label} at ${w.ly}`)
      assert.match(w.d, new RegExp(`V${w.ly} `))
    }
  })

  it('leaves a map with no spans as it was', () => {
    const map = layoutMap(flowOf('route.gate'))
    assert.deepEqual(map.frames, [])
    assert.equal(map.stations.find((s) => s.id === 'the filed document')?.y, 0)
    const ranks = Math.max(...map.stations.map((s) => s.rank)) + 1
    assert.equal(map.h, ranks * STATION.h + (ranks - 1) * 30)
  })

  it('shrinks the pinned window to a short map', () => {
    const gate = layoutMap(flowOf('route.gate'))
    assert.equal(pinnedHeight(gate, 900), gate.h + 2 * PAN_BUFFER)
    assert.equal(pinnedHeight(gate, 100), 100)
  })

  it('stops a drag 24px past the map’s edge, and centres an axis the map fits along', () => {
    const map = layoutMap(flowOf('route'))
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
    const gate = layoutMap(flowOf('route.gate'))
    const roomy = panBounds(gate, 800, 800)
    assert.ok(roomy.fitsX && roomy.fitsY)
    assert.deepEqual(roomy.bound({ x: 0, y: 0 }), roomy.bound({ x: 300, y: -300 }))
  })

  /** A question with four answers, each an outcome, and long thresholds on the hops. */
  const fourWay = () =>
    invented(
      ['score', 'which?', 'exact', 'near', 'insufficient', 'no_match'],
      [
        ['score', 'which?'],
        ['which?', 'exact', 'applicability ≥ 0.45'],
        ['which?', 'near', 'answerable ≥ 0.70'],
        ['which?', 'insufficient', 'partially_answerable ≥ 0.30'],
        ['which?', 'no_match', 'partially_answerable < 0.30'],
      ],
    )

  it('holds a plain station at full size, and pans a tree wider than its window', () => {
    const map = layoutMap(fourWay())
    // A plain station is already the least a station draws at, so the map is not shrunk.
    assert.equal(STATION.w, LEAST_STATION)
    assert.equal(fitScale(map, 420), 1)
    assert.equal(panBounds(map, 420, 800, 1).fitsX, false)
    // A map that fits is drawn at full size, and the window holds it at that scale.
    const gate = layoutMap(flowOf('route.gate'))
    assert.equal(fitScale(gate, 800), 1)
    assert.equal(pinnedHeight(map, 2000, 1), map.h + 2 * PAN_BUFFER)
  })

  it('draws a map of wider stations smaller to fit, but never a station under 168px', () => {
    const plain = layoutMap(fourWay())
    // Stations as wide as a map with code draws them.
    const wide = { ...plain, stations: plain.stations.map((st) => ({ ...st, w: 232 })) }
    const k = fitScale(wide, 420)
    assert.equal(k, LEAST_STATION / 232)
    assert.equal(fitScale(wide, plain.w + plain.loops + 2 * PAN_BUFFER), 1)
    // Room for all but a little of it: shrunk to fit, above the least.
    const near = fitScale(wide, plain.w * 0.9 + plain.loops + 2 * PAN_BUFFER)
    assert.ok(near < 1 && near > LEAST_STATION / 232, `${near}`)
  })

  it('sets sibling labels apart where they would run into each other', () => {
    const map = layoutMap(fourWay())
    const labels = map.wires.flatMap((w) =>
      w.label === null || w.anchor !== 'middle'
        ? []
        : [{ ly: w.ly, x0: w.lx - labelWidth(w.label) / 2, x1: w.lx + labelWidth(w.label) / 2 }],
    )
    assert.equal(labels.length, 4)
    for (const [i, a] of labels.entries()) {
      for (const b of labels.slice(i + 1)) {
        if (Math.abs(a.ly - b.ly) > 1) continue
        assert.ok(a.x1 <= b.x0 || b.x1 <= a.x0, `${JSON.stringify(a)} ${JSON.stringify(b)}`)
      }
    }
    // The map is wide enough to hold the labels it moved, and none runs off its left edge.
    assert.ok(Math.max(...labels.map((l) => l.x1)) <= map.w)
    assert.ok(Math.min(...labels.map((l) => l.x0)) >= 0)
  })

  it('leaves labels that do not collide over their targets', () => {
    const map = layoutMap(flowOf('route'))
    const at = new Map(map.stations.map((s) => [s.id, s]))
    const artifact = map.wires.find((w) => w.label === 'artifact')
    const target = at.get('route.artifact')
    assert.ok(artifact !== undefined && target !== undefined)
    assert.equal(artifact.lx, target.x + target.w / 2)
  })
})
