import assert from 'node:assert/strict'
import path from 'node:path'
import { after, describe, it, mock } from 'node:test'
import { pathToFileURL } from 'node:url'
import type { Page as Tab } from 'playwright'
import { launch } from '../src/audit/launch.ts'
import { buildPage } from '../src/cli/build.ts'
import type { LooseClaim } from './support.ts'
import { fixtureRepo, minimalRecord, tmpDir, writeRecord } from './support.ts'

/*
 * A fan's start at phone width, where the pinned box is hidden and the bar stands in for
 * it: the bar has to open what the box opens, or show what it shows. Each test builds a
 * real page, with the fan on its top page, and clicks the bar in a 390px window. They
 * need a browser, and skip without one.
 */

const browser = await launch().catch(() => null)
const skip = browser === null ? 'no browser launches: npx playwright install chromium' : false
after(async () => {
  await browser?.close()
})

const PHONE = { width: 390, height: 844 } as const

const reader = (id: string): LooseClaim => ({ id, title: `Reader ${id}`, line: 'Reads it.' })

/** A page whose top claim's body is a fan from `start` to two readers. */
function fanPage(
  start: string | { label: string; where?: string; claim?: string },
  s: LooseClaim,
): string {
  const from = typeof start === 'string' ? start : start.label
  const { repo, commit } = fixtureRepo()
  const record = {
    ...minimalRecord(commit),
    body: [
      { type: 'flow', steps: [start, 'r1', 'r2'], hops: ['r1', 'r2'].map((to) => ({ from, to })) },
    ],
    claims: [s, reader('r1'), reader('r2')],
  }
  const dir = tmpDir('fan')
  const file = writeRecord(dir, record)
  const out = path.join(dir, 'page.html')
  // `build` prints what `check` prints: the hunks nothing names.
  const log = mock.method(console, 'log', () => undefined)
  try {
    buildPage({ record: file, repo, out })
  } finally {
    log.mock.restore()
  }
  return out
}

/** Opens `html` at phone width and hands the tab to `f`. */
async function onPhone(html: string, f: (tab: Tab) => Promise<void>) {
  if (browser === null) throw new Error('unreachable: the test is skipped')
  const tab = await browser.newPage({ viewport: PHONE })
  try {
    await tab.goto(pathToFileURL(html).href)
    await tab.locator('[data-fan-bar]').waitFor()
    await f(tab)
  } finally {
    await tab.close()
  }
}

/**
 * The computed background of the first element `selector` finds, asked as a string
 * expression: the tests are typed without the DOM's globals.
 */
const ground = async (tab: Tab, selector: string): Promise<string> =>
  String(
    await tab.evaluate(
      `getComputedStyle(document.querySelector(${JSON.stringify(selector)})).backgroundColor`,
    ),
  )

const opened = { id: 's', title: 'The start', line: 'Has a page.', code: ['a.txt#1'] }

describe('a fan’s start at phone width', { skip }, () => {
  it('opens the claim a label start names', async () => {
    const html = fanPage({ label: 'v = 1', where: 'a.txt:5', claim: 's' }, opened)
    await onPhone(html, async (tab) => {
      const bar = tab.locator('[data-fan-bar] button')
      assert.match(await bar.innerText(), /v = 1/)
      await bar.click()
      await tab.locator('[data-page="s"]').waitFor()
    })
  })

  it('opens the page of a claim start', async () => {
    const html = fanPage('s', opened)
    await onPhone(html, async (tab) => {
      await tab.locator('[data-fan-bar] button').click()
      await tab.locator('[data-page="s"]').waitFor()
    })
  })

  it('keeps a breaking start on its tint, and marks it deeper when a link lands on it', async () => {
    const leaf = { id: 's', kind: 'breaking', title: 'The start', line: 'A leaf.', body: ['Says.'] }
    const html = fanPage('s', leaf)
    await onPhone(html, async (tab) => {
      const tint = await ground(tab, '[data-fan-bar]')
      // The tint is the breaking hue mixed into ground, so it is not ground's white.
      assert.notEqual(tint, 'rgb(255, 255, 255)')
      assert.equal(await ground(tab, '[data-fan-bar] button'), 'rgba(0, 0, 0, 0)')
      // A leaf has no page: its address opens the page it is on, with it lit.
      await tab.evaluate('location.hash = "s"')
      await tab.locator('[data-fan-bar] button[aria-current="true"]').waitFor()
      const open = await ground(tab, '[data-fan-bar] button')
      assert.notEqual(open, 'rgba(0, 0, 0, 0)')
      assert.notEqual(open, tint)
    })
  })

  it('shows and hides a leaf start’s markdown', async () => {
    const html = fanPage('s', {
      id: 's',
      title: 'The start',
      line: 'A leaf.',
      body: ['The leaf says this.'],
    })
    await onPhone(html, async (tab) => {
      const bar = tab.locator('[data-fan-bar] button')
      const shown = tab.locator('[data-fan-shown]')
      assert.equal(await bar.getAttribute('aria-expanded'), 'false')
      await bar.click()
      await shown.getByText('The leaf says this.').waitFor()
      assert.equal(await bar.getAttribute('aria-expanded'), 'true')
      await bar.click()
      await shown.waitFor({ state: 'detached' })
    })
  })
})
