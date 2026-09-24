import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { hunksOf } from '../src/git/hunks.ts'
import { loadRecord } from '../src/record/load.ts'
import { buildView } from '../src/view/model.ts'
import { renderText } from '../src/view/text.ts'
import type { LooseItem } from './support.ts'
import {
  at,
  FIXTURE_78,
  fixtureRepo,
  minimalRecord,
  screen,
  tmpDir,
  writeRecord,
  ZERO_SHA,
} from './support.ts'

const load78 = () => {
  const loaded = loadRecord(FIXTURE_78)
  assert.ok(loaded.ok)
  return loaded.record
}

const view78 = () => buildView(load78(), null)

const TITLE_78 = "Open each step's prompt on its own instruction, not the trak's opening message"

/** A chain `l1 > l2 > … > l<depth>`, each the only child of the one before. */
function chain(depth: number, n = 1): LooseItem {
  return {
    id: `l${n}`,
    title: `Level ${n}`,
    ...(n < depth ? { kind: 'sections', items: [chain(depth, n + 1)] } : {}),
  }
}

describe('the view model', () => {
  it('draws the root’s children as stages on the top page, and their children as claims that open drawers', () => {
    const top = at(view78().screens, 0)
    assert.equal(top.kind, 'top')
    assert.deepEqual(
      top.stages.map((s) => s.id),
      ['change-1', 'change-2', 'walkthrough'],
    )
    assert.deepEqual(
      top.stages.map((s) => s.claims.map((c) => c.opens)),
      [
        ['drawer:plan', 'drawer:step'],
        ['drawer:created', 'drawer:intent', 'drawer:names'],
        ['drawer:m.first', 'drawer:m.composer', 'drawer:m.later'],
      ],
    )
    assert.equal(at(top.stages, 0).headline?.after.includes('lines 1 and 3'), true)
  })

  it('draws a drawer’s children in place as stages, and links it to the surface it opens from', () => {
    const step = screen(view78(), 'drawer:step')
    assert.equal(step.kind, 'drawer')
    assert.equal(step.level, 1)
    assert.deepEqual(step.parent, { screen: 'top', title: TITLE_78 })
    assert.deepEqual(
      step.stages.map((s) => [s.address, s.n, s.of, s.claims.length]),
      [
        ['step.lead', 1, 2, 0],
        ['step.notes', 2, 2, 0],
      ],
    )
    assert.deepEqual(
      at(step.stages, 0).notes.map((n) => n.id),
      ['d.order', 'dr.title', 'o.lands', 'w.shape'],
    )
  })

  it('addresses stages, claims and drawers by their element’s id', () => {
    const view = view78()
    const top = at(view.screens, 0)
    assert.equal(top.address, '')
    assert.deepEqual(
      at(top.stages, 1).claims.map((c) => c.address),
      ['created', 'intent', 'names'],
    )
    assert.equal(screen(view, 'drawer:intent').address, 'intent')
    assert.equal(
      view.screens.some((s) => s.id.startsWith('page:') || s.id.startsWith('popout:')),
      false,
    )
  })

  it('counts a claim’s notes by kind and its files', () => {
    const later = at(at(at(view78().screens, 0).stages, 2).claims, 2)
    assert.deepEqual(later.notes, [{ kind: 'info', count: 1 }])
    const intent = at(at(at(view78().screens, 0).stages, 1).claims, 1)
    assert.equal(intent.files, 0)
  })

  it('carries a figure on a drawer and on a stage: before and after, or one side as written', () => {
    const view = view78()
    assert.deepEqual(
      screen(view, 'drawer:plan').figure?.sides.map((s) => [s.label, s.where]),
      [['as written', 'quiet-emerald-capybara · log.jsonl line 27 · ComposerReturned, steps[0]']],
    )
    assert.deepEqual(
      screen(view, 'drawer:step').figure?.sides.map((s) => [s.label, s.text.split('\n')[0]]),
      [
        ['before', '# The request'],
        ['after', '# This step'],
      ],
    )
    assert.equal(screen(view, 'drawer:names').figure, null)
  })

  it('walks a drawer to the previous and next claim across the stages of its surface', () => {
    const view = view78()
    const step = screen(view, 'drawer:step')
    assert.equal(step.prev?.screen, 'drawer:plan')
    assert.equal(step.next?.screen, 'drawer:created')
    assert.equal(screen(view, 'drawer:m.later').next, null)
  })

  it('collects notes per kind on each surface with children, and record-wide notes at the top', () => {
    const view = view78()
    assert.deepEqual(
      at(view.screens, 0).pages.map((p) => p.screen),
      ['notes:orkestra-ts-78:info'],
    )
    assert.deepEqual(
      screen(view, 'drawer:names').pages.map((p) => p.screen),
      ['notes:names:decision', 'notes:names:warning', 'notes:names:info'],
    )
    assert.deepEqual(
      screen(view, 'notes:intent:warning').notes.map((n) => n.id),
      ['w.strings'],
    )
    // A drawer with no children draws its own notes and opens no notes page.
    assert.deepEqual(screen(view, 'drawer:m.later').pages, [])
  })

  it('opens a stage’s own pages over the surface it is drawn on', () => {
    const view = view78()
    assert.deepEqual(
      at(at(view.screens, 0).stages, 1).pages.map((p) => p.screen),
      ['own:change-2:headings'],
    )
    assert.equal(screen(view, 'own:change-2:headings').parent?.screen, 'top')
  })

  it('resolves an exposes row to the screen its element is reached on', () => {
    const change1 = at(at(view78().screens, 0).stages, 0)
    assert.deepEqual(at(change1.exposes, 0).opens, {
      screen: 'drawer:step',
      title: '`# This step` and the instruction are the first thing in the prompt',
    })
    // The row that crosses to the other change opens that change's drawer.
    assert.equal(at(change1.exposes, change1.exposes.length - 1).opens?.screen, 'drawer:names')
  })

  it('reads a record nested seven levels deep with a drawer at every level below the top', () => {
    const loaded = loadRecord(
      writeRecord(tmpDir('deep'), {
        ...minimalRecord(ZERO_SHA),
        items: [chain(7)],
        exposes: [
          { group: 'UI', what: 'the deepest', opens: 'l7' },
          { group: 'UI', what: 'a stage', opens: 'l5' },
        ],
        notes: [],
      }),
    )
    assert.ok(loaded.ok)
    const view = buildView(loaded.record, null)
    assert.deepEqual(
      view.screens.map((s) => [s.id, s.level, s.parent?.screen ?? null, s.stages.map((x) => x.id)]),
      [
        ['top', 0, null, ['l1']],
        ['drawer:l2', 1, 'top', ['l3']],
        ['drawer:l4', 2, 'drawer:l2', ['l5']],
        ['drawer:l6', 3, 'drawer:l4', ['l7']],
      ],
    )
    assert.equal(screen(view, 'drawer:l6').parent?.title, 'Level 4')
    assert.deepEqual(
      at(view.screens, 0).exposes.map((e) => e.opens?.screen),
      ['drawer:l6', 'drawer:l4'],
    )
  })

  it('draws a flow whose stages are leaves in place, with no drawers', () => {
    const loaded = loadRecord(
      writeRecord(tmpDir('view'), {
        ...minimalRecord(ZERO_SHA),
        items: [
          { id: 'x', title: 'X', detail: [{ type: 'prose', text: 'hello' }] },
          { id: 'y', title: 'Y' },
        ],
        notes: [],
      }),
    )
    assert.ok(loaded.ok)
    const view = buildView(loaded.record, null)
    assert.equal(view.screens.length, 1)
    assert.deepEqual(
      at(view.screens, 0).stages.map((s) => [s.id, s.claims.length, s.blocks.length]),
      [
        ['x', 0, 1],
        ['y', 0, 0],
      ],
    )
  })

  it('folds hunks by file with counts over the lines shown, numbered per column', () => {
    const { repo, commit } = fixtureRepo()
    const loaded = loadRecord(
      writeRecord(tmpDir('files'), {
        ...minimalRecord(commit),
        items: [
          { id: 'x', title: 'X', hunks: ['a.txt#2:3-5', 'new.txt#1', 'a.txt#9'] },
          { id: 'y', title: 'Y', hunks: ['a.txt#1'] },
        ],
        notes: [],
      }),
    )
    assert.ok(loaded.ok)
    const stages = at(buildView(loaded.record, hunksOf(repo, commit).hunks).screens, 0).stages
    const x = at(stages, 0)
    const y = at(stages, 1)
    assert.deepEqual(
      x.files.map((f) => [f.path, f.counts]),
      [
        ['a.txt', { added: 1, removed: 1 }],
        ['new.txt', { added: 2, removed: 0 }],
      ],
    )
    const [sliced, missing] = at(x.files, 0).hunks
    assert.equal(missing?.state, 'missing')
    assert.ok(sliced?.state === 'read')
    assert.deepEqual(
      sliced.lines.map((l) => [l.kind, l.old, l.new]),
      [
        ['context', 30, 30],
        ['removed', 31, null],
        ['added', null, 31],
      ],
    )
    const whole = at(y.files, 0).hunks[0]
    assert.ok(whole?.state === 'read')
    assert.deepEqual(
      whole.lines.map((l) => [l.old, l.new]),
      [
        [2, 2],
        [3, 3],
        [4, 4],
        [5, null],
        [null, 5],
        [6, 6],
        [7, 7],
        [8, 8],
      ],
    )
    const bare = buildView(loaded.record, null)
    assert.deepEqual(at(at(bare.screens, 0).stages, 0).files.at(0), {
      path: 'a.txt',
      counts: undefined,
      hunks: [
        { state: 'unread', ref: 'a.txt#2:3-5' },
        { state: 'unread', ref: 'a.txt#9' },
      ],
    })
  })
})

describe('read', () => {
  it('prints every screen with its level, what it opens from and what it goes back to', () => {
    const text = renderText(view78(), null)
    const headers = text.split('\n').filter((l) => l.startsWith('════'))
    assert.equal(at(headers, 0), '════ TOP PAGE  [top]  level 0')
    assert.ok(
      headers.includes(
        '════ DRAWER  intent  [drawer:intent]  level 1 · opens from [top] · ← previous [drawer:created] · next → [drawer:names]',
      ),
    )
    assert.ok(
      text.includes(
        '════ NOTES PAGE  intent  [notes:intent:warning]  level 2 · opens from [drawer:intent]\n↩ back to: The opening message and the requirements become one section\n',
      ),
    )
    assert.ok(text.includes('The questions this record promised to answer'))
    assert.ok(
      text.includes('  ▸ The headings, and which one each is not  → opens [own:change-2:headings]'),
    )
  })

  it('prints stages and claims by id, with evidence, and figures with a where-from line per side', () => {
    const text = renderText(view78(), null)
    assert.ok(text.includes('Stage 2 of 2  step.notes: The skip note and the held-wait note'))
    assert.ok(
      text.includes('  · step  The step prompt opens on the instruction — '),
      'claim on the top page',
    )
    assert.ok(text.includes('(i 1 info)  → opens [drawer:step]'))
    assert.ok(
      text.includes(
        'Figure\n  before · step prompt for entry 4, rendered from step.md at the parent commit\n    # The request\n',
      ),
    )
    assert.ok(text.includes('  as written · quiet-emerald-capybara · log.jsonl line 27'))
    // At the start of a line: the prompts #78 quotes say "to decide here:" in passing.
    for (const gone of [/^ *here: /m, /^ *reads: /m, /^ *before: \d+ lines/m, /^ *chosen: /m])
      assert.doesNotMatch(text, gone)
  })

  it('prints each note’s body and the ids it is on', () => {
    const text = renderText(view78(), null)
    assert.ok(
      text.includes(
        '  ◆ drift · dr.title: The plan title was going to reach the prompts; it does not  (on step.lead)\n      **Planned.** An earlier plan',
      ),
    )
    assert.ok(text.includes('\n      **Settled by.** A person watching'))
  })

  it('prints folded files by id without a repository, and their counts and numbered lines with one', () => {
    const { repo, commit } = fixtureRepo()
    const loaded = loadRecord(writeRecord(tmpDir('read'), minimalRecord(commit)))
    assert.ok(loaded.ok)
    const bare = renderText(buildView(loaded.record, null), null)
    assert.ok(bare.includes('Files · 1, folded\n  a.txt\n    a.txt#2:1-3\n'), bare)
    const hunks = hunksOf(repo, commit).hunks
    const withCode = renderText(buildView(loaded.record, hunks), hunks)
    assert.ok(
      withCode.includes(
        'Files · 1, folded\n  a.txt  +1 −1\n    a.txt#1  @@ -2,7 +2,7 @@ a line 1\n      2 2   a line 2\n',
      ),
      withCode,
    )
    assert.ok(withCode.includes('      5    -a line 5\n        5  +a line 5 changed\n'), withCode)
    assert.match(
      withCode,
      /^ {4}a\.txt#2:1-3 {2}@@ -28,7 \+28,7 @@.*\n {6}28 28 {2} a line 28\n {6}29 29 {2} a line 29\n {6}30 30 {2} a line 30\n/m,
    )
  })
})
