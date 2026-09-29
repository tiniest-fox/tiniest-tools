import type { Browser } from 'playwright'
import { messageOf } from './errors.ts'

/*
 * Playwright is loaded only by the command that needs it, so every other command never
 * pays for it and never fails for want of a browser.
 *
 * The tool hands in its own `() => import('playwright')` rather than this module importing
 * it. An import here would resolve from the kit's directory, so the kit would carry its own
 * Playwright and a tool's pinned version would not be the one that ran.
 */

type Playwright = { chromium: { launch: () => Promise<Browser> } }

/** Playwright's bundled Chromium, or an error that says how to get it. */
export async function launchChromium(
  load: () => Promise<Playwright>,
  tool: string,
): Promise<Browser> {
  const playwright = await load().catch(() => null)
  if (playwright === null) {
    throw new Error(`playwright is not installed beside ${tool} — run \`pnpm install\` there`)
  }
  try {
    return await playwright.chromium.launch()
  } catch (err) {
    // The first line only: the rest is Playwright's install banner, and the sentence after
    // it is the thing to do about it.
    throw new Error(
      `could not launch Chromium (${messageOf(err).split('\n')[0] ?? ''}).\n  Try: npx playwright install chromium`,
      { cause: err },
    )
  }
}
