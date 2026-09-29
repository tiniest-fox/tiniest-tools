import assert from 'node:assert/strict'
import path from 'node:path'
import { after as afterAll, before, describe, it, mock } from 'node:test'
import { pathToFileURL } from 'node:url'
import type { Page as Tab } from 'playwright'
import { DESK } from '../src/audit/audit.ts'
import { launch } from '../src/audit/launch.ts'
import { buildPage } from '../src/cli/build.ts'
import { PKG_ROOT } from '../src/lib/paths.ts'
import { FIXTURE_GALLERY, tmpDir } from './support.ts'

const browser = await launch().catch(() => null)
const skip = browser === null ? 'no browser launches: npx playwright install chromium' : false
afterAll(async () => {
  await browser?.close()
})

async function opened(
  url: string,
  viewport: { width: number; height: number },
  f: (tab: Tab) => Promise<void>,
) {
  if (browser === null) throw new Error('unreachable: the test is skipped')
  const tab = await browser.newPage({ viewport })
  try {
    await tab.goto(`${url}#row`)
    await tab.locator('[data-page="row"]').waitFor()
    await f(tab)
  } finally {
    await tab.close()
  }
}

/** What the full-screen view's bar says: the group and shot, then `n / m` in the group. */
const bar = async (tab: Tab): Promise<string> =>
  (await tab.locator('[data-sheet] [data-where]').innerText()).replaceAll(/\s+/g, ' ').trim()

/** Where each shot's picture starts across the window, in the order written. */
async function lefts(tab: Tab): Promise<number[]> {
  const shots = await tab.locator('[data-figure="gallery"] [data-shot]').all()
  const boxes = await Promise.all(shots.map((s) => s.boundingBox()))
  return boxes.map((b) => Math.round(b?.x ?? -1))
}

describe('a gallery, on the built page', { skip }, () => {
  let url = ''
  before(() => {
    const html = path.join(tmpDir('gallery-page'), 'page.html')
    const log = mock.method(console, 'log', () => undefined)
    try {
      buildPage({ record: FIXTURE_GALLERY, repo: PKG_ROOT, out: html })
    } finally {
      log.mock.restore()
    }
    url = pathToFileURL(html).href
  })

  it('draws each group under its heading, three across at desk width and one across on a phone', async () => {
    await opened(url, DESK, async (tab) => {
      const headings = tab.locator('[data-figure="gallery"] section > div:first-child')
      assert.equal(await headings.count(), 2)
      assert.match(await headings.nth(1).innerText(), /SCROLLING\s+3 shots/)
      const x = await lefts(tab)
      assert.equal(new Set(x.slice(2)).size, 3, 'the second group sits three across')
    })
    await opened(url, { width: 390, height: 844 }, async (tab) => {
      assert.equal(new Set(await lefts(tab)).size, 1, 'every shot sits one across')
    })
  })

  it('opens a shot full screen and pages on across groups, keeping the zoom, to the last shot', async () => {
    await opened(url, DESK, async (tab) => {
      const sheet = tab.locator('[data-sheet]')
      await tab.locator('[data-shot]').nth(1).click()
      assert.equal(await bar(tab), 'STANDING STILL · PUBLIC-FIGURES · 1440 2 / 2')
      assert.equal(
        await sheet.getByRole('button', { name: 'fit' }).getAttribute('aria-pressed'),
        'true',
      )

      await tab.keyboard.press('ArrowRight')
      assert.equal(await bar(tab), 'SCROLLING · BUSINESSES · 1440 1 / 3')
      // The strip swaps to the group the shot is in.
      assert.equal(await sheet.locator('[data-strip] button').count(), 3)
      assert.equal(await sheet.locator('[data-strip] [aria-current="true"]').count(), 1)

      // 1:1 draws one file pixel per screen pixel: 2560 wide at the desk's density of 1.
      await sheet.getByRole('button', { name: '1:1' }).click()
      const shot = sheet.locator('img[alt^="The /for/businesses logo band at 1440px"]')
      assert.equal((await shot.boundingBox())?.width, 2560)
      await tab.keyboard.press('ArrowRight')
      await tab.keyboard.press('ArrowRight')
      assert.equal(await bar(tab), 'SCROLLING · HOME · 1440 3 / 3')
      assert.equal(
        await sheet.getByRole('button', { name: '1:1' }).getAttribute('aria-pressed'),
        'true',
      )
      assert.ok(await sheet.getByRole('button', { name: 'Next shot' }).first().isDisabled())
      await tab.keyboard.press('ArrowRight')
      assert.equal(await bar(tab), 'SCROLLING · HOME · 1440 3 / 3')

      await tab.keyboard.press('Escape')
      assert.equal(await sheet.count(), 0)
    })
  })

  it('reopens at fit, and closes on the X and on a click on the backdrop', async () => {
    await opened(url, DESK, async (tab) => {
      const sheet = tab.locator('[data-sheet]')
      await tab.locator('[data-shot]').first().click()
      await sheet.getByRole('button', { name: '1:1' }).click()
      await sheet.getByRole('button', { name: 'Close' }).click()
      assert.equal(await sheet.count(), 0)
      await tab.locator('[data-shot]').first().click()
      assert.equal(
        await sheet.getByRole('button', { name: 'fit' }).getAttribute('aria-pressed'),
        'true',
      )
      assert.ok(await sheet.getByRole('button', { name: 'Previous shot' }).first().isDisabled())
      await sheet.click({ position: { x: 5, y: DESK.height / 2 } })
      assert.equal(await sheet.count(), 0)
    })
  })
})
