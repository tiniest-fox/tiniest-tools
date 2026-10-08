import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { after as afterAll, describe, it, mock } from 'node:test'
import { DESK, PHONE } from '../src/audit/audit.ts'
import { launch } from '../src/audit/launch.ts'
import { buildPage } from '../src/cli/build.ts'
import { checkRecord } from '../src/cli/check.ts'
import { PKG_ROOT } from '../src/lib/paths.ts'
import { formatProblem } from '../src/record/problems.ts'
import type { AtlasView, View } from '../src/view/model.ts'
import { buildView, rowsHeading } from '../src/view/model.ts'
import { renderText } from '../src/view/text.ts'
import type { LooseRecord } from './support.ts'
import { FIXTURE_ATLAS, page, tmpDir, writeRecord, ZERO_SHA } from './support.ts'

/*
 * The atlas: six entries of walkdown's first commit under three groups, one a leaf and one
 * with no excerpt, in the fixture; what `check` refuses, in records written here.
 */

function viewOf(folder: string): View {
  const checked = checkRecord(folder)
  assert.ok(checked.ok, checked.problems.map(formatProblem).join('\n'))
  return buildView(checked.record, null, Object.fromEntries(checked.payloads))
}

function atlasOf(view: View, id: string): AtlasView {
  const block = page(view, id).body.find((b) => b.kind === 'atlas')
  assert.ok(block?.kind === 'atlas', `${id} has no atlas`)
  return block.atlas
}

function problemsOf(body: string, claims = ['a', 'b', 'c']): string[] {
  const record: LooseRecord = {
    id: 'one',
    walkdown: 1,
    slug: 'one',
    head: ZERO_SHA,
    motivation: 'm',
    title: 't',
    line: 'l',
    body: [body],
    claims: claims.map((id) => ({ id, title: id.toUpperCase(), code: ['src/a.ts:1-2'] })),
  }
  return checkRecord(writeRecord(tmpDir('atlas'), record)).problems.map(formatProblem)
}

const fence = (yaml: string): string => `\`\`\`yaml atlas\n${yaml}\n\`\`\``

describe('the atlas fixture', () => {
  it('checks clean, and reads as its golden', () => {
    const golden = path.join(PKG_ROOT, 'test', 'read', 'atlas.txt')
    assert.equal(renderText(viewOf(FIXTURE_ATLAS)), fs.readFileSync(golden, 'utf8'))
  })

  it('draws its entries once, in the atlas, and the claim outside it as a row', () => {
    const view = viewOf(FIXTURE_ATLAS)
    const walk = page(view, 'walk')
    assert.deepEqual(walk.rows, [])
    assert.deepEqual(
      atlasOf(view, 'walk').entries.map((e) => e.row.id),
      ['schema', 'check', 'coverage', 'model', 'hunks', 'init'],
    )
    // Each entry with a page is a page, in the atlas's order; the leaf has none.
    assert.equal(walk.next?.page, 'fixture')
    assert.equal(page(view, 'schema').next?.page, 'check')
    assert.equal(page(view, 'model').next?.page, 'hunks')
    assert.equal(page(view, 'hunks').next, null)
    assert.ok(!view.pages.some((p) => p.id === 'init'))
    assert.equal(rowsHeading(page(view, 'atlas')), 'Claims')
  })

  it('gives each entry its values in the attributes’ order, its paragraph and its files', () => {
    const atlas = atlasOf(viewOf(FIXTURE_ATLAS), 'walk')
    const entry = (id: string) => {
      const found = atlas.entries.find((e) => e.row.id === id)
      assert.ok(found !== undefined, `no entry ${id}`)
      return found
    }
    assert.deepEqual(atlas.attributes, ['Lives in', 'Reads', 'Prints'])
    assert.deepEqual(
      entry('coverage').values.map((v) => v.value),
      ['`src/record/coverage.ts`', "the record and the commit's hunks", null],
    )
    assert.equal(
      entry('schema').about,
      'The schema names only what the page draws, so a field it does not name is refused by its name. Every description is written for the agent authoring a record.',
    )
    assert.deepEqual(entry('model').files, [
      'packages/walkdown/src/view/model.ts',
      'packages/walkdown/src/view/text.ts',
    ])
    assert.equal(entry('model').excerpt?.ref, 'packages/walkdown/src/view/model.ts:45-55')
    assert.equal(entry('init').row.opens, null)
    assert.equal(entry('init').excerpt, null)
  })

  it('leads its claim’s row preview with the atlas', () => {
    const top = page(viewOf(FIXTURE_ATLAS), 'atlas')
    assert.deepEqual(
      top.rows.find((r) => r.id === 'walk')?.preview.map((p) => p.type),
      ['atlas'],
    )
  })
})

describe('check, on an atlas', () => {
  it('refuses an entry that is no supporting claim, one named twice, and one in a flow', () => {
    const atlas = fence('entries: [{ claim: a }, { claim: a }, { claim: z }, { claim: b }]')
    const flow = '```yaml flow\nsteps: [b, c]\n```'
    assert.deepEqual(problemsOf(`${atlas}\n\n${flow}`), [
      'index.md:15  entries[1].claim: "a" is already an entry',
      'index.md:15  entries[2].claim: "z" is not one of this claim\'s supporting claims',
      'index.md:15  entries[3].claim: "b" is already in this claim\'s flow',
    ])
  })

  it('refuses groups on some entries only, a group split apart, and a value with no attribute', () => {
    const body = fence(
      [
        'attributes: [Runs, Runs]',
        'entries:',
        '  - { claim: a, group: G, values: { Runs: r, Owner: o } }',
        '  - { claim: b, group: H }',
        '  - { claim: c, group: G }',
      ].join('\n'),
    )
    const some = fence('entries: [{ claim: a, group: G }, { claim: b }]')
    assert.deepEqual(problemsOf(body), [
      'index.md:15  attributes[1]: "Runs" is already an attribute of this atlas',
      'index.md:19  entries[2].group: the entries of group "G" are not written together: move this one up to the others',
      'index.md:17  entries[0].values.Owner: "Owner" is not an attribute of this atlas: name one of "Runs"',
    ])
    assert.deepEqual(problemsOf(some), [
      'index.md:15  entries[1]: some entries of this atlas name a `group` and this one does not: name one on every entry, or on none',
    ])
  })

  it('names a field the format does not have', () => {
    const body = fence('entries: [{ claim: a, about: x }, { claim: b }]')
    assert.ok(
      problemsOf(body).some((p) => p.includes('about: not a field here')),
      problemsOf(body).join('\n'),
    )
  })
})

const browser = await launch().catch(() => null)
const skip = browser === null ? 'no browser launches: npx playwright install chromium' : false
afterAll(async () => {
  await browser?.close()
})

describe('the atlas on the built page', { skip }, () => {
  it('swaps the card without moving the page, and turns the rail to chips on a phone', async () => {
    if (browser === null) throw new Error('unreachable: the test is skipped')
    const html = path.join(tmpDir('atlas-page'), 'page.html')
    const log = mock.method(console, 'log', () => undefined)
    try {
      buildPage({ record: FIXTURE_ATLAS, repo: path.resolve(PKG_ROOT, '..', '..'), out: html })
    } finally {
      log.mock.restore()
    }
    const tab = await browser.newPage({ viewport: DESK })
    try {
      await tab.goto(`${pathToFileURL(html).href}#walk`)
      const figure = tab.locator('[data-figure="atlas"]')
      await figure.waitFor()
      const card = figure.locator('[data-atlas-card]')
      assert.equal(await card.getAttribute('data-atlas-card'), 'schema')
      const tall = (await card.boundingBox())?.height
      await figure.locator('[data-entry="init"]').click()
      assert.equal(await card.getAttribute('data-atlas-card'), 'init')
      assert.equal((await card.boundingBox())?.height, tall)
      assert.equal(await figure.locator('[data-opens]:visible').count(), 0)

      await figure.locator('[data-entry="model"]').click()
      await figure.locator('[data-opens="model"]').click()
      await tab.locator('main [data-page="model"]').waitFor()

      await tab.setViewportSize(PHONE)
      await tab.goto(`${pathToFileURL(html).href}#walk`)
      await figure.waitFor()
      assert.equal(await figure.locator('[data-entry]:visible').count(), 0)
      await figure.locator('[data-chip="hunks"]').click()
      assert.equal(await card.getAttribute('data-atlas-card'), 'hunks')
      const over = await tab.evaluate(
        'document.documentElement.scrollWidth - document.documentElement.clientWidth',
      )
      assert.equal(over, 0)
    } finally {
      await tab.close()
    }
  })
})
