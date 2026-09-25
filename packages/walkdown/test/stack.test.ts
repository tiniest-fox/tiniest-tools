import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { chain, DRAWER_MIN, layout, SPINE } from '../src/page/stack.ts'
import { loadRecord } from '../src/record/load.ts'
import { buildView } from '../src/view/model.ts'
import { FIXTURE_78, minimalRecord, tmpDir, writeRecord, ZERO_SHA } from './support.ts'
import type { LooseItem } from './support.ts'

/** A chain `l1 > l2 > … > l<depth>`, each the only child of the one before. */
function nest(depth: number, n = 1): LooseItem {
  return {
    id: `l${n}`,
    title: `Level ${n}`,
    ...(n < depth ? { kind: 'sections', items: [nest(depth, n + 1)] } : {}),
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

  it('stacks a screen over its parents, so a deep link opens the levels above it', () => {
    const loaded = loadRecord(
      writeRecord(tmpDir('stack'), { ...minimalRecord(ZERO_SHA), items: [nest(7)], notes: [] }),
    )
    assert.ok(loaded.ok)
    const screens = new Map(buildView(loaded.record, null).screens.map((s) => [s.id, s]))
    assert.deepEqual(
      chain(screens, 'drawer:l6').map((s) => s.id),
      ['top', 'drawer:l2', 'drawer:l4', 'drawer:l6'],
    )
    assert.deepEqual(
      chain(screens, 'top').map((s) => s.id),
      ['top'],
    )
    assert.deepEqual(chain(screens, 'drawer:nowhere'), [])
  })

  it('stacks a claim’s drawer in #78 on the surface it opens from', () => {
    const loaded = loadRecord(FIXTURE_78)
    assert.ok(loaded.ok)
    const screens = new Map(buildView(loaded.record, null).screens.map((s) => [s.id, s]))
    assert.deepEqual(
      chain(screens, 'drawer:step').map((s) => s.id),
      ['top', 'drawer:step'],
    )
  })
})
