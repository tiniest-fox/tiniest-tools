import type { Browser } from 'playwright'
import { messageOf } from '../lib/errors.ts'

/*
 * Playwright is loaded only when `audit` runs, as atelier does (`src/cli/manifest.ts`), so
 * `check`, `read` and `build` never pay for it and never fail for want of a browser.
 */

/** Playwright's bundled Chromium, or an error that says how to get it. */
export async function launch(): Promise<Browser> {
  const playwright = await import('playwright').catch(() => null)
  if (playwright === null) {
    throw new Error('playwright is not installed beside walkdown — run `pnpm install` there')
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
