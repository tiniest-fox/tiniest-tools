import type { Browser } from 'playwright'
import { launchChromium } from '@tiniestfox/kit/browser'

/*
 * Playwright is loaded only when `audit` runs, so `check`, `read` and `build` never pay for
 * it and never fail for want of a browser. The import is written here, not in the kit, so
 * that it resolves walkdown's pinned Playwright.
 */

/**
 * Playwright's bundled Chromium, an installed Chrome or Edge, or an error that says how to
 * get one. `note` hears which browser was used when it is not Playwright's own.
 */
export function launch(note?: (line: string) => void): Promise<Browser> {
  return launchChromium(() => import('playwright'), 'walkdown', note)
}
