// # Launching a browser
//
// Playwright is loaded only by the command that needs it, so every other command never
// pays for it and never fails for want of a browser.
//
// The tool hands in its own `() => import('playwright')` rather than this module importing
// it. An import here would resolve from the kit's directory, so the kit would carry its own
// Playwright and a tool's pinned version would not be the one that ran.

import { messageOf } from './errors.ts'

/** The part of Playwright's launch options this reads. */
type LaunchOptions = { channel?: string; executablePath?: string }

/** The part of the Playwright module this reads, so a test can hand in a fake. */
type Playwright<B> = { chromium: { launch: (options?: LaunchOptions) => Promise<B> } }

/** One browser to try: what to call it in a message, and how Playwright opens it. */
type Candidate = { name: string; options: LaunchOptions | undefined }

/** The variable naming a browser to use instead of searching for one. */
export const BROWSER_ENV = 'TINIESTFOX_BROWSER'

/**
 * The browsers to try, in order.
 *
 * Playwright's own Chromium comes first because it is the version the tools are tested
 * against; an installed Chrome or Edge renders a little differently as it updates. Only
 * Chromium-family browsers are here: Playwright drives Firefox and WebKit only in its own
 * patched builds, never an installed one. A path in the environment is the whole answer,
 * not one more candidate, so a person who names a browser never gets a different one.
 */
export function candidates(env: NodeJS.ProcessEnv): Candidate[] {
  const named = env[BROWSER_ENV]
  if (named !== undefined && named !== '') {
    return [{ name: named, options: { executablePath: named } }]
  }
  return [
    { name: 'Playwright’s Chromium', options: undefined },
    { name: 'installed Chrome', options: { channel: 'chrome' } },
    { name: 'installed Edge', options: { channel: 'msedge' } },
  ]
}

/**
 * Playwright's bundled Chromium, an installed Chrome or Edge, or an error that says how to
 * get one.
 *
 * `note` hears which browser was used when it is not Playwright's own, so a person reading
 * an odd screenshot knows what drew it. The kit never prints; the tool decides where that
 * line goes.
 */
export async function launchChromium<B>(
  load: () => Promise<Playwright<B>>,
  tool: string,
  note?: (line: string) => void,
  env: NodeJS.ProcessEnv = process.env,
): Promise<B> {
  const playwright = await load().catch(() => null)
  if (playwright === null) {
    throw new Error(`playwright is not installed beside ${tool} — run \`pnpm install\` there`)
  }
  const tried: string[] = []
  const errors: unknown[] = []
  for (const [i, candidate] of candidates(env).entries()) {
    try {
      // In turn, never at once: launching them all would start browsers only to close them.
      // oxlint-disable-next-line eslint/no-await-in-loop
      const browser = await playwright.chromium.launch(candidate.options)
      if (i > 0) note?.(`using ${candidate.name}: Playwright’s Chromium is not installed`)
      return browser
    } catch (err) {
      // The first line only: the rest is Playwright's install banner, and the sentence
      // after the list is the thing to do about it.
      tried.push(`${candidate.name}: ${messageOf(err).split('\n')[0] ?? ''}`)
      errors.push(err)
    }
  }
  throw new Error(
    `could not launch a browser.\n${tried.map((t) => `  ${t}`).join('\n')}\n  Try: npx playwright install chromium, or set ${BROWSER_ENV} to a Chromium-family browser`,
    { cause: errors.length === 1 ? errors[0] : new AggregateError(errors) },
  )
}
