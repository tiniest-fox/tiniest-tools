import fs from 'node:fs'
import path from 'node:path'
import type { Browser, Page } from 'playwright'
import { asList, asString, parseArgs } from '../lib/args.ts'
import { encodeValues, parseSetValue, type ScalarValue, type Values } from '../lib/encode.ts'
import {
  discover,
  requireAtelierDir,
  resolveRef,
  type Variant,
  type Version,
} from '../lib/paths.ts'
import { startServer } from '../vite/server.ts'
import { launch } from './manifest.ts'

const DEFAULTS = { width: 1280, height: 900, dpr: 1 }

export type Theme = 'light' | 'dark'

/**
 * The two `__atelier*` arrays are set by app/frame.tsx, inside the page. They
 * are declared here rather than in a `.d.ts` because they are only ever read
 * through `page.evaluate`, whose callback is serialised and run in the browser —
 * this file has no DOM and must not grow one.
 */
declare const window: {
  __atelierErrors?: string[]
  __atelierLint?: string[]
  __atelierInject?: { missed?: string[] }
}

/**
 * Likewise for `scopeBox`, which measures the page from inside it. Only the
 * four edges are declared, because that is all the union needs.
 */
type DomRect = {
  left: number
  top: number
  right: number
  bottom: number
  width: number
  height: number
}
declare const document: {
  querySelectorAll: (selector: string) => Iterable<{ getBoundingClientRect: () => DomRect }>
}

export type CaptureOptions = {
  baseUrl: string
  variantId: string
  values: Values
  width: number
  height: number
  /**
   * Device pixel ratio. 1 by default, because the reader is an agent and an
   * image is priced by its pixels: at 2, every capture wider than 784 logical
   * px lands on the same downscale cap and costs the same ~2.3k tokens, which
   * makes `--width` a dial that does nothing. At 1 the width is the cost.
   * `dev` still saves the user's PNG at 2 — that one is looked at by a person.
   */
  dpr: number
  /** A `data-atelier` scope to crop to, or null for the whole viewport. */
  scope: string | null
  theme: Theme
  fullPage: boolean
  out: string
  /**
   * Refuse to write a PNG when an injection rule matched nothing.
   *
   * On for `atelier shot`, off for the Save button. The agent's review is the
   * only place the distinction pays: a picture of a variant whose injection
   * no-oped is a picture of the untouched host, so it costs a full image to
   * learn nothing and it reads as success. The user pressing Save is looking at
   * the thing already, and refusing them an image is not the tool's business.
   */
  strict: boolean
}

export type Capture = { out: string | null; errors: string[]; blocked: string[] }

/** A rectangle in CSS pixels, as `page.screenshot({ clip })` wants it. */
type Box = { x: number; y: number; width: number; height: number }

/**
 * Renders one variant headlessly. Waits on the flag the frame sets once the
 * component has painted with real control values, so screenshots never catch a
 * half-mounted tree.
 */
export async function captureVariant(
  browser: Browser,
  {
    baseUrl,
    variantId,
    values,
    width,
    height,
    dpr,
    scope,
    theme,
    fullPage,
    out,
    strict,
  }: CaptureOptions,
): Promise<Capture> {
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: dpr,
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
  const nothingRead: { issues: string[]; missed: string[]; down: string[] } = {
    issues: [],
    missed: [],
    down: [],
  }
  const found = await page
    .evaluate(() => ({
      issues: [...(window.__atelierErrors ?? []), ...(window.__atelierLint ?? [])],
      missed: window.__atelierInject?.missed ?? [],
      // `report(msg, true)` writes this prefix, and it is the difference between
      // a design with a broken click handler and a frame showing a stack trace.
      down: (window.__atelierErrors ?? []).filter((e) => e.startsWith('not rendering')),
    }))
    .catch(() => nothingRead)
  errors.push(...found.issues)

  const clip = scope === null ? null : await scopeBox(page, scope)
  if (scope !== null && clip === null) {
    errors.push(`--scope ${scope}: nothing on screen carries data-atelier="${scope}"`)
  }

  /*
   * Two ways to waste an image, and the same argument against both: a variant
   * that renders nothing but a stack trace, and one whose injection quietly
   * no-oped so the picture is of the untouched host. Each costs the agent a full
   * screenshot to learn what the text above already said, and the second one
   * reads as success. `strict` is on for `atelier shot`, which is the agent's own
   * review, and off for the Save button, where a person is looking at the thing
   * already and an image they asked for is not the tool's to refuse.
   */
  // Deduped: StrictMode renders twice, so a fatal error is reported twice.
  const blocked = [...new Set([...found.missed, ...found.down])]
  if (strict && blocked.length > 0) {
    await page.close()
    return { out: null, errors, blocked }
  }

  fs.mkdirSync(path.dirname(out), { recursive: true })
  // A clip and fullPage are mutually exclusive in Playwright, and a scope is
  // the more specific request, so it wins.
  await (clip === null
    ? page.screenshot({ path: out, fullPage })
    : page.screenshot({ path: out, clip }))
  await page.close()

  return { out, errors, blocked: [] }
}

/**
 * The union of every box tagged with this scope, plus a small margin.
 *
 * Union rather than `locator.first()` because a scope is not an id — the skill
 * is explicit that one appearing in four cells of a specimen grid tags all
 * four, and cropping to the first of them would silently answer a different
 * question than the one asked.
 */
async function scopeBox(page: Page, scope: string): Promise<Box | null> {
  const MARGIN = 12

  const box = await page.evaluate((name: string) => {
    const found = [...document.querySelectorAll(`[data-atelier="${name}"]`)]
      .map((el) => el.getBoundingClientRect())
      .filter((rect) => rect.width > 0 && rect.height > 0)
    if (found.length === 0) return null

    return {
      left: Math.min(...found.map((r) => r.left)),
      top: Math.min(...found.map((r) => r.top)),
      right: Math.max(...found.map((r) => r.right)),
      bottom: Math.max(...found.map((r) => r.bottom)),
    }
  }, scope)

  if (box === null) return null

  const x = Math.max(0, box.left - MARGIN)
  const y = Math.max(0, box.top - MARGIN)
  return { x, y, width: box.right - x + MARGIN, height: box.bottom - y + MARGIN }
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

/** The widest a contact sheet is worth making: past this an agent's reader downscales anyway. */
const SHEET_WIDTH = 1568

/** `--sweep pad=sm,md,lg` — one knob, the values to walk it through. */
function sweepFrom(raw: string | undefined): { key: string; values: ScalarValue[] } | null {
  if (raw === undefined) return null
  const index = raw.indexOf('=')
  if (index < 0) throw new Error(`--sweep expects key=a,b,c, got "${raw}"`)
  const key = raw.slice(0, index)
  const values = raw
    .slice(index + 1)
    .split(',')
    .filter((entry) => entry !== '')
    .map(parseSetValue)
  if (values.length < 2) throw new Error(`--sweep ${key} needs at least two values to compare`)
  return { key, values }
}

/**
 * Captures one variant once per swept value and tiles the results into a single
 * PNG.
 *
 * The tiling is done by a browser rather than an image library: the shots go in
 * as data URIs, CSS lays them out and labels them, and the composite page is
 * itself screenshotted. That keeps the dependency list at "the browser we
 * already launched", and it means the labels get the same font stack as
 * everything else here.
 *
 * The point is the price. Three separate looks at one knob cost three images;
 * this costs one, and comparing values side by side is what the question
 * actually was.
 */
async function captureSweep(
  browser: Browser,
  base: Omit<CaptureOptions, 'out'>,
  sweep: { key: string; values: ScalarValue[] },
  out: string,
): Promise<Capture> {
  const errors: string[] = []
  const tiles: { label: string; data: string }[] = []

  for (const value of sweep.values) {
    const tile = path.join(path.dirname(out), `.sweep-${String(value).replace(/\W+/g, '-')}.png`)
    // oxlint-disable-next-line eslint/no-await-in-loop
    const capture = await captureVariant(browser, {
      ...base,
      values: withOverride(base.values, sweep.key, value),
      out: tile,
    })
    errors.push(...capture.errors.map((error) => `${sweep.key}=${String(value)}: ${error}`))
    // One dead tile makes the whole comparison a lie, and a sheet with a hole in
    // it is worse than no sheet — so the first blocked value abandons the run.
    if (capture.out === null) {
      fs.rmSync(tile, { force: true })
      return { out: null, errors, blocked: capture.blocked }
    }
    tiles.push({
      label: `${sweep.key} = ${String(value)}`,
      data: fs.readFileSync(tile).toString('base64'),
    })
    fs.rmSync(tile, { force: true })
  }

  const cols = Math.min(
    tiles.length,
    tiles.length <= 3 ? tiles.length : Math.ceil(Math.sqrt(tiles.length)),
  )
  const page = await browser.newPage({
    viewport: { width: SHEET_WIDTH, height: 900 },
    deviceScaleFactor: 1,
    colorScheme: base.theme,
  })
  await page.setContent(sheetHtml(tiles, cols, base.theme))
  fs.mkdirSync(path.dirname(out), { recursive: true })
  // The grid, not the page: `fullPage` would pad the sheet out to the viewport
  // height, and on a row of short crops that is mostly blank pixels — which an
  // agent pays for at the same rate as the design.
  await page.locator('main').screenshot({ path: out })
  await page.close()

  return { out, errors, blocked: [] }
}

/** `--set` and `--sweep` can name the same scope, so this merges rather than replaces. */
function withOverride(values: Values, key: string, value: ScalarValue): Values {
  const dot = key.indexOf('.')
  if (dot < 0) return { ...values, [key]: value }

  const scope = key.slice(0, dot)
  const existing = values[scope]
  const scoped: Record<string, ScalarValue> = typeof existing === 'object' ? existing : {}
  return { ...values, [scope]: { ...scoped, [key.slice(dot + 1)]: value } }
}

function sheetHtml(tiles: { label: string; data: string }[], cols: number, theme: Theme): string {
  const dark = theme === 'dark'
  const cells = tiles
    .map(
      ({ label, data }) => `<figure>
        <img src="data:image/png;base64,${data}" alt="">
        <figcaption>${label.replace(/[<&]/g, (c) => (c === '<' ? '&lt;' : '&amp;'))}</figcaption>
      </figure>`,
    )
    .join('')

  return `<style>
    body { margin: 0; padding: 16px; background: ${dark ? '#18181b' : '#fafafa'};
           color: ${dark ? '#e4e4e7' : '#3f3f46'}; font: 12px ui-monospace, Menlo, monospace; }
    main { display: grid; grid-template-columns: repeat(${cols}, 1fr); gap: 16px; }
    figure { margin: 0; }
    img { display: block; width: 100%; height: auto;
          border: 1px solid ${dark ? '#3f3f46' : '#e4e4e7'}; }
    figcaption { padding-top: 6px; }
  </style><main>${cells}</main>`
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
  const dpr = Number(asString(flags['dpr']) ?? DEFAULTS.dpr)
  const scope = asString(flags['scope']) ?? null
  const sweep = sweepFrom(asString(flags['sweep']))
  const theme: Theme = asString(flags['theme']) === 'dark' ? 'dark' : 'light'
  const outFlag = asString(flags['out'])

  const { server, url } = await startServer({ dir, port: 0 })
  let browser: Browser | undefined
  const results: Capture[] = []

  try {
    browser = await launch()
    for (const { version, variant } of targets) {
      const outDir = outFlag === undefined ? version.shotsDir : path.resolve(cwd, outFlag)
      // A sweep and a theme both qualify what the file shows, so both are said
      // in its name — otherwise the second sweep of the day overwrites the first.
      const suffix = `${sweep === null ? '' : `.${sweep.key.replace(/\W+/g, '-')}`}${theme === 'dark' ? '.dark' : ''}`
      const out = path.join(outDir, `${variant.name}${suffix}.png`)
      const options = {
        baseUrl: url,
        variantId: variant.id,
        values: overrides,
        width,
        height,
        dpr,
        scope,
        theme,
        fullPage: flags['full'] === true,
      }
      // One at a time on purpose: these render in one browser, and a dozen
      // concurrent pages compete for the same CPU that has to paint them. The
      // output is a review of a design, so a fast blur is worth nothing.
      // oxlint-disable-next-line eslint/no-await-in-loop
      const capture = await (sweep === null
        ? captureVariant(browser, { ...options, out, strict: true })
        : captureSweep(browser, { ...options, strict: true }, sweep, out))
      results.push(capture)
    }
  } finally {
    await browser?.close()
    await server.close()
  }

  console.log()
  printResults(results)
  console.log()
}

/**
 * A blocked capture prints where the PNG would have gone and why it is not
 * there, rather than a path to a file that does not exist. The stale image, if
 * there is one, is left alone: `currentShot` already treats an image older than
 * its variant as no image, so nothing has to be deleted to stop it lying.
 */
function printResults(results: { out: string | null; errors: string[]; blocked: string[] }[]) {
  for (const result of results) {
    if (result.out === null) {
      console.log(`  no PNG written — nothing worth looking at`)
      for (const label of result.blocked) console.log(`      ! ${label}`)
    } else {
      console.log(`  ${result.out}`)
    }
    // Whatever blocked it has already been printed, and the frame reports a
    // fatal error once per render — so twice, under StrictMode.
    const said = new Set(result.blocked)
    for (const error of result.errors) {
      if (said.has(error)) continue
      said.add(error)
      console.log(`      ! ${error}`)
    }
  }
}
