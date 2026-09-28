import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { after as afterAll, before, describe, it, mock } from 'node:test'
import { pathToFileURL } from 'node:url'
import type { Page as Tab } from 'playwright'
import { DESK } from '../src/audit/audit.ts'
import { launch } from '../src/audit/launch.ts'
import { buildPage } from '../src/cli/build.ts'
import { hunksOf } from '../src/git/hunks.ts'
import { PKG_ROOT } from '../src/lib/paths.ts'
import { FIXTURE_INVENTED, fixtureRepo, minimalRecord, tmpDir, writeRecord } from './support.ts'

const browser = await launch().catch(() => null)
const skip = browser === null ? 'no browser launches: npx playwright install chromium' : false
afterAll(async () => {
  await browser?.close()
})

/** Builds a record quietly into a fresh folder, and returns the page's address. */
function built(record: string, repo: string): string {
  const html = path.join(tmpDir('glossary-page'), 'page.html')
  const log = mock.method(console, 'log', () => undefined)
  try {
    buildPage({ record, repo, out: html })
  } finally {
    log.mock.restore()
  }
  return pathToFileURL(html).href
}

async function opened(
  url: string,
  viewport: { width: number; height: number },
  f: (tab: Tab) => Promise<void>,
) {
  if (browser === null) throw new Error('unreachable: the test is skipped')
  const tab = await browser.newPage({ viewport })
  try {
    await tab.goto(url)
    await f(tab)
  } finally {
    await tab.close()
  }
}

const hash = (tab: Tab): string => new URL(tab.url()).hash

describe('the glossary, on the built page', { skip }, () => {
  let url = ''
  before(() => {
    url = built(FIXTURE_INVENTED, PKG_ROOT)
  })

  it('marks every occurrence in prose, and none in code, stations or hop labels', async () => {
    await opened(url, DESK, async (tab) => {
      await tab.locator('[data-page="orkestra-ts-91"]').waitFor()
      // The title, the header's boxes and the rows' words are all prose.
      assert.equal(await tab.locator('h1 [data-term="0"]').innerText(), 'envelope')
      assert.ok((await tab.locator('[data-row="route"] [data-term]').count()) >= 2)
      // `TurnFinished` is marked as a whole code span, in the leaf shown in place.
      await tab.locator('[data-row="stored"] > button').click()
      assert.equal(
        await tab.locator('[data-shown] [data-term="3"] > code').innerText(),
        'TurnFinished',
      )
      // Eight pages are too few for the outline to stand, so it is the INDEX menu at desk too.
      assert.equal(await tab.locator('[data-outline-root]').count(), 0)
      await tab.locator('[data-index] > button').click()
      // The outline lists both auto-pages after the tree.
      assert.equal(await tab.locator('[data-outline-auto="glossary"]').innerText(), 'GLOSSARY 4')
      assert.equal(await tab.locator('[data-outline-auto="files"]').count(), 1)

      await tab.evaluate('location.hash = "route"')
      await tab.locator('[data-page="route"] [data-map]').waitFor()
      assert.ok((await tab.locator('[data-page="route"] [data-term]').count()) > 0)
      await tab.locator('[data-index] > button').click()
      const unmarked = ['[data-station]', '[data-hop-label]', 'pre', '[data-index]']
      const counts = await Promise.all(
        unmarked.map((where) => tab.locator(`${where} [data-term]`).count()),
      )
      assert.deepEqual(counts, [0, 0, 0, 0])
    })
  })

  it('shows a term’s card on hover, and goes to its entry from the card or a click', async () => {
    await opened(url, DESK, async (tab) => {
      const mark = tab.locator('h1 [data-term="0"]')
      await mark.hover()
      const card = tab.locator('[data-term-card]')
      await card.waitFor()
      assert.match(await card.innerText(), /^envelope\nalso envelopes\n+The fenced block/)
      await card.getByRole('button', { name: 'Glossary' }).click()
      await tab.locator('[data-page="glossary"]').waitFor()
      assert.equal(hash(tab), '#glossary')
      assert.equal(await tab.locator('[data-entry="0"][aria-current="true"]').count(), 1)
      await tab.locator('[data-index] > button').click()
      assert.equal(
        await tab.locator('[data-outline-auto="glossary"][aria-current="page"]').count(),
        1,
      )
      // Back, then a click on a mark inside a row: the entry opens, not the row's page.
      await tab.goBack()
      await tab.locator('[data-page="orkestra-ts-91"]').waitFor()
      await tab.locator('[data-row="readers"] [data-term="2"]').first().click()
      await tab.locator('[data-page="glossary"]').waitFor()
      assert.equal(await tab.locator('[data-entry="2"][aria-current="true"]').count(), 1)
      // An entry's `used in` opens a claim; a leaf's, the page its row is on, lit.
      await tab.locator('[data-entry="2"] button', { hasText: /^readers\.hold$/ }).click()
      await tab.locator('[data-page="readers"]').waitFor()
      assert.equal(hash(tab), '#readers.hold')
      // Reached from the outline, the glossary lights no entry.
      await tab.locator('[data-index] > button').click()
      await tab.locator('[data-outline-auto="glossary"]').click()
      await tab.locator('[data-page="glossary"]').waitFor()
      assert.equal(await tab.locator('[data-entry][aria-current]').count(), 0)
    })
  })

  it('shows the card on a tap on a phone, and stays on the page', async () => {
    await opened(url, { width: 390, height: 844 }, async (tab) => {
      await tab.locator('[data-page="orkestra-ts-91"]').waitFor()
      await tab.locator('h1 [data-term="0"]').click()
      await tab.locator('[data-term-card]').waitFor()
      assert.equal(hash(tab), '')
      // A tap anywhere else puts it away.
      await tab.mouse.click(4, 800)
      await tab.locator('[data-term-card]').waitFor({ state: 'detached' })
    })
  })
})

describe('the header, on the built page', { skip }, () => {
  it('marks a term in each of its boxes', async () => {
    const { repo, commit } = fixtureRepo()
    const folder = writeRecord(tmpDir('header-record'), {
      ...minimalRecord(commit),
      motivation: 'The widget was slow.',
      before: 'Each widget was built twice.',
      after: 'Each widget is built once.',
    })
    fs.writeFileSync(
      path.join(folder, 'glossary.yaml'),
      '- term: widget\n  definition: A thing the page draws.\n',
    )
    await opened(built(folder, repo), DESK, async (tab) => {
      await tab.locator('[data-header]').waitFor()
      const marked = await Promise.all(
        ['why', 'before', 'after'].map((box) =>
          tab.locator(`[data-header-box="${box}"] [data-term="0"]`).count(),
        ),
      )
      assert.deepEqual(marked, [1, 1, 1])
    })
  })
})

describe('the files page, on the built page', { skip }, () => {
  it('lists every file the commit changed, tags each with its claims, and a tag opens its claim', async () => {
    const { repo, commit } = fixtureRepo()
    const folder = writeRecord(tmpDir('files-record'), minimalRecord(commit))
    const url = built(folder, repo)
    const changed = new Set(hunksOf(repo, commit).hunks.map((h) => h.file))
    await opened(`${url}#files`, DESK, async (tab) => {
      await tab.locator('[data-page="files"]').waitFor()
      const files = tab.locator('[data-file]')
      const paths = await Promise.all(
        Array.from({ length: await files.count() }, (_, i) =>
          files.nth(i).getAttribute('data-file'),
        ),
      )
      assert.deepEqual(new Set(paths), changed)
      assert.equal(paths.length, changed.size)
      assert.equal(await tab.locator('[data-file="gone.txt"] [data-file-claim]').count(), 0)
      await tab.locator('[data-index] > button').click()
      assert.equal(await tab.locator('[data-outline-auto="files"]').innerText(), 'FILES 4')
      await tab.locator('[data-index] > button').click()
      await tab.locator('[data-file="a.txt"] [data-file-claim="two.a"]').click()
      await tab.locator('[data-page="two.a"]').waitFor()
      assert.equal(hash(tab), '#two.a')
      // Back returns to the files page, and a reload stays on it.
      await tab.goBack()
      await tab.locator('[data-page="files"]').waitFor()
      await tab.reload()
      await tab.locator('[data-page="files"]').waitFor()
    })
  })
})
