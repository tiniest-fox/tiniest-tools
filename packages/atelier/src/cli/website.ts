// # A website's picture
//
// One capture of a page from top to bottom, at one desktop width, for a study's references. A
// site that refuses is an answer rather than a failure: the reference is kept without a picture.
// A picture with a dialog still over it is kept too, and says so.

import type { Browser, Page } from 'playwright'
import { messageOf } from '@tiniestfox/kit/errors'
import { clearDialogs, sentElsewhere } from './dialogs.ts'

// The page's own globals, which this package's types leave out.
declare const document: { documentElement: { scrollHeight: number } }
declare const window: {
  scrollTo: ((x: number, y: number) => void) & ((to: { top: number; behavior: 'instant' }) => void)
}

/** The one width a site is captured at, and the window it is laid out for. */
const VIEWPORT = { width: 1440, height: 900 }

/**
 * The tallest a capture gets. Chromium draws nothing past 16384 pixels, and a feed that loads
 * more as it scrolls has no end of its own.
 */
const TALLEST = 12_000

/** How long a page has to answer, and then to go quiet. */
const PATIENCE = { answer: 30_000, quiet: 5_000 }

/** What a capture came back with: a picture, or why there is none. */
export type Captured =
  | {
      picture: Buffer
      problem: null
      /** How far down the wanted words are, as a fraction, or null when they were not found. */
      at: number | null
      /** Whether the page went on past the bottom of the picture. */
      cut: boolean
      /** What is probably over the page in the picture, or null when nothing seems to be. */
      covered: string | null
    }
  | { picture: null; problem: string }

/** A picture before anybody has asked what is over it. */
type Photograph = Omit<Extract<Captured, { problem: null }>, 'covered'>

/** Captures one page. `words` is some text on it that the reference is about. */
export async function captureWebsite(
  browser: Browser,
  url: string,
  words: string | null,
): Promise<Captured> {
  const page = await browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: 1 })
  try {
    const answer = await page.goto(url, {
      waitUntil: 'domcontentloaded',
      timeout: PATIENCE.answer,
    })
    // Where a bot check is served, it comes with one of these.
    if (answer !== null && answer.status() >= 400) {
      return { picture: null, problem: `the site answered ${answer.status()}` }
    }
    await settle(page)
    // A page held still behind a dialog has loaded only its first screen.
    if ((await clearDialogs(page)).cleared) await settle(page)
    await clearDialogs(page)
    let taken = await photograph(page, words)
    // Some dialogs wait a while, or for a scroll, and may have come in time for the picture.
    let after = await clearDialogs(page)
    if (after.cleared) {
      taken = await photograph(page, words)
      after = await clearDialogs(page)
    }
    const late = after.cleared ? 'a dialog that keeps coming back' : null
    return { ...taken, covered: sentElsewhere(url, page.url()) ?? after.left ?? late }
  } catch (err) {
    return { picture: null, problem: reasonIn(messageOf(err)) }
  } finally {
    await page.close()
  }
}

/** Takes the picture of a page as it stands, down to the tallest one allowed. */
async function photograph(page: Page, words: string | null): Promise<Photograph> {
  // A page may move itself once it has settled, and its picture starts from where it stands.
  await page.evaluate(async () => {
    window.scrollTo({ top: 0, behavior: 'instant' })
    await new Promise((wake) => setTimeout(wake, 300))
  })
  const height = await page.evaluate(() => document.documentElement.scrollHeight)
  const shown = Math.min(Math.max(height, VIEWPORT.height), TALLEST)
  const at = words === null ? null : await heightOf(page, words)
  const picture = await page.screenshot({
    // A page is mostly photographs, and every capture is archived for good.
    type: 'jpeg',
    quality: 80,
    fullPage: true,
    animations: 'disabled',
    clip: { x: 0, y: 0, width: VIEWPORT.width, height: shown },
  })
  return {
    picture,
    problem: null,
    at: at === null || at >= shown ? null : at / shown,
    cut: height > shown,
  }
}

/** Waits for a page to be worth looking at, having scrolled it so what loads late has loaded. */
async function settle(page: Page): Promise<void> {
  const quiet = (): Promise<void> =>
    // Many sites never go quiet. What is on screen by then is what they look like.
    page.waitForLoadState('networkidle', { timeout: PATIENCE.quiet }).catch(() => {})
  await quiet()
  await page.evaluate(
    async ({ step, tallest }) => {
      for (let y = 0; y < Math.min(document.documentElement.scrollHeight, tallest); y += step) {
        window.scrollTo(0, y)
        // oxlint-disable-next-line eslint/no-await-in-loop -- each screen loads as it is reached
        await new Promise((wake) => setTimeout(wake, 100))
      }
      window.scrollTo(0, 0)
    },
    { step: VIEWPORT.height, tallest: TALLEST },
  )
  await quiet()
}

/** How far down the page some words first appear, in pixels, or null when they do not. */
async function heightOf(page: Page, words: string): Promise<number | null> {
  const found = page.getByText(words).filter({ visible: true }).first()
  const box = await found.boundingBox({ timeout: 2000 }).catch(() => null)
  return box === null ? null : Math.max(0, box.y)
}

/** The part of Playwright's error that is about the site: its first line, without the call. */
function reasonIn(message: string): string {
  const first = message.split('\n')[0] ?? message
  if (/Timeout \d+ms exceeded/.test(first)) return 'the site did not answer in time'
  return first.replace(/^page\.\w+: /, '').replace(/ at https?:\S+$/, '')
}
