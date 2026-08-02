import fs from 'node:fs'
import path from 'node:path'
import type { Browser, Page } from 'playwright'
import { asList, asString, parseArgs } from '../lib/args.ts'
import { encodeValues, parseSetValue, type ScalarValue, type Values } from '../lib/encode.ts'
import { discover, requireAtelierDir, resolveRef, type Design, type Round } from '../lib/paths.ts'
import { startServer } from '../vite/server.ts'
import { ensureInit } from './init.ts'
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
  /** `frameOf(meta)` — null for a page. Resolved in the frame; see app/frame.tsx. */
  __atelierFrame?: { width: number; ground: string | null; pad: number } | null
  /** The mount's measured height. Only a widget's caller cares. */
  __atelierSize?: number
  /** Names only — the render functions are no use outside that document. */
  __atelierManifest?: { specimens?: unknown }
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
  /** Only the two properties the widget capture sets; this file has no DOM. */
  body: { style: { padding: string; background: string } }
}

export type CaptureOptions = {
  baseUrl: string
  designId: string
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
  /**
   * Which specimen of the design to photograph, for one that produces several.
   * Null asks for the design, which renders all of them in one document — right
   * for a person poking at `frame.html`, wrong for the review sheet, which
   * composes one capture per specimen instead. See `captureSpecimens`.
   */
  specimen: string | null
  theme: Theme
  fullPage: boolean
  out: string
  /**
   * Refuse to write a PNG when an injection rule matched nothing.
   *
   * On for `atelier shot`, off for the Save button. The agent's review is the
   * only place the distinction pays: a picture of a design whose injection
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
 * Renders one design headlessly. Waits on the flag the frame sets once the
 * component has painted with real control values, so screenshots never catch a
 * half-mounted tree.
 */
export async function captureDesign(
  browser: Browser,
  {
    baseUrl,
    designId,
    values,
    width,
    height,
    dpr,
    scope,
    specimen,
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

  const query = new URLSearchParams({ d: designId, theme })
  if (Object.keys(values).length > 0) query.set('s', encodeValues(values))
  if (specimen !== null) query.set('i', specimen)

  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))

  await page.goto(`${baseUrl}/frame.html?${query.toString()}`, { waitUntil: 'load' })
  await page.waitForSelector('html[data-atelier-ready]', { timeout: 15_000 }).catch(() => {
    errors.push('design did not signal ready within 15s')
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

  /*
   * A widget is photographed at the width it declared, on the ground it declared,
   * and cropped to how tall it turned out — not as a widget in the corner of a
   * 1280×900 page.
   *
   * The viewport is set to `width + 2·pad` and the body given `pad`, so the mount
   * lays out at exactly the declared width and the padding becomes the margin of
   * the picture. That is the same mini canvas the gallery draws, arrived at with
   * the only two levers a headless page has.
   *
   * This is very close to what `--scope` is for, and the open `TODO.md` entry
   * about crop targets should be read with it in mind: a widget that can say how
   * big it is does not need a tag to be cropped to.
   */
  const widget = await page.evaluate(() => window.__atelierFrame ?? null).catch(() => null)
  let widgetClip: Box | null = null
  if (widget) {
    const outer = widget.width + widget.pad * 2
    await page.setViewportSize({ width: outer, height: Math.max(height, 200) })
    await page.evaluate(
      ({ pad, ground }) => {
        document.body.style.padding = `${pad}px`
        if (ground !== null) document.body.style.background = ground
      },
      { pad: widget.pad, ground: widget.ground },
    )
    // Re-measured after the resize, because the width it was measured at a moment
    // ago was the page-shaped one and the height that follows from it is wrong.
    await page.waitForTimeout(80)
    const grown = await page.evaluate(() => window.__atelierSize ?? 0).catch(() => 0)
    if (grown > 0) {
      widgetClip = { x: 0, y: 0, width: outer, height: grown + widget.pad * 2 }
    } else {
      errors.push('widget reported no height — photographed as a page instead')
    }
  }

  const scopeClip = scope === null ? null : await scopeBox(page, scope)
  if (scope !== null && scopeClip === null) {
    errors.push(`--scope ${scope}: nothing on screen carries data-atelier="${scope}"`)
  }
  // An explicit `--scope` outranks the frame: it is the more specific request,
  // the same way it already outranks `--full`.
  const clip = scopeClip ?? widgetClip

  /*
   * Two ways to waste an image, and the same argument against both: a design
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
 * Captures one design once per swept value and tiles the results into a single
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
    const capture = await captureDesign(browser, {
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

  return tileSheet(browser, tiles, base.theme, out, errors)
}

/**
 * Captures, tiled into one labelled PNG.
 *
 * Shared by the two things that produce several images of one design and want
 * them compared rather than counted: `--sweep`, which varies a knob, and
 * `captureSpecimens`, which varies which widget. The composition is identical
 * because the question is — *these, side by side, each said which it is.*
 */
async function tileSheet(
  browser: Browser,
  tiles: { label: string; data: string }[],
  theme: Theme,
  out: string,
  errors: string[],
): Promise<Capture> {
  const cols = Math.min(
    tiles.length,
    tiles.length <= 3 ? tiles.length : Math.ceil(Math.sqrt(tiles.length)),
  )
  const page = await browser.newPage({
    viewport: { width: SHEET_WIDTH, height: 900 },
    deviceScaleFactor: 1,
    colorScheme: theme,
  })
  await page.setContent(sheetHtml(tiles, cols, theme))
  fs.mkdirSync(path.dirname(out), { recursive: true })
  // The grid, not the page: `fullPage` would pad the sheet out to the viewport
  // height, and on a row of short crops that is mostly blank pixels — which an
  // agent pays for at the same rate as the design.
  await page.locator('main').screenshot({ path: out })
  await page.close()

  return { out, errors, blocked: [] }
}

/**
 * A design that produces several widgets, photographed as several widgets.
 *
 * Each specimen is captured on its own — its own frame, its own declared ground,
 * cropped to its own box — and the results tiled with their names above them.
 *
 * The alternative is what this replaces, and it is why the function exists: the
 * frame can render every specimen at once inside one document, and for a while
 * that is what got photographed. One picture of one frame with four things
 * inside it — precisely the shape `specimens` was added to stop a design having
 * to take. A layer that only exists on one screen is not a layer, and the review
 * loop is the screen an agent actually sees.
 */
async function captureSpecimens(
  browser: Browser,
  base: Omit<CaptureOptions, 'out'>,
  names: string[],
  out: string,
): Promise<Capture> {
  const errors: string[] = []
  const tiles: { label: string; data: string }[] = []

  for (const name of names) {
    const tile = path.join(path.dirname(out), `.spec-${name.replace(/\W+/g, '-')}.png`)
    // oxlint-disable-next-line eslint/no-await-in-loop
    const capture = await captureDesign(browser, { ...base, specimen: name, out: tile })
    errors.push(...capture.errors.map((error) => `${name}: ${error}`))
    // One dead tile makes the sheet a lie about what the design produces, so the
    // first blocked specimen abandons the run — the same rule a sweep follows.
    if (capture.out === null) {
      fs.rmSync(tile, { force: true })
      return { out: null, errors, blocked: capture.blocked }
    }
    tiles.push({ label: name, data: fs.readFileSync(tile).toString('base64') })
    fs.rmSync(tile, { force: true })
  }

  return tileSheet(browser, tiles, base.theme, out, errors)
}

/**
 * `--specimen <name>` against what the design actually produces — the complaint,
 * or null if there is none.
 *
 * Worth a page load of its own: a misspelled name would otherwise photograph the
 * frame's own *no specimen called that* message and write it out as a PNG, which
 * is a full image spent learning you made a typo. The list of real names is the
 * useful half of the complaint, so it is carried in the same line.
 */
async function checkSpecimen(
  browser: Browser,
  baseUrl: string,
  design: Design,
  only: string | null,
  theme: Theme,
): Promise<string | null> {
  if (only === null) return null
  const named = await specimenNames(browser, baseUrl, design.id, theme)
  if (named.includes(only)) return null
  return named.length === 0
    ? `--specimen ${only}: ${design.name} produces one widget and exports no specimens`
    : `--specimen ${only}: ${design.name} has ${named.join(', ')}`
}

/**
 * The names of a design's specimens, or an empty list.
 *
 * One page load and no screenshot. The alternative is reading it off the first
 * capture, which would mean photographing the all-at-once view to find out it
 * should not be photographed.
 */
async function specimenNames(
  browser: Browser,
  baseUrl: string,
  designId: string,
  theme: Theme,
): Promise<string[]> {
  const page = await browser.newPage({ viewport: { width: 800, height: 600 }, colorScheme: theme })
  try {
    await page.goto(`${baseUrl}/frame.html?d=${encodeURIComponent(designId)}&theme=${theme}`, {
      waitUntil: 'load',
    })
    await page.waitForSelector('html[data-atelier-ready]', { timeout: 15_000 }).catch(() => {})
    const found = await page
      .evaluate(() => window.__atelierManifest?.specimens ?? null)
      .catch(() => null)
    return Array.isArray(found) ? found.filter((name) => typeof name === 'string') : []
  } finally {
    await page.close()
  }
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
    /* Tracks that can be their content's width but are allowed to shrink below
       it, and a grid that is only as wide as it needs to be. Three 1280px pages
       still compress to fit the sheet; four 308px widgets leave the sheet 1264
       wide instead of 1568 with 900px of nothing in it, which an agent would
       have paid for. */
    main { display: grid; grid-template-columns: repeat(${cols}, minmax(0, max-content));
           gap: 16px; width: max-content; max-width: 100%; }
    figure { margin: 0; }
    /* max-width, never width. A tile wider than its column is scaled down — a
       1280px page has to be. A tile *narrower* than its column is left alone: a
       308px widget blown up to fill 768 is a blurry picture of nothing anyone
       will see, and an agent pays for those pixels at the same rate as the
       design. This is the whole difference between tiling pages and tiling
       widgets, and it is one word. */
    img { display: block; max-width: 100%; height: auto;
          border: 1px solid ${dark ? '#3f3f46' : '#e4e4e7'}; }
    figcaption { padding-top: 6px; }
  </style><main>${cells}</main>`
}

type Target = { round: Round; design: Design }

const targetsOf = (round: Round): Target[] => round.designs.map((design) => ({ round, design }))

export async function shot(argv: string[], cwd: string): Promise<void> {
  const { flags, positional } = parseArgs(argv, { booleans: ['all', 'full'] })
  const dir = requireAtelierDir(cwd)

  // For the reason `dev` does it, and with more at stake: this command starts its
  // own server and imports the designs itself, so a generated `atelier.ts`
  // predating the package fails here exactly as it would there — as
  // `does not provide an export named …`, which reads like the design's mistake.
  // It is also the command the review loop runs, so it is where a stale helper is
  // most likely to be met first. `ensureInit` compares contents and only writes
  // on a difference.
  ensureInit(path.dirname(dir))

  const studies = discover(dir)
  const newest = studies[0]
  if (newest === undefined) {
    throw new Error('no designs found — run `atelier new <study>` first')
  }

  const overrides = overridesFrom(asList(flags['set']).map((pair) => String(pair)))
  const ref = positional[0]

  // --all sweeps every round; a bare ref means the latest one, which is almost
  // always the round you are working in.
  let targets: Target[]
  if (flags['all'] === true) {
    targets = studies.flatMap((p) => p.rounds.flatMap(targetsOf))
  } else if (ref !== undefined) {
    const found = resolveRef(studies, ref)
    if (found === null) throw new Error(`no study or design matching "${ref}"`)
    // Name the round, not just the study: a bare ref silently means the
    // latest one, so "not found" is confusing without saying where it looked.
    if (found.missing !== null) {
      throw new Error(`"${found.missing}" is not in ${found.round?.id ?? found.study.id}`)
    }
    targets =
      found.design === null
        ? targetsOf(found.round)
        : [{ round: found.round, design: found.design }]
  } else {
    targets = targetsOf(newest.latest)
  }

  const width = Number(asString(flags['width']) ?? DEFAULTS.width)
  const height = Number(asString(flags['height']) ?? DEFAULTS.height)
  const dpr = Number(asString(flags['dpr']) ?? DEFAULTS.dpr)
  const scope = asString(flags['scope']) ?? null
  const only = asString(flags['specimen']) ?? null
  const sweep = sweepFrom(asString(flags['sweep']))
  const theme: Theme = asString(flags['theme']) === 'dark' ? 'dark' : 'light'
  const outFlag = asString(flags['out'])

  const { server, url } = await startServer({ dir, port: 0 })
  let browser: Browser | undefined
  const results: Capture[] = []

  try {
    browser = await launch()
    for (const { round, design } of targets) {
      const outDir = outFlag === undefined ? round.shotsDir : path.resolve(cwd, outFlag)
      // A sweep and a theme both qualify what the file shows, so both are said
      // in its name — otherwise the second sweep of the day overwrites the first.
      // A specimen, a sweep and a theme each qualify what the file shows, so all
      // three are said in its name — otherwise the second shot of the day
      // overwrites the first, and one specimen would clobber the whole sheet.
      const suffix = [only, sweep?.key, theme === 'dark' ? 'dark' : null]
        .filter((part) => part !== null && part !== undefined)
        .map((part) => `.${part.replace(/\W+/g, '-')}`)
        .join('')
      const out = path.join(outDir, `${design.name}${suffix}.png`)
      const options = {
        baseUrl: url,
        designId: design.id,
        values: overrides,
        width,
        height,
        dpr,
        scope,
        specimen: only,
        theme,
        fullPage: flags['full'] === true,
        strict: true,
      }

      /*
       * A design that produces several specimens gets one capture each, tiled.
       *
       * Not asked when `--specimen`, a sweep or a `--scope` is in play: each of
       * those already names the axis you are looking along, and a sheet of
       * sheets answers a question nobody asked. They compose in the other
       * direction, though — `--specimen off --sweep radius=0,4,8` is one state
       * of one design walked through a knob, which is the cheapest look there is.
       */
      let specimens: string[] = []
      if (only === null && sweep === null && scope === null) {
        // oxlint-disable-next-line eslint/no-await-in-loop
        specimens = await specimenNames(browser, url, design.id, theme)
      }

      // oxlint-disable-next-line eslint/no-await-in-loop
      const wrongName = await checkSpecimen(browser, url, design, only, theme)
      if (wrongName !== null) {
        results.push({ out: null, errors: [], blocked: [wrongName] })
        continue
      }

      // One at a time on purpose: these render in one browser, and a dozen
      // concurrent pages compete for the same CPU that has to paint them. The
      // output is a review of a design, so a fast blur is worth nothing.
      // oxlint-disable-next-line eslint/no-await-in-loop
      const capture = await (sweep !== null
        ? captureSweep(browser, options, sweep, out)
        : specimens.length > 0
          ? captureSpecimens(browser, options, specimens, out)
          : captureDesign(browser, { ...options, out }))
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
 * its design as no image, so nothing has to be deleted to stop it lying.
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
