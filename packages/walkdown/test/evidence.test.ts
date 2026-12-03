import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { after as afterAll, describe, it, mock } from 'node:test'
import { DESK } from '../src/audit/audit.ts'
import { launch } from '../src/audit/launch.ts'
import { buildPage } from '../src/cli/build.ts'
import { checkRecord } from '../src/cli/check.ts'
import { textSyntaxOf } from '../src/html/syntax.ts'
import { PKG_ROOT } from '../src/lib/paths.ts'
import { parseCsv } from '../src/record/csv.ts'
import { formatProblem } from '../src/record/problems.ts'
import { diffRows } from '../src/record/texts.ts'
import type { BodyBlock, View } from '../src/view/model.ts'
import { buildView } from '../src/view/model.ts'
import { renderText } from '../src/view/text.ts'
import type { LooseRecord } from './support.ts'
import {
  FIXTURE_EVIDENCE,
  fixtureHistory,
  page,
  tmpDir,
  topPage,
  writeRecord,
  ZERO_SHA,
} from './support.ts'

/*
 * The evidence figures: an annotated excerpt and its diff form, cases, a sketch, and tables
 * read from a data file with the charts drawn into them. The fixture exercises each; the
 * records written here exercise what `check` refuses.
 */

function viewOf(folder: string): View {
  const checked = checkRecord(folder)
  assert.ok(checked.ok, checked.problems.map(formatProblem).join('\n'))
  return buildView(checked.record, null, Object.fromEntries(checked.payloads), undefined, {
    tables: Object.fromEntries(checked.tables),
    data: Object.fromEntries(checked.data),
  })
}

/** The first block of a page's body that is not markdown. */
const figureOf = (view: View, id: string): BodyBlock | undefined =>
  page(view, id).body.find((b) => b.kind !== 'markdown')

/** A snapshot whose root holds `body` and whose one supporting claim is `a`, plus `claims`. */
function snapshot(body: string[], claims: LooseRecord['claims'] = []): LooseRecord {
  return {
    id: 'one',
    walkdown: 1,
    slug: 'one',
    head: ZERO_SHA,
    motivation: 'm',
    title: 't',
    line: 'l',
    body,
    claims: [{ id: 'a', title: 'A', code: ['src/a.ts:1-2'] }, ...claims],
  }
}

/** The problems `check` names for a record, as it prints them, `file:line  message`. */
function problemsOf(record: LooseRecord, files: Record<string, string> = {}): string[] {
  const dir = tmpDir('evidence')
  const folder = writeRecord(dir, record)
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(folder, name)), { recursive: true })
    fs.writeFileSync(path.join(folder, name), text)
  }
  return checkRecord(folder).problems.map(formatProblem)
}

const fence = (type: string, yaml: string): string => `\`\`\`yaml ${type}\n${yaml}\n\`\`\``

describe('the evidence fixture', () => {
  it('checks clean, and reads as its golden', () => {
    const golden = path.join(PKG_ROOT, 'test', 'read', 'evidence.txt')
    assert.equal(renderText(viewOf(FIXTURE_EVIDENCE)), fs.readFileSync(golden, 'utf8'))
  })

  it('draws annotation claims beside their lines, never again as rows', () => {
    const view = viewOf(FIXTURE_EVIDENCE)
    assert.deepEqual(
      topPage(view).rows.map((r) => r.id),
      ['plan', 'criteria', 'cached', 'config', 'timings', 'sentry', 'picking'],
    )
    const sketch = figureOf(view, 'evidence')
    assert.ok(sketch?.kind === 'sketch')
    assert.deepEqual(
      sketch.block.annotations.map((a) => [a.tag, a.row.id]),
      [
        ['L1–4', 'group.tasks'],
        ['L5–8', 'group.run'],
        ['L9–13', 'group.decide'],
      ],
    )
    assert.deepEqual(sketch.links[2], [
      'packages/walkdown/src/cli/check.ts:20-30',
      'packages/walkdown/src/cli/read.ts',
    ])
    assert.deepEqual(page(view, 'cached').rows, [])
  })

  it('reads a data file as numbers flush right, padded to their column’s decimals', () => {
    const table = figureOf(viewOf(FIXTURE_EVIDENCE), 'timings')
    assert.ok(table?.kind === 'data')
    const data = table.data
    assert.deepEqual(
      data.columns.map((c) => c.numeric),
      [false, true, true, false],
    )
    assert.deepEqual(
      data.rows.map((r) => r[2]),
      ['241.0', '318.0', '274.0', '1.4'],
    )
    assert.deepEqual(data.chart, { kind: 'bar', series: [1, 2], scale: 'log' })
  })
})

describe('an excerpt’s diff', () => {
  it('puts removed lines before the added lines that take their place, matching whole lines', () => {
    assert.deepEqual(
      diffRows('a\nb\nc\n', 'a\nB\nc\nd\n').map((r) => `${r.kind[0]} ${r.text}`),
      ['c a', 'r b', 'a B', 'c c', 'a d'],
    )
  })
})

describe('a CSV', () => {
  it('reads quoted cells, with their commas, quotes and line breaks', () => {
    const parsed = parseCsv('a,b\n"x, y","say ""hi""\nthere"\r\n1,2\n')
    assert.ok(parsed.ok)
    assert.deepEqual(parsed.table.rows, [
      ['x, y', 'say "hi"\nthere'],
      ['1', '2'],
    ])
  })

  it('names the line a ragged row starts on', () => {
    assert.deepEqual(parseCsv('a,b\n1,2\n"3\n",4,5\n'), {
      ok: false,
      line: 3,
      why: 'this row has 3 cells, and the headings 2',
    })
  })
})

describe('check, on the evidence figures', () => {
  it('refuses an excerpt with both forms, or whitespace shown under a lang', () => {
    const both = fence('excerpt', 'src: captured\nwhere: w\ntext: x\nbefore: y\nafter: z')
    const shown = fence('excerpt', 'src: captured\nwhere: w\ntext: x\nlang: sql\nwhitespace: shown')
    const half = fence('excerpt', 'src: captured\nwhere: w\nbefore: y')
    assert.deepEqual(problemsOf(snapshot([both, shown, half])), [
      'index.md:15  text: an excerpt is one `text`, or a `before` and an `after` drawn as a diff, never both',
      'index.md:25  whitespace: whitespace is shown on one plain text, and this excerpt has a `lang`: for two texts with their whitespace shown, use `before-after`',
      'index.md:28  an excerpt with a `before` has an `after` too: the two are drawn as one diff',
    ])
  })

  it('refuses a language shiki does not know, and annotations past the text', () => {
    const excerpt = fence(
      'excerpt',
      'src: captured\nwhere: w\nlang: klingon\ntext: "one\\ntwo"\nannotations: [{ lines: 2-3, claim: b }]',
    )
    assert.deepEqual(problemsOf(snapshot([excerpt], [{ id: 'b', title: 'B' }])), [
      'index.md:18  annotations[0].lines: the text draws 2 lines; 2-3 is outside them',
      'index.md:16  lang: "klingon" is not a language shiki knows: name it as shiki does, `sql`, `json`, `ruby`, or leave `lang` out for plain text',
    ])
  })

  it('still checks a sketch written to the textbook convention, and colours it as pseudo', () => {
    const text = 'for each k in kinds\n    tasks ← tasks + judge(k)\nif `A::B` misses then raise'
    const sketch = fence(
      'sketch',
      `outlines: o\ntext: |\n  ${text.replaceAll('\n', '\n  ')}\nannotations: [{ lines: 1-3, claim: a }]`,
    )
    const record = snapshot([sketch])
    assert.deepEqual(problemsOf(record), [])
    const checked = checkRecord(writeRecord(tmpDir('textbook'), record))
    assert.ok(checked.ok)
    const runs = Object.values(textSyntaxOf(checked.record))
    assert.equal(runs.length, 1)
    assert.equal(runs[0]?.length, 3)
  })

  it('keeps a sketch on the top page, each group a claim with code', () => {
    const sketch = fence('sketch', 'outlines: o\ntext: x\nannotations: [{ lines: 1, claim: c }]')
    const record = snapshot(
      [fence('sketch', 'outlines: o\ntext: x\nannotations: [{ lines: 1, claim: b }]')],
      [
        { id: 'b', title: 'B' },
        { id: 'deep', title: 'D', line: 'd', body: [sketch], claims: [{ id: 'c', title: 'C' }] },
      ],
    )
    assert.deepEqual(problemsOf(record), [
      'index.md:17  annotations[0].claim: "b" has no `code`: a sketch’s group links to the real code it stands for, so give its claim the hunk ids or source references',
      'deep/index.md:8  a sketch outlines the whole change, so it goes in the root index.md’s body, not a supporting claim’s',
      'deep/index.md:11  annotations[0].claim: "c" has no `code`: a sketch’s group links to the real code it stands for, so give its claim the hunk ids or source references',
    ])
  })

  it('refuses cases of one name', () => {
    const cases = fence(
      'cases',
      'cases:\n  - { name: hit, blocks: [{ src: captured, where: w, text: x }] }\n  - { name: hit, blocks: [{ src: captured, where: w, text: y }] }',
    )
    assert.deepEqual(problemsOf(snapshot([cases])), [
      'index.md:15  cases[1].name: "hit" is already a case of this figure',
    ])
  })

  it('holds a data table to its note, and its chart to the file’s numeric columns', () => {
    const csv = 'name,count,when\nx,1,today\ny,2,today\n'
    const unnoted = fence('table', 'data: d.csv')
    const charted = fence(
      'table',
      'data: d.csv\nnote: full\nchart: { kind: line, series: [when, nope], scale: log }',
    )
    const written = fence('table', 'columns: [a]\nrows: [[b]]\nnote: n')
    assert.deepEqual(problemsOf(snapshot([unnoted, charted, written]), { 'd.csv': csv }), [
      'index.md:13  data: a table with `data` has a `note`: one line saying what the file holds, and how it was sampled if it is a sample',
      'index.md:19  chart.series[0]: "when" is not a column of numbers, so there is nothing to chart',
      'index.md:19  chart.series[1]: "nope" is not a heading of d.csv: its headings are "name", "count", "when"',
      'index.md:19  chart.scale: a line is drawn linear: `scale` is for bars',
      'index.md:25  note: only a table with `data` has a `note`',
    ])
  })

  it('refuses an empty or whitespace-only note as it refuses a missing one', () => {
    const csv = 'name,count\nx,1\n'
    const empty = fence('table', 'data: d.csv\nnote: ""')
    const blank = fence('table', 'data: d.csv\nnote: "   "')
    const message =
      'a table with `data` has a `note`: one line saying what the file holds, and how it was sampled if it is a sample'
    assert.deepEqual(problemsOf(snapshot([empty, blank]), { 'd.csv': csv }), [
      `index.md:14  note: ${message}`,
      `index.md:19  note: ${message}`,
    ])
  })

  it('names a missing data file at its field, and a ragged one at its line', () => {
    const table = fence('table', 'data: d.csv\nnote: n')
    assert.deepEqual(problemsOf(snapshot([table])), [
      'index.md:13  data: no file at d.csv (relative to this file)',
    ])
    assert.deepEqual(problemsOf(snapshot([table]), { 'd.csv': 'a,b\n1\n' }), [
      'd.csv:2  this row has 1 cells, and the headings 2',
    ])
  })
})

const browser = await launch().catch(() => null)
const skip = browser === null ? 'no browser launches: npx playwright install chromium' : false
afterAll(async () => {
  await browser?.close()
})

describe('the evidence figures on the built page', { skip }, () => {
  it('colours a text, picks a case, sets a sketch and draws a chart', async () => {
    if (browser === null) throw new Error('unreachable: the test is skipped')
    const html = path.join(tmpDir('evidence-page'), 'page.html')
    const log = mock.method(console, 'log', () => undefined)
    try {
      const repo = fixtureHistory()
      buildPage({ record: FIXTURE_EVIDENCE, repo, out: html })
    } finally {
      log.mock.restore()
    }
    const tab = await browser.newPage({ viewport: DESK })
    try {
      const url = pathToFileURL(html).href
      await tab.goto(url)
      const sketch = tab.locator('[data-pseudo] [data-text="sketch"]')
      await sketch.waitFor()
      const hued = (hue: string) => sketch.locator(`.text-syntax-${hue}`).allInnerTexts()
      assert.deepEqual((await hued('keyword')).slice(0, 3), ['each', 'in', 'if'])
      assert.deepEqual(await hued('rule'), ['parallel'])
      assert.deepEqual((await hued('call')).slice(0, 2), ['judge', 'classify'])
      assert.equal((await hued('hole')).length, 2)
      assert.equal(await tab.locator('[data-links] button').count(), 4)

      await tab.goto(`${url}#group.run`)
      const fences = tab.locator('pre')
      await fences.first().waitFor()
      assert.ok(
        (await fences.first().locator('.text-syntax-keyword').count()) > 0,
        'ts is coloured',
      )
      const pseudo = tab.locator('[data-pseudo] pre')
      // A rule's words, its punctuation plain between them.
      assert.deepEqual(await pseudo.locator('.text-syntax-rule').allInnerTexts(), [
        'parallel',
        'when',
        'error',
      ])

      await tab.goto(`${url}#plan`)
      const plan = tab.locator('[data-figure="excerpt"]')
      await plan.waitFor()
      assert.ok((await plan.locator('.text-syntax-keyword').count()) > 0, 'sql is coloured')
      assert.equal(await plan.locator('[data-annotation]').count(), 3)

      await tab.goto(`${url}#cached`)
      const cases = tab.locator('[data-figure="cases"]')
      await cases.waitFor()
      assert.equal(await cases.locator('[data-case]').getAttribute('data-case'), 'Cache hit')
      await cases.locator('[data-cases] button', { hasText: 'No match' }).click()
      assert.equal(await cases.locator('[data-case]').getAttribute('data-case'), 'No match')
      await cases.locator('[data-annotation]').first().waitFor()
      assert.equal(await cases.locator('[data-annotation]').count(), 2)

      await tab.goto(`${url}#timings`)
      const table = tab.locator('[data-figure="table"]')
      await table.waitFor()
      assert.equal(await table.locator('[data-bar]').count(), 8)
      assert.equal(await table.locator('[data-scale]').innerText(), 'log scale')
    } finally {
      await tab.close()
    }
  })
})
