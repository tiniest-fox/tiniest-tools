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
  it('draws a bundle as cards, each opening a page, and a flow as stages with claims', () => {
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
      change1.stages.map((s) => s.claims.map((c) => c.opens)),
      [['popout:plan.entry'], ['popout:step.lead', 'popout:step.notes']],
    )
    assert.equal(change1.headline?.after.includes('lines 1 and 3'), true)
  })

  it('addresses cards, stages and claims by position from the top', () => {
    const view = buildView(load78())
    assert.deepEqual(
      at(view.screens, 0).cards.map((c) => c.address),
      ['C1', 'C2', 'C3'],
    )
    const change1 = screen(view, 'page:change-1')
    assert.equal(change1.address, 'C1')
    assert.deepEqual(
      change1.stages.map((s) => [s.address, s.n, s.of, s.claims.map((c) => c.address)]),
      [
        ['C1.S1', 1, 2, ['C1.S1.a']],
        ['C1.S2', 2, 2, ['C1.S2.a', 'C1.S2.b']],
      ],
    )
    assert.equal(screen(view, 'popout:step.lead').address, 'C1.S2.a')
  })

  it('counts a claim’s notes by kind and its files', () => {
    const lead = at(at(screen(buildView(load78()), 'page:change-1').stages, 1).claims, 0)
    assert.deepEqual(lead.notes, [
      { kind: 'decision', count: 1 },
      { kind: 'drift', count: 1 },
      { kind: 'open', count: 1 },
      { kind: 'warning', count: 1 },
    ])
    assert.equal(lead.files, 2)
  })

  it('carries a stage’s figure: before and after, or one side as written', () => {
    const [plan, step] = screen(buildView(load78()), 'page:change-1').stages
    assert.deepEqual(
      plan?.figure?.sides.map((s) => [s.label, s.where]),
      [['as written', 'quiet-emerald-capybara · log.jsonl line 27 · ComposerReturned, steps[0]']],
    )
    assert.deepEqual(
      step?.figure?.sides.map((s) => [s.label, s.text.split('\n')[0]]),
      [
        ['before', '# The request'],
        ['after', '# This step'],
      ],
    )
    const names = screen(buildView(load78()), 'page:change-2').stages.at(-1)
    assert.equal(names?.figure, null)
  })

  it('walks a popout to the previous and next claim across stages', () => {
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
      at(view.screens, 0).stages.map((s) => [s.id, s.claims.length, s.blocks.length]),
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
    assert.ok(headers.includes('════ PAGE  C2  [page:change-2]  level 1 · opens from [top]'))
    assert.ok(
      headers.some((h) =>
        h.startsWith(
          '════ POPOUT  C2.S2.b  [popout:intent.lead]  level 2 · opens from [page:change-2] · ← previous [popout:intent.heading] · next → [popout:intent.reqs]',
        ),
      ),
    )
    assert.ok(text.includes('The questions this record promised to answer'))
    assert.ok(
      text.includes('  ▸ The headings, and which one each is not  → opens [own:change-2:headings]'),
    )
  })

  it('prints claims with their addresses and evidence, and figures with a where-from line per side', () => {
    const text = renderText(buildView(load78()), null)
    assert.ok(text.includes('Stage 2 of 2  C1.S2: The step prompt opens on the instruction\n'))
    assert.ok(
      text.includes(
        '  · C1.S2.a  `# This step` and the instruction are the first thing in the prompt — ',
      ),
    )
    assert.ok(
      text.includes(
        '(● 1 decision · ◆ 1 drift · ○ 1 open · ▲ 1 warning · 2 files)  → opens [popout:step.lead]',
      ),
    )
    assert.ok(
      text.includes(
        '  Figure\n    before · step prompt for entry 4, rendered from step.md at the parent commit\n      # The request\n',
      ),
    )
    assert.ok(
      text.includes('    after · the same prompt, from step.md at 291b2ffe\n      # This step\n'),
    )
    assert.ok(text.includes('    as written · quiet-emerald-capybara · log.jsonl line 27'))
    // At the start of a line: the prompts #78 quotes say "to decide here:" in passing.
    for (const gone of [/^ *here: /m, /^ *reads: /m, /^ *before: \d+ lines/m])
      assert.doesNotMatch(text, gone)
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
