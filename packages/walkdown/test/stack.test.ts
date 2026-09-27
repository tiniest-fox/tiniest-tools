import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { backTo, chain, DRAWER_MIN, layout, push, SPINE, swap } from '../src/page/stack.ts'
import { loadRecord } from '../src/record/load.ts'
import { buildView } from '../src/view/model.ts'
import { FIXTURE_78, minimalRecord, tmpDir, writeRecord, ZERO_SHA } from './support.ts'
import type { LooseClaim } from './support.ts'

/** A chain `l1 > l2 > … > l<depth>`, each the only supporting claim of the one before. */
function nest(depth: number, n = 1): LooseClaim {
  return {
    id: `l${n}`,
    title: `Level ${n}`,
    line: `Why level ${n}.`,
    ...(n < depth ? { claims: [nest(depth, n + 1)] } : {}),
  }
}

describe('the drawer stack', () => {
  it('shows every spine while the drawer stays at least 640px wide', () => {
    assert.deepEqual(layout(1280, 0), { shown: 0, drawer: 0 })
    assert.deepEqual(layout(1280, 5), { shown: 5, drawer: 1280 - 5 * SPINE })
    // 1280 leaves room for sixteen spines; the seventeenth drops the oldest.
    assert.deepEqual(layout(1280, 16), { shown: 16, drawer: DRAWER_MIN })
    assert.deepEqual(layout(1280, 40), { shown: 16, drawer: DRAWER_MIN })
  })

  it('always keeps the newest spine, even when that puts the drawer under 640px', () => {
    assert.deepEqual(layout(768, 3), { shown: 3, drawer: 648 })
    assert.deepEqual(layout(768, 4), { shown: 3, drawer: 648 })
    assert.deepEqual(layout(650, 3), { shown: 1, drawer: 610 })
    assert.deepEqual(layout(390, 1), { shown: 1, drawer: 350 })
    assert.deepEqual(layout(390, 9), { shown: 1, drawer: 350 })
  })

  it('stacks a page over its parents, so a deep link opens the levels above it', () => {
    const loaded = loadRecord(
      writeRecord(tmpDir('stack'), { ...minimalRecord(ZERO_SHA), claims: [nest(7)] }),
    )
    assert.ok(loaded.ok)
    const pages = new Map(
      buildView(loaded.record, null, Object.fromEntries(loaded.payloads)).pages.map((s) => [
        s.id,
        s,
      ]),
    )
    assert.deepEqual(
      chain(pages, 'drawer:l3').map((s) => s.id),
      ['top', 'drawer:l1', 'drawer:l2', 'drawer:l3'],
    )
    assert.deepEqual(
      chain(pages, 'top').map((s) => s.id),
      ['top'],
    )
    assert.deepEqual(chain(pages, 'drawer:nowhere'), [])
  })

  it('stacks a step’s drawer in #78 on the page its flow is drawn on', () => {
    const loaded = loadRecord(FIXTURE_78)
    assert.ok(loaded.ok)
    const pages = new Map(
      buildView(loaded.record, null, Object.fromEntries(loaded.payloads)).pages.map((s) => [
        s.id,
        s,
      ]),
    )
    assert.deepEqual(
      chain(pages, 'drawer:step').map((s) => s.id),
      ['top', 'drawer:change-1', 'drawer:step'],
    )
  })

  it('records the route: a claim already open is pushed again, and prev and next replace the top', () => {
    const route = push(push(push(['top'], 'drawer:a'), 'drawer:b.c'), 'drawer:a')
    assert.deepEqual(route, ['top', 'drawer:a', 'drawer:b.c', 'drawer:a'])
    assert.deepEqual(swap(route, 'drawer:b'), ['top', 'drawer:a', 'drawer:b.c', 'drawer:b'])
    // With no drawer open there is nothing to replace, so prev or next opens one.
    assert.deepEqual(swap(['top'], 'drawer:a'), ['top', 'drawer:a'])
    assert.deepEqual(backTo(route, 1), ['top', 'drawer:a'])
    // The top page never closes.
    assert.deepEqual(backTo(route, -1), ['top'])
  })
})
