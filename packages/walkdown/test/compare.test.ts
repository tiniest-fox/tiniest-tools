import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { after as afterAll, describe, it, mock } from 'node:test'
import { DESK } from '../src/audit/audit.ts'
import { launch } from '../src/audit/launch.ts'
import { buildPage } from '../src/cli/build.ts'
import { checkRecord } from '../src/cli/check.ts'
import { PKG_ROOT } from '../src/lib/paths.ts'
import { formatProblem } from '../src/record/problems.ts'
import type { CompareView, View } from '../src/view/model.ts'
import { buildView } from '../src/view/model.ts'
import { renderText } from '../src/view/text.ts'
import type { LooseRecord } from './support.ts'
import { FIXTURE_COMPARE, page, tmpDir, writeRecord, ZERO_SHA } from './support.ts'

/*
 * The compare figure: two peers, a decision against three set aside, one against one, and
 * three peers, in the fixture; what `check` refuses, in records written here.
 */

function viewOf(folder: string): View {
  const checked = checkRecord(folder)
  assert.ok(checked.ok, checked.problems.map(formatProblem).join('\n'))
  return buildView(checked.record, null, Object.fromEntries(checked.payloads))
}

function compareOf(view: View, id: string): CompareView {
  const block = page(view, id).body.find((b) => b.kind === 'compare')
  assert.ok(block?.kind === 'compare', `${id} has no comparison`)
  return block.compare
}

function problemsOf(body: string): string[] {
  const record: LooseRecord = {
    id: 'one',
    walkdown: 1,
    slug: 'one',
    head: ZERO_SHA,
    motivation: 'm',
    title: 't',
    line: 'l',
    body: [body],
    claims: [{ id: 'a', title: 'A', code: ['src/a.ts:1-2'] }],
  }
  return checkRecord(writeRecord(tmpDir('compare'), record)).problems.map(formatProblem)
}

const fence = (yaml: string): string => `\`\`\`yaml compare\n${yaml}\n\`\`\``

describe('the compare fixture', () => {
  it('checks clean, and reads as its golden', () => {
    const golden = path.join(PKG_ROOT, 'test', 'read', 'compare.txt')
    assert.equal(renderText(viewOf(FIXTURE_COMPARE)), fs.readFileSync(golden, 'utf8'))
  })

  it('stands the chosen option on the left, whatever order it is written in', () => {
    const split = compareOf(viewOf(FIXTURE_COMPARE), 'd.split')
    assert.equal(split.left, 'Rule hides, code flags')
    assert.deepEqual(
      split.others.map((o) => o.name),
      ['All in SourceTransforms', 'All hardcoded', 'A rule per podcast source'],
    )
    assert.deepEqual(
      split.rows.map((r) => r.others.filter((a) => a.fails).map((a) => a.option)),
      [['All in SourceTransforms'], ['All hardcoded'], ['A rule per podcast source']],
    )
  })

  it('gives lenses only where more than one option faces the left, all of them first', () => {
    const view = viewOf(FIXTURE_COMPARE)
    assert.deepEqual(compareOf(view, 'compare').lenses, [])
    assert.deepEqual(compareOf(view, 'd.one').lenses, [])
    assert.deepEqual(compareOf(view, 'd.split').lenses, [
      'all three',
      'All in SourceTransforms',
      'All hardcoded',
      'A rule per podcast source',
    ])
    assert.deepEqual(compareOf(view, 'peers.three').lenses, ['both', 'Sitemap', 'Upload'])
  })
})

describe('check, on a comparison', () => {
  it('refuses a row short of a cell, and a name used twice', () => {
    const body = fence(
      [
        'options: [{ name: A }, { name: A }]',
        'aspects:',
        '  - { name: X, cells: [{ verdict: x }, { verdict: y }, { verdict: z }] }',
        '  - { name: Y, cells: [{ verdict: x }, { verdict: y }] }',
        'shared: [{ name: X, explanation: d }]',
      ].join('\n'),
    )
    assert.deepEqual(problemsOf(body), [
      'index.md:13  options[1].name: "A" is already an option of this figure',
      'index.md:15  aspects[0].cells: 3 cells for 2 options: write one answer per option, in the order the options are written',
      'index.md:17  shared[0].name: "X" is already an aspect of this figure',
    ])
  })

  it('keeps fails, because and cost to a decision, and fails to an aspect', () => {
    const peers = fence(
      [
        'options: [{ name: A, because: b }, { name: B }]',
        'aspects: [{ name: X, cells: [{ verdict: x }, { verdict: y }] }]',
        'cost: c',
      ].join('\n'),
    )
    const decision = fence(
      [
        'options: [{ name: A, chosen: true, fails: X }, { name: B, chosen: true }, { name: C, fails: Z }]',
        'aspects: [{ name: X, cells: [{ verdict: x }, { verdict: y }, { verdict: z }] }]',
      ].join('\n'),
    )
    assert.deepEqual(problemsOf(peers), [
      'index.md:13  options[0].because: only an option set aside has `because`, and this figure compares peers: mark the option picked `chosen: true`, or leave this out',
      'index.md:15  cost: a cost is the chosen option’s, and this figure compares peers: mark the option picked `chosen: true`, or leave `cost` out',
    ])
    assert.deepEqual(problemsOf(decision), [
      'index.md:13  options[1].chosen: a decision has one chosen option',
      'index.md:13  options[0].fails: the chosen option was not set aside: leave `fails` out',
      'index.md:13  options[2].fails: "Z" is not an aspect of this figure: name one of "X"',
    ])
  })
})

const browser = await launch().catch(() => null)
const skip = browser === null ? 'no browser launches: npx playwright install chromium' : false
afterAll(async () => {
  await browser?.close()
})

describe('the compare figure on the built page', { skip }, () => {
  it('opens on every option set aside, and a lens faces one with why it lost', async () => {
    if (browser === null) throw new Error('unreachable: the test is skipped')
    const html = path.join(tmpDir('compare-page'), 'page.html')
    const log = mock.method(console, 'log', () => undefined)
    try {
      buildPage({ record: FIXTURE_COMPARE, repo: path.resolve(PKG_ROOT, '..', '..'), out: html })
    } finally {
      log.mock.restore()
    }
    const tab = await browser.newPage({ viewport: DESK })
    try {
      await tab.goto(`${pathToFileURL(html).href}#d.split`)
      const figure = tab.locator('[data-figure="compare"]')
      await figure.waitFor()
      const issue = figure.locator('[data-aspect="Can raise the issue"]')
      assert.equal(await issue.locator('[data-mark]').count(), 4)
      assert.equal(await figure.locator('[data-fails]').count(), 3)
      assert.equal(await figure.getByText('Set aside because').count(), 0)

      await figure.locator('[data-lenses] button', { hasText: 'All hardcoded' }).click()
      assert.equal(
        await figure.locator('[data-facing]').getAttribute('data-facing'),
        'All hardcoded',
      )
      assert.equal(await issue.locator('[data-mark]').count(), 2)
      assert.equal(await figure.locator('[data-fails]').count(), 1)
      assert.equal(await figure.getByText('Set aside because').count(), 1)
    } finally {
      await tab.close()
    }
  })
})
