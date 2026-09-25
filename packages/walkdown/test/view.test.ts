import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { hunksOf } from '../src/git/hunks.ts'
import { loadRecord } from '../src/record/load.ts'
import type { Figure } from '../src/view/model.ts'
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

/** A figure's sides, or a failure when it is a table or absent. */
function sides(figure: Figure | null | undefined): Figure & { kind: 'text' } {
  assert.ok(figure?.kind === 'text', `not a text figure: ${JSON.stringify(figure)}`)
  return figure
}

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
        ['drawer:change-1.surfaces', 'drawer:plan', 'drawer:step'],
        ['drawer:change-2.surfaces', 'drawer:created', 'drawer:intent', 'drawer:names'],
        ['drawer:m.first', 'drawer:m.composer', 'drawer:m.later'],
      ],
    )
  })

  it('carries the top page’s own detail: the record’s before and after, as prose', () => {
    const top = at(view78().screens, 0)
    assert.deepEqual(
      top.blocks.map((b) => b.type),
      ['prose'],
    )
    const prose = at(top.blocks, 0)
    assert.ok(prose.type === 'prose' && prose.text.includes('about 1,900 words down'))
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
      ['change-2.surfaces', 'created', 'intent', 'names'],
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
    const intent = at(at(at(view78().screens, 0).stages, 1).claims, 2)
    assert.equal(intent.id, 'intent')
    assert.equal(intent.files, 0)
  })

  it('carries a figure on a drawer: before and after, one side as written, or a table', () => {
    const view = view78()
    assert.deepEqual(
      sides(screen(view, 'drawer:plan').figure).sides.map((s) => [s.label, s.where]),
      [['as written', 'quiet-emerald-capybara · log.jsonl line 27 · ComposerReturned, steps[0]']],
    )
    assert.deepEqual(
      sides(screen(view, 'drawer:step').figure).sides.map((s) => [s.label, s.text.split('\n')[0]]),
      [
        ['before', '# The request'],
        ['after', '# This step'],
      ],
    )
    const names = screen(view, 'drawer:names').figure
    assert.ok(names?.kind === 'table')
    assert.deepEqual(names.columns, [
      'heading',
      'where',
      'what it holds',
      'not to be confused with',
    ])
    assert.equal(names.rows.length, 5)
    assert.equal(names.caption, 'The headings, and which one each is not.')
  })

  it('opens each change on a surfaces claim: the exposes table, Nothing rows kept, and the headline as prose', () => {
    const view = view78()
    const one = screen(view, 'drawer:change-1.surfaces')
    assert.ok(one.figure?.kind === 'table')
    assert.deepEqual(
      one.figure.rows.map((r) => r[0]),
      ['Prompt', 'Prompt', 'UI', 'API', 'On disk'],
    )
    const two = screen(view, 'drawer:change-2.surfaces')
    assert.ok(two.figure?.kind === 'table')
    assert.equal(two.figure.rows.filter((r) => (r[2] ?? '').startsWith('Nothing.')).length, 4)
    for (const s of [one, two]) {
      const prose = at(s.blocks, 0)
      assert.ok(prose.type === 'prose' && prose.text.startsWith('**Before.**'), s.id)
    }
  })

  it('walks a drawer to the previous and next claim across the stages of its surface', () => {
    const view = view78()
    const step = screen(view, 'drawer:step')
    assert.equal(step.prev?.screen, 'drawer:plan')
    assert.equal(step.next?.screen, 'drawer:change-2.surfaces')
    assert.equal(screen(view, 'drawer:m.later').next, null)
  })

  it('has only the top page and drawers, and draws a note where it is anchored', () => {
    const view = view78()
    assert.deepEqual([...new Set(view.screens.map((s) => s.kind))], ['top', 'drawer'])
    assert.deepEqual(
      at(view.screens, 0).notes.map((n) => n.id),
      ['i.client'],
    )
    assert.deepEqual(
      screen(view, 'drawer:names').notes.map((n) => n.id),
      [],
    )
    const composer = at(screen(view, 'drawer:names').stages, 0)
    assert.deepEqual(
      composer.notes.map((n) => n.id),
      ['w.strings', 'w.shape'],
    )
  })

  it('reads a record nested seven levels deep with a drawer at every level below the top', () => {
    const loaded = loadRecord(
      writeRecord(tmpDir('deep'), {
        ...minimalRecord(ZERO_SHA),
        items: [chain(7)],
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
    assert.ok(headers.every((h) => /^════ (TOP PAGE|DRAWER) /.test(h)))
    assert.ok(text.includes('The questions this record promised to answer'))
    for (const gone of ['What it exposes', 'Pages opened over this one', '▸ ', 'Before: '])
      assert.ok(!text.includes(gone), gone)
  })

  it('prints the top page’s prose, both surfaces claims and a table figure', () => {
    const text = renderText(view78(), null)
    const top = text.slice(0, text.indexOf('Stage 1 of 3'))
    assert.ok(top.includes("**Before.** A step's prompt opened on `# The request`"), top)
    for (const id of ['change-1.surfaces', 'change-2.surfaces'])
      assert.ok(text.includes(`  · ${id}  `) && text.includes(`[drawer:${id}]  level 1`), id)
    assert.ok(
      text.includes(
        'Figure\n  | heading | where | what it holds | not to be confused with |\n  |---|---|---|---|\n',
      ),
    )
    assert.ok(text.includes('| UI |  | Nothing. The client already draws'))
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
