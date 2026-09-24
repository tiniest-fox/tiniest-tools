import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { hunksOf } from '../src/git/hunks.ts'
import { loadRecord } from '../src/record/load.ts'
import { buildView } from '../src/view/model.ts'
import { renderText } from '../src/view/text.ts'
import {
  at,
  FIXTURE_78,
  fixtureRepo,
  minimalRecord,
  screen,
  tmpDir,
  writeRecord,
} from './support.ts'

const load78 = () => {
  const loaded = loadRecord(FIXTURE_78)
  assert.ok(loaded.ok)
  return loaded.record
}

describe('the view model', () => {
  it('draws a bundle as cards, each opening a page, and a flow as stages with rows', () => {
    const view = buildView(load78())
    const top = at(view.screens, 0)
    assert.equal(top.kind, 'top')
    assert.deepEqual(
      top.cards.map((c) => c.opens),
      ['page:change-1', 'page:change-2', 'page:walkthrough'],
    )
    assert.deepEqual(top.stages, [])

    const change1 = screen(view, 'page:change-1')
    assert.equal(change1.level, 1)
    assert.equal(change1.parent, 'top')
    assert.deepEqual(
      change1.stages.map((s) => s.rows.map((r) => r.opens)),
      [['popout:plan.entry'], ['popout:step.lead', 'popout:step.notes']],
    )
    assert.equal(change1.headline?.after.includes('lines 1 and 3'), true)
  })

  it('walks a popout to the previous and next row across stages', () => {
    const view = buildView(load78())
    const lead = screen(view, 'popout:step.lead')
    assert.equal(lead.level, 2)
    assert.equal(lead.parent, 'page:change-1')
    assert.equal(lead.prev?.screen, 'popout:plan.entry')
    assert.equal(lead.next?.screen, 'popout:step.notes')
    assert.equal(lead.hunks.length, 3)
    assert.deepEqual(
      lead.notes.map((n) => n.id),
      ['d.order', 'dr.title', 'o.lands', 'w.shape'],
    )
  })

  it('collects notes on a page for each kind present, and record-wide notes at the top', () => {
    const view = buildView(load78())
    const top = view.screens[0]
    assert.deepEqual(
      top?.pages.map((p) => p.screen),
      ['notes:orkestra-ts-78:info'],
    )
    const change2 = view.screens.find((s) => s.id === 'page:change-2')
    assert.deepEqual(
      change2?.pages.map((p) => p.screen),
      [
        'own:change-2:headings',
        'notes:change-2:decision',
        'notes:change-2:warning',
        'notes:change-2:info',
      ],
    )
    const warnings = view.screens.find((s) => s.id === 'notes:change-2:warning')
    assert.deepEqual(
      warnings?.notes.map((n) => n.id),
      ['w.strings', 'w.shape'],
    )
  })

  it('resolves an exposes row to the screen its element opens in', () => {
    const view = buildView(load78())
    const change1 = screen(view, 'page:change-1')
    assert.equal(at(change1.exposes, 0).opens?.screen, 'popout:step.lead')
    assert.equal(
      at(change1.exposes, 0).opens?.title,
      '`# This step` and the instruction are the first thing in the prompt',
    )
    // The row that crosses to the other change opens that change's popout.
    assert.equal(at(change1.exposes, change1.exposes.length - 1).opens?.screen, 'popout:names.trak')
  })

  it('draws a flow whose stages are leaves in place, with no popouts', () => {
    const loaded = loadRecord(
      writeRecord(tmpDir('view'), {
        ...minimalRecord('0'.repeat(40)),
        items: [
          { id: 'x', title: 'X', detail: [{ type: 'prose', text: 'hello' }] },
          { id: 'y', title: 'Y' },
        ],
        notes: [],
      }),
    )
    assert.ok(loaded.ok)
    const view = buildView(loaded.record)
    assert.equal(view.screens.length, 1)
    assert.deepEqual(
      at(view.screens, 0).stages.map((s) => [s.id, s.rows.length, s.blocks.length]),
      [
        ['x', 0, 1],
        ['y', 0, 0],
      ],
    )
  })
})

describe('read', () => {
  it('prints every screen with its level and what it opens from, top page first', () => {
    const text = renderText(buildView(load78()), null)
    const headers = text.split('\n').filter((l) => l.startsWith('════'))
    assert.equal(at(headers, 0), '════ TOP PAGE  [top]  level 0')
    assert.ok(headers.includes('════ PAGE  [page:change-2]  level 1 · opens from [top]'))
    assert.ok(
      headers.some((h) =>
        h.startsWith(
          '════ POPOUT  [popout:intent.lead]  level 2 · opens from [page:change-2] · ← previous [popout:intent.heading] · next → [popout:intent.reqs]',
        ),
      ),
    )
    assert.ok(text.includes('The questions this record promised to answer'))
    assert.ok(
      text.includes('  ▸ The headings, and which one each is not  → opens [own:change-2:headings]'),
    )
  })

  it('reports where each mark of a before-after moved to, by line and word', () => {
    const text = renderText(buildView(load78()), null)
    assert.ok(text.includes('the instruction: line 99, word 954'), 'the first step, before')
    assert.ok(text.includes('the instruction: line 1, word 0'), 'the first step, after')
    assert.ok(text.includes('the opening message: line 28, word 282'), 'the composer, unchanged')
  })

  it('lists folded hunks by id without a repository, and prints their code with one', () => {
    const { repo, commit } = fixtureRepo()
    const loaded = loadRecord(writeRecord(tmpDir('read'), minimalRecord(commit)))
    assert.ok(loaded.ok)
    const bare = renderText(buildView(loaded.record), null)
    assert.ok(bare.includes('Hunks, folded\n  a.txt#2:1-3\n'))
    const withCode = renderText(buildView(loaded.record), hunksOf(repo, commit).hunks)
    assert.ok(withCode.includes('  a.txt#1  @@ -2,7 +2,7 @@ a line 1\n     a line 2\n'))
    assert.match(
      withCode,
      /^ {2}a\.txt#2:1-3 {2}@@ -28,7 \+28,7 @@.*\n {5}a line 28\n {5}a line 29\n {5}a line 30\n\n/m,
    )
  })
})
