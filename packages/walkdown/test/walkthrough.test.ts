import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { after, describe, it, mock } from 'node:test'
import { pathToFileURL } from 'node:url'
import YAML from 'yaml'
import { auditPage } from '../src/audit/audit.ts'
import { launch } from '../src/audit/launch.ts'
import { buildPage } from '../src/cli/build.ts'
import { checkRecord } from '../src/cli/check.ts'
import type { Embedded } from '../src/record/embed.ts'
import { readEmbedded } from '../src/record/embed.ts'
import { formatProblem } from '../src/record/problems.ts'
import type { View, WalkView } from '../src/view/model.ts'
import {
  buildView,
  exampleOn,
  narrowedBy,
  outcomeWalks,
  rowsHeading,
  walkTo,
} from '../src/view/model.ts'
import { renderText } from '../src/view/text.ts'
import type { LooseRecord } from './support.ts'
import {
  at,
  FIXTURE_DECISION,
  fixtureHistory,
  minimalRecord,
  tmpDir,
  topPage,
  writeRecord,
  ZERO_SHA,
} from './support.ts'

/*
 * The walkthrough: what `check` refuses in its fence and its table file, what the view model
 * works out and `read` prints, and what the page and the audit do when a reader walks it. The page tests need a browser, and skip without one.
 */

/** A table with two rows, a column each and one they share, and a field under it. */
const TABLE = {
  heading: 'candidate',
  columns: [
    { name: 'score', holds: 'probability', range: '0 – 1' },
    { name: 'verdict', holds: 'verdict' },
  ],
  rows: [{ name: 'a' }, { name: 'b', cells: ['verdict'] }],
  fields: [{ name: 'route', holds: 'route' }],
  steps: { s: { writes: ['score'] }, 'high?': { reads: ['a.score'], writes: ['route'] } },
  examples: { yes: { input: 'a high one', values: 'a 0.9' }, no: { input: 'a low one' } },
}

/** A top claim whose walkthrough scores at `s`, asks `high?`, and ends at `yes` or `no`. */
function walking(commit: string, walk: Record<string, unknown> = {}): LooseRecord {
  return {
    ...minimalRecord(commit),
    body: [
      {
        type: 'walkthrough',
        steps: ['s', { label: 'high?', claim: 'q' }, { label: 'yes' }, { label: 'no' }],
        hops: [
          { from: 's', to: 'high?', means: 'Scored.' },
          {
            from: 'high?',
            to: 'yes',
            label: 'high',
            rule: 'score ≥ 0.5',
            means: 'It is high.',
            narrows: { 'a.score': '≥ 0.5', route: 'yes' },
          },
          {
            from: 'high?',
            to: 'no',
            label: 'low',
            rule: 'score < 0.5',
            means: 'It is low.',
            narrows: { score: '< 0.5', route: 'no' },
          },
        ],
        table: 'tables/t.yaml',
        ...walk,
      },
    ],
    claims: [
      ...minimalRecord(commit).claims,
      { id: 's', title: 'It scores each one', line: 'All at once.', body: ['- One batch.'] },
      { id: 'q', title: 'It asks once', line: 'A threshold.', code: ['a.txt#1'] },
    ],
  }
}

/** A record written as its folder, with its table file beside the root. */
function written(record: LooseRecord, table: unknown = TABLE): string {
  const folder = writeRecord(tmpDir('walk'), record)
  fs.mkdirSync(path.join(folder, 'tables'))
  fs.writeFileSync(path.join(folder, 'tables', 't.yaml'), YAML.stringify(table))
  return folder
}

const problems = (folder: string, level: 'error' | 'warning' = 'error'): string[] =>
  checkRecord(folder)
    .problems.filter((p) => p.level === level)
    .map(formatProblem)

const viewOf = (folder: string): View => {
  const checked = checkRecord(folder)
  assert.ok(checked.ok, checked.problems.map(formatProblem).join('\n'))
  const tables = Object.fromEntries(checked.tables)
  return buildView(checked.record, null, Object.fromEntries(checked.payloads), undefined, {
    tables,
  })
}

const walkOf = (view: View): WalkView => {
  const block = topPage(view).body.find((b) => b.kind === 'walkthrough')
  assert.ok(block?.kind === 'walkthrough')
  return block.walk
}

describe('check, on a walkthrough', () => {
  it('accepts one with a table, and warns about nothing in it', () => {
    const folder = written(walking(ZERO_SHA))
    assert.deepEqual(problems(folder), [])
    assert.deepEqual(problems(folder, 'warning'), [])
  })

  it('refuses an option back, since a walk never goes back', () => {
    const record = walking(ZERO_SHA)
    const walk = record.body?.[0]
    assert.ok(
      typeof walk === 'object' && walk !== null && 'hops' in walk && Array.isArray(walk.hops),
    )
    walk.hops.push({ from: 'yes', to: 's', label: 'again' })
    // `yes` is no longer an outcome, so its example is refused too.
    assert.deepEqual(problems(written(record)), [
      'index.md:47  hops[3]: "yes" → "s" goes back to a step on the way to "yes": a walkthrough never goes back, so draw a loop as a flow',
      'tables/t.yaml:26  examples.yes: "yes" is not an outcome of the walkthrough that names this table: an example belongs to a step with no option out',
    ])
  })

  it('refuses an option of a fork with no label, and a fourth option', () => {
    const record = walking(ZERO_SHA, {
      steps: ['s', { label: 'w' }, { label: 'x' }, { label: 'y' }, { label: 'z' }],
      hops: [
        { from: 's', to: 'w', label: 'one' },
        { from: 's', to: 'x', label: 'two' },
        { from: 's', to: 'y' },
        { from: 's', to: 'z', label: 'four' },
      ],
      table: undefined,
    })
    const found = problems(written(record))
    assert.equal(found.length, 2, found.join('\n'))
    assert.match(found[0] ?? '', /"s" has 4 options, so this one needs a `label` to name its card/)
    assert.match(found[1] ?? '', /a walkthrough step draws 3 at most/)
  })

  it('refuses an address its table has no cell for, and narrowing with no table', () => {
    const narrows = (n: Record<string, string>, table?: string) =>
      problems(
        written(
          walking(ZERO_SHA, {
            hops: [
              { from: 's', to: 'high?' },
              { from: 'high?', to: 'yes', label: 'high', narrows: n },
              { from: 'high?', to: 'no', label: 'low' },
            ],
            table,
          }),
        ),
      )
    assert.match(
      narrows({ 'c.score': '1' }, 'tables/t.yaml').join(''),
      /"c\.score" names no row, column or field of the table/,
    )
    assert.match(
      narrows({ 'b.score': '1' }, 'tables/t.yaml').join(''),
      /the row "b" has no "score" cell/,
    )
    assert.match(
      narrows({ route: 'yes' }).join(''),
      /a walkthrough with no `table` has no cell to narrow/,
    )
  })

  it('refuses a table whose steps, marks and examples name nothing of the walkthrough', () => {
    const table = {
      ...TABLE,
      columns: [...TABLE.columns, { name: 'x.y', holds: 'n' }],
      steps: { gone: {}, s: { reads: ['nope'] } },
      examples: { 'high?': { input: 'not an outcome' }, 's → yes': { input: 'no such way in' } },
    }
    assert.deepEqual(problems(written(walking(ZERO_SHA), table)), [
      'tables/t.yaml:19  steps.gone: "gone" is not a step of the walkthrough that names this table',
      'tables/t.yaml:22  steps.s.reads[0]: "nope" names no row, column or field of the table',
      'tables/t.yaml:24  examples.high?: "high?" is not an outcome of the walkthrough that names this table: an example belongs to a step with no option out',
      'tables/t.yaml:26  examples.s → yes: "s" has no option to "yes"',
      'tables/t.yaml:8  columns[2].name: "x.y" has a `.`, which joins a row to a column in an address',
    ])
  })

  it('refuses a flow and a walkthrough on one claim', () => {
    const record = walking(ZERO_SHA)
    record.body?.push({ type: 'flow', steps: ['one', 'two'] })
    assert.match(
      problems(written(record)).join('\n'),
      /a claim has at most one flow or walkthrough, and the walkthrough at line \d+ is this one's/,
    )
  })
})

/** A top claim whose flow runs through `a`, `b`, `c` and `d` and ends at `x`, `y` or `z`. */
function flowing(flow: Record<string, unknown>): LooseRecord {
  return {
    ...minimalRecord(ZERO_SHA),
    body: [{ type: 'flow', steps: ['a', 'b', 'c', 'x', 'y', 'z'], ...flow }],
    claims: [
      ...minimalRecord(ZERO_SHA).claims,
      ...['a', 'b', 'c', 'x', 'y', 'z'].map((id) => ({ id, title: id, line: id })),
    ],
  }
}

/** Forks at `a` and `b`, both on comparisons, with `c` between `b` and its ends. */
const DECIDING = [
  { from: 'a', to: 'x', label: 'score ≥ 0.45' },
  { from: 'a', to: 'b', label: 'no' },
  { from: 'b', to: 'y', label: 'relevance < 0.50' },
  { from: 'b', to: 'c', label: 'kept' },
  { from: 'c', to: 'z' },
]

describe('check, on a flow shaped like a decision', () => {
  it('warns of nothing: the skill’s reader’s question picks a walkthrough, not `check`', () => {
    // The shape a decision record draws: forks, and one lens with an example payload per outcome.
    const lensed = flowing({
      hops: DECIDING,
      lenses: [
        { name: 'x', steps: ['a', 'x'], payload: 'p/x.yaml' },
        { name: 'z', steps: ['a', 'b', 'c', 'z'], payload: 'p/z.yaml' },
      ],
    })
    const folder = writeRecord(tmpDir('decide'), lensed)
    fs.mkdirSync(path.join(folder, 'p'))
    const same = { input: { data: { q: 1 } } }
    fs.writeFileSync(
      path.join(folder, 'p', 'x.yaml'),
      YAML.stringify({ ...same, stages: [{ step: 'a' }, { step: 'x' }] }),
    )
    fs.writeFileSync(
      path.join(folder, 'p', 'z.yaml'),
      YAML.stringify({ ...same, stages: ['a', 'b', 'c', 'z'].map((step) => ({ step })) }),
    )
    assert.deepEqual(problems(folder), [])
    assert.deepEqual(problems(folder, 'warning'), [])
  })
})

describe('the walkthrough in the view model and in `read`', () => {
  it('draws its steps in reading order, and its claim steps are not rows', () => {
    const view = viewOf(written(walking(ZERO_SHA)))
    const walk = walkOf(view)
    assert.deepEqual(
      walk.steps.map((s) => s.id),
      ['s', 'high?', 'yes', 'no'],
    )
    assert.equal(walk.numbered, 1)
    const top = topPage(view)
    assert.deepEqual(
      top.rows.map((r) => r.id),
      ['one', 'two'],
    )
    assert.equal(rowsHeading(top), 'Not in the walkthrough')
    // The claim step draws its line and body, and the label the line and body of the claim
    // it opens, which has a line and code but no body.
    assert.equal(at(walk.steps, 0).line, 'All at once.')
    assert.deepEqual(at(walk.steps, 0).body, ['- One batch.'])
    assert.equal(at(walk.steps, 1).label?.opens, 'q')
    assert.equal(at(walk.steps, 1).line, 'A threshold.')
    assert.deepEqual(at(walk.steps, 1).body, [])
    // A label that opens no claim has neither.
    assert.equal(at(walk.steps, 2).line, null)
    // The pages under the top follow the walkthrough's order, then the rows. `s` is a leaf,
    // whose body the step draws in full, so it has no page.
    assert.deepEqual(
      view.pages.map((p) => p.id),
      ['r', 'q', 'one', 'one.a', 'two', 'two.a'],
    )
  })

  it('pins what each pick narrows, a column at a time or a cell, the later pick winning', () => {
    const walk = walkOf(viewOf(written(walking(ZERO_SHA))))
    assert.deepEqual(
      [...narrowedBy(walk, ['s', 'high?', 'no'])],
      [
        ['a\nscore', '< 0.5'],
        ['route', 'no'],
      ],
    )
    assert.deepEqual([...narrowedBy(walk, ['s', 'high?'])], [])
    assert.deepEqual(walkTo(walk, 'no'), ['s', 'high?', 'no'])
    assert.deepEqual(
      outcomeWalks(walk).map((w) => w.outcome),
      ['yes', 'no'],
    )
    assert.equal(exampleOn(walk, ['s', 'high?', 'yes'])?.input, 'a high one')
    assert.equal(exampleOn(walk, ['s', 'high?']), null)
  })

  it('shows the example for the way in, else the outcome’s own', () => {
    const view = viewOf(FIXTURE_DECISION)
    const walk = walkOf(view)
    const on = (...walked: string[]) => exampleOn(walk, walked)?.input
    const kept = ['score', 'a cached answer applies?', 'any evidence kept?']
    assert.equal(on(...kept, 'no_match'), 'Can I bring my dog to the gym?')
    assert.equal(on(...kept, 'answerability', 'no_match'), 'Is there a sauna in the east building?')
    assert.equal(on('score', 'a cached answer applies?', 'exact'), 'When does the pool close?')
  })

  it('prints each question with its options, and each outcome with its example', () => {
    const text = renderText(viewOf(written(walking(ZERO_SHA))))
    for (const expected of [
      'Walkthrough · 1 step · 1 question · 2 outcomes, walked one step at a time',
      'Table · tables/t.yaml · pinned beside the step',
      'a | 0 – 1 | <verdict>',
      'b | — | <verdict>',
      'Step 1 of 1  s  It scores each one\n',
      'writes a.score',
      '▸ continue  → high?',
      'Question  high?  → opens [q]',
      '▸ high · score ≥ 0.5  → yes',
      'means: It is high.',
      'pins a.score ≥ 0.5, route yes',
      'Outcome  yes',
      'for example: “a high one”',
    ])
      assert.ok(text.includes(expected), `${expected}\n---\n${text}`)
    // A label that opens a claim prints that claim's line under its heading.
    assert.match(text, /Question {2}high\? {2}→ opens \[q\]\n {2,}A threshold\.\n/)
  })

  it('reads back from a page built before walkthroughs, with no tables', () => {
    const embedded = readEmbedded({ record: minimalRecord(ZERO_SHA), hunks: [] })
    assert.ok(embedded !== null)
    assert.deepEqual(embedded.tables, {})
  })
})

/** Each item's promise after the one before it: the page is one, so its clicks take turns. */
const inTurn = <T>(items: readonly T[], f: (item: T) => Promise<unknown>): Promise<unknown[]> =>
  items.reduce<Promise<unknown[]>>(
    (done, item) => done.then(async (out) => [...out, await f(item)]),
    Promise.resolve([]),
  )

const browser = await launch().catch(() => null)
const skip = browser === null ? 'no browser launches: npx playwright install chromium' : false
after(async () => {
  await browser?.close()
})

/** The decision fixture built against the repository its commit is in, and what it embeds. */
function builtDecision(): { html: string; embedded: Embedded } {
  const html = path.join(tmpDir('walk-page'), 'page.html')
  const log = mock.method(console, 'log', () => undefined)
  try {
    const repo = fixtureHistory()
    return { html, embedded: buildPage({ record: FIXTURE_DECISION, repo, out: html }) }
  } finally {
    log.mock.restore()
  }
}

describe('the walkthrough on the page', () => {
  it(
    'walks to every outcome and its example, and changes a pick from the line and the trail',
    { skip },
    async () => {
      if (browser === null) throw new Error('unreachable: the test is skipped')
      const tab = await browser.newPage({ viewport: { width: 1440, height: 900 } })
      try {
        await tab.goto(pathToFileURL(builtDecision().html).href)
        const figure = tab.locator('[data-walk]')
        await figure.waitFor()
        const onStep = async () => figure.locator('[data-walk-step]').getAttribute('data-walk-step')
        const pick = async (to: string) => figure.locator(`[data-option="${to}"]`).click()
        const cell = async (key: string) => figure.locator(`[data-cell="${key}"]`).innerText()
        assert.equal(await onStep(), 'score')
        assert.equal(await cell('answer 1.applicability'), '0 – 1')

        await pick('a cached answer applies?')
        await pick('exact')
        assert.equal(await onStep(), 'exact')
        assert.match(
          await figure.locator('[data-example]').innerText(),
          /When does the pool close\?/,
        )
        assert.equal(await cell('answer 1.applicability'), '≥ 0.45')
        assert.match(
          await figure.locator('[data-last-pick]').innerText(),
          /after\s+a cached answer applies\?\s+→\s+applies/,
        )

        // The pick on the line goes back to its question, which forgets the pick.
        await figure.locator('[data-last-pick] button').click()
        assert.equal(await onStep(), 'a cached answer applies?')
        assert.equal(await cell('answer 1.applicability'), '0 – 1')

        const routes: [string[], RegExp][] = [
          [['any evidence kept?', 'no_match'], /bring my dog/],
          [['any evidence kept?', 'answerability', 'near'], /pool hours on weekends/],
          [['any evidence kept?', 'answerability', 'insufficient'], /Labor Day/],
          [['any evidence kept?', 'answerability', 'no_match'], /sauna/],
        ]
        // Each walk waits on the one before, since they share the page.
        await inTurn(routes, async ([route, example]) => {
          await figure.locator('[data-trail-step="a cached answer applies?"]').click()
          await inTurn(route, pick)
          assert.equal(await onStep(), route.at(-1))
          assert.match(await figure.locator('[data-example]').innerText(), example)
        })
        assert.equal(await cell('route'), 'no_match')
        // The trail goes back to any step passed; the start forgets every pick.
        await figure.locator('[data-trail-step="score"]').click()
        assert.equal(await onStep(), 'score')
        assert.equal(await figure.locator('[data-trail-step]').count(), 1)
      } finally {
        await tab.close()
      }
    },
  )

  it(
    'stacks on a phone: the table under the step, the cards one under another',
    { skip },
    async () => {
      if (browser === null) throw new Error('unreachable: the test is skipped')
      const tab = await browser.newPage({ viewport: { width: 390, height: 844 } })
      try {
        await tab.goto(pathToFileURL(builtDecision().html).href)
        const figure = tab.locator('[data-walk]')
        await figure.waitFor()
        await figure.locator('[data-option="a cached answer applies?"]').click()
        const box = async (sel: string) => {
          const b = await figure.locator(sel).first().boundingBox()
          assert.ok(b !== null, sel)
          return b
        }
        const first = await box('[data-option="exact"]')
        const second = await box('[data-option="any evidence kept?"]')
        assert.equal(first.x, second.x)
        assert.ok(second.y > first.y + first.height - 1)
        const step = await box('[data-walk-step]')
        const table = await box('[data-typed-table]')
        assert.ok(table.y >= step.y + step.height - 1)
      } finally {
        await tab.close()
      }
    },
  )

  it('is shot by the audit at each outcome, by the first way there', { skip }, async () => {
    const { html, embedded } = builtDecision()
    const view = buildView(
      embedded.record,
      embedded.hunks,
      embedded.payloads,
      embedded.files,
      embedded,
    )
    const report = await auditPage(html, view, tmpDir('walk-audit'))
    assert.deepEqual(
      report.shots.filter((s) => s.type === 'walkthrough').map((s) => s.state),
      [null, 'walk to exact', 'walk to no_match', 'walk to near', 'walk to insufficient'],
    )
    assert.deepEqual(report.defects, [])
  })
})
