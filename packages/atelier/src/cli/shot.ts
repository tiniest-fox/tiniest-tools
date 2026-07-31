import fs from 'node:fs'
import path from 'node:path'
import type { Browser } from 'playwright'
import { asList, asString, parseArgs } from '../lib/args.ts'
import { encodeValues, parseSetValue, type ScalarValue, type Values } from '../lib/encode.ts'
import { messageOf } from '../lib/errors.ts'
import {
  discover,
  requireAtelierDir,
  resolveRef,
  type Variant,
  type Version,
} from '../lib/paths.ts'
import { startServer } from '../vite/server.ts'

const DEFAULTS = { width: 1280, height: 900 }

export type Theme = 'light' | 'dark'

/**
 * The two `__atelier*` arrays are set by app/frame.tsx, inside the page. They
 * are declared here rather than in a `.d.ts` because they are only ever read
 * through `page.evaluate`, whose callback is serialised and run in the browser —
 * this file has no DOM and must not grow one.
 */
declare const window: { __atelierErrors?: string[]; __atelierLint?: string[] }

export type CaptureOptions = {
  baseUrl: string
  variantId: string
  values: Values
  width: number
  height: number
  theme: Theme
  fullPage: boolean
  out: string
}

export type Capture = { out: string; errors: string[] }

async function launch(): Promise<Browser> {
  const playwright = await import('playwright').catch(() => null)
  if (playwright === null) {
    throw new Error('playwright is not installed in the atelier package — run `pnpm install` there')
  }
  try {
    return await playwright.chromium.launch()
  } catch (err) {
    // The first line only: the rest is a Playwright install trace, and the
    // sentence after it is the thing to actually do about it.
    throw new Error(
      `could not launch Chromium (${messageOf(err).split('\n')[0] ?? ''}).\n  Try: npx playwright install chromium`,
      { cause: err },
    )
  }
}

/**
 * Renders one variant headlessly. Waits on the flag the frame sets once the
 * component has painted with real control values, so screenshots never catch a
 * half-mounted tree.
 */
export async function captureVariant(
  browser: Browser,
  { baseUrl, variantId, values, width, height, theme, fullPage, out }: CaptureOptions,
): Promise<Capture> {
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: 2,
    colorScheme: theme,
  })

  const query = new URLSearchParams({ v: variantId, theme })
  if (Object.keys(values).length > 0) query.set('s', encodeValues(values))

  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))

  await page.goto(`${baseUrl}/frame.html?${query.toString()}`, { waitUntil: 'load' })
  await page.waitForSelector('html[data-atelier-ready]', { timeout: 15_000 }).catch(() => {
    errors.push('variant did not signal ready within 15s')
  })
  await page.waitForTimeout(150) // let fonts and transitions settle

  // The frame checked its own manifest against what it rendered. Reported here
  // alongside page errors so it lands in the agent's own review of its work,
  // rather than waiting for the user to move a knob that does nothing.
  const found = await page
    .evaluate(() => [...(window.__atelierErrors ?? []), ...(window.__atelierLint ?? [])])
    .catch(() => [])
  errors.push(...found)

  fs.mkdirSync(path.dirname(out), { recursive: true })
  await page.screenshot({ path: out, fullPage })
  await page.close()

  return { out, errors }
}

/**
 * `--set heading.size=32` reaches into a scope. One dot, because the manifest is
 * one level deep.
 */
function overridesFrom(pairs: string[]): Values {
  const overrides: Values = {}

  for (const pair of pairs) {
    const index = pair.indexOf('=')
    if (index < 0) throw new Error(`--set expects key=value, got "${pair}"`)
    const key = pair.slice(0, index)
    const value = parseSetValue(pair.slice(index + 1))

    const dot = key.indexOf('.')
    if (dot < 0) {
      overrides[key] = value
      continue
    }

    const scope = key.slice(0, dot)
    const existing = overrides[scope]
    const scoped: Record<string, ScalarValue> = typeof existing === 'object' ? existing : {}
    overrides[scope] = { ...scoped, [key.slice(dot + 1)]: value }
  }

  return overrides
}

type Target = { version: Version; variant: Variant }

const targetsOf = (version: Version): Target[] =>
  version.variants.map((variant) => ({ version, variant }))

export async function shot(argv: string[], cwd: string): Promise<void> {
  const { flags, positional } = parseArgs(argv, { booleans: ['all', 'full'] })
  const dir = requireAtelierDir(cwd)
  const projects = discover(dir)
  const newest = projects[0]
  if (newest === undefined) {
    throw new Error('no variants found — run `atelier new <project>` first')
  }

  const overrides = overridesFrom(asList(flags['set']).map((pair) => String(pair)))
  const ref = positional[0]

  // --all sweeps every round; a bare ref means the latest one, which is almost
  // always the round you are working in.
  let targets: Target[]
  if (flags['all'] === true) {
    targets = projects.flatMap((p) => p.versions.flatMap(targetsOf))
  } else if (ref !== undefined) {
    const found = resolveRef(projects, ref)
    if (found === null) throw new Error(`no project or variant matching "${ref}"`)
    // Name the round, not just the project: a bare ref silently means the
    // latest one, so "not found" is confusing without saying where it looked.
    if (found.missing !== null) {
      throw new Error(`"${found.missing}" is not in ${found.version?.id ?? found.project.id}`)
    }
    targets =
      found.variant === null
        ? targetsOf(found.version)
        : [{ version: found.version, variant: found.variant }]
  } else {
    targets = targetsOf(newest.latest)
  }

  const width = Number(asString(flags['width']) ?? DEFAULTS.width)
  const height = Number(asString(flags['height']) ?? DEFAULTS.height)
  const theme: Theme = asString(flags['theme']) === 'dark' ? 'dark' : 'light'
  const outFlag = asString(flags['out'])

  const { server, url } = await startServer({ dir, port: 0 })
  let browser: Browser | undefined
  const results: Capture[] = []

  try {
    browser = await launch()
    for (const { version, variant } of targets) {
      const outDir = outFlag === undefined ? version.shotsDir : path.resolve(cwd, outFlag)
      const suffix = theme === 'dark' ? '.dark' : ''
      // One at a time on purpose: these render in one browser, and a dozen
      // concurrent pages compete for the same CPU that has to paint them. The
      // output is a review of a design, so a fast blur is worth nothing.
      // oxlint-disable-next-line eslint/no-await-in-loop
      const capture = await captureVariant(browser, {
        baseUrl: url,
        variantId: variant.id,
        values: overrides,
        width,
        height,
        theme,
        fullPage: flags['full'] === true,
        out: path.join(outDir, `${variant.name}${suffix}.png`),
      })
      results.push(capture)
    }
  } finally {
    await browser?.close()
    await server.close()
  }

  console.log()
  for (const result of results) {
    console.log(`  ${result.out}`)
    for (const error of result.errors) console.log(`      ! ${error}`)
  }
  console.log()
}
