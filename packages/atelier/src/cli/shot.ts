import fs from 'node:fs'
import path from 'node:path'
import type { Browser, Page } from 'playwright'
import { asList, asString, parseArgs } from '../lib/args.ts'
import {
  encodeValues,
  overridesFrom,
  parseSetValue,
  withOverride,
  type ScalarValue,
  type Values,
} from '../lib/encode.ts'
import {
  discover,
  requireAtelierDir,
  resolveRef,
  withProof,
  type Design,
  type Round,
} from '../lib/paths.ts'
import { startServer } from '../vite/server.ts'
import { launch, watchPage } from './manifest.ts'
import { problemsOf } from './problems.ts'

const DEFAULTS = { width: 1280, height: 900, dpr: 1 }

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
  /**
   * `frameOf(meta)` — null for a page, `'fit'` for one sized by its content, an
   * object for a widget. Resolved in the frame; see app/frame.tsx.
   */
  __atelierFrame?: { width: number; ground: string | null; pad: number } | 'fit' | null
  /** The mount's measured height. Only a widget's caller cares. */
  __atelierSize?: number
  /** The mount's measured width. Only a fit consumes it — see `atelier:size`. */
  __atelierWidth?: number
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
    fullPage,
    out,
    strict,
  }: CaptureOptions,
): Promise<Capture> {
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: dpr,
  })

  const query = new URLSearchParams({ d: designId })
  if (Object.keys(values).length > 0) query.set('s', encodeValues(values))
  if (specimen !== null) query.set('i', specimen)

  const errors: string[] = []
  const watched = watchPage(page)

  await page.goto(`${baseUrl}/frame.html?${query.toString()}`, { waitUntil: 'load' })
  const ready = await page
    .waitForSelector('html[data-atelier-ready]', { timeout: 15_000 })
    .then(() => true)
    .catch(() => false)
  await page.waitForTimeout(150) // let fonts and transitions settle

  /*
   * Everything the page says is wrong with itself, ordered and collapsed by
   * `problemsOf` — the same function `atelier check` and `atelier read` use, so all
   * three say the same thing about the same design rather than three different
   * things. It stops at the first stage that fails, which is why a design that did
   * not render reports its `TypeError` and not the twenty knobs that look dead in
   * consequence.
   */
  const nothingRead: { errors: string[]; lint: string[]; missed: string[] } = {
    errors: [],
    lint: [],
    missed: [],
  }
  const signals = await page
    .evaluate(() => ({
      errors: window.__atelierErrors ?? [],
      lint: window.__atelierLint ?? [],
      missed: window.__atelierInject?.missed ?? [],
    }))
    .catch(() => nothingRead)

  const problems = problemsOf({ ready, ...signals, watched })
  errors.push(...problems.lines)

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
   * This is very close to what `--scope` is for, and `notes/2026-08/reading-a-render.md`
   * should be read with it in mind: a widget that can say how
   * big it is does not need a tag to be cropped to.
   */
  const declared = await page.evaluate(() => window.__atelierFrame ?? null).catch(() => null)
  /*
   * A fit is photographed at whatever it turned out to be, inside the viewport
   * it was given. `--width` therefore stops being the picture's width and
   * becomes its *cap*, which is the whole point of the mode: the file says
   * nothing about size and the capture says how much room there is.
   *
   * No pad and no ground, because a fit declares neither — those belong to an
   * exhibit on a page of paper, and this is a measurement.
   */
  let fitClip: Box | null = null
  if (declared === 'fit') {
    await page.waitForTimeout(80)
    const box = await page
      .evaluate(() => ({
        width: window.__atelierWidth ?? 0,
        height: window.__atelierSize ?? 0,
      }))
      .catch(() => ({ width: 0, height: 0 }))
    if (box.width > 0 && box.height > 0) {
      fitClip = { x: 0, y: 0, width: Math.min(box.width, width), height: box.height }
    } else {
      errors.push('fit reported no size — photographed as a page instead')
    }
  }

  const widget = declared === 'fit' ? null : declared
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
  const clip = scopeClip ?? widgetClip ?? fitClip

  /*
   * Two ways to waste an image, and the same argument against both: a design
   * that renders nothing but a stack trace, and one whose injection quietly
   * no-oped so the picture is of the untouched host. Each costs the agent a full
   * screenshot to learn what the text above already said, and the second one
   * reads as success. `strict` is on for `atelier shot`, which is the agent's own
   * review, and off for the Save button, where a person is looking at the thing
   * already and an image they asked for is not the tool's to refuse.
   */
  const blocked = problems.blocking ? problems.lines : []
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

  return tileSheet(browser, tiles, out, errors)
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
  })
  await page.setContent(sheetHtml(tiles, cols))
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

  return tileSheet(browser, tiles, out, errors)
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
): Promise<string | null> {
  if (only === null) return null
  const named = await specimenNames(browser, baseUrl, design.id)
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
): Promise<string[]> {
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } })
  try {
    await page.goto(`${baseUrl}/frame.html?d=${encodeURIComponent(designId)}`, {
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

function sheetHtml(tiles: { label: string; data: string }[], cols: number): string {
  const cells = tiles
    .map(
      ({ label, data }) => `<figure>
        <img src="data:image/png;base64,${data}" alt="">
        <figcaption>${label.replace(/[<&]/g, (c) => (c === '<' ? '&lt;' : '&amp;'))}</figcaption>
      </figure>`,
    )
    .join('')

  return `<style>
    body { margin: 0; padding: 16px; background: #fafafa;
           color: #3f3f46; font: 12px ui-monospace, Menlo, monospace; }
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
          border: 1px solid #e4e4e7; }
    figcaption { padding-top: 6px; }
  </style><main>${cells}</main>`
}

type Target = { round: Round; design: Design }

const targetsOf = (round: Round): Target[] => round.designs.map((design) => ({ round, design }))

export async function shot(argv: string[], cwd: string): Promise<void> {
  const { flags, positional } = parseArgs(argv, { booleans: ['full'] })
  const dir = requireAtelierDir(cwd)

  // Appended, so `studies[0]` still means the newest real round and a bare
  // `atelier shot` still shoots what you are working in.
  const studies = withProof(dir, discover(dir))
  const newest = studies[0]
  if (newest === undefined) {
    throw new Error('no designs found — run `atelier new <study>` first')
  }

  const overrides = overridesFrom(asList(flags['set']).map((pair) => String(pair)))
  const ref = positional[0]

  /*
   * A bare ref means the latest round, which is almost always the one you are
   * working in; naming one narrows to it, down to a single design.
   *
   * There used to be an `--all` that swept every round in the repo. It is gone,
   * and the reason is worth keeping: it was read *before* the positional, so
   * `shot example-field-states --all` ignored the ref beside it and shot
   * everything — which is why `check:examples` was doing double the work it
   * needed across two invocations that each swept the lot. Shooting by ref costs
   * one boot per round and says which round you meant, which was the whole of
   * what the flag was for.
   */
  let targets: Target[]
  if (ref !== undefined) {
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
  const outFlag = asString(flags['out'])

  /*
   * Its own server, every time, and deliberately — `atelier read` attaches to a
   * running `dev` and this does not.
   *
   * `port: 0` is an ephemeral port, so this can never collide with a `dev` here
   * or in another repo. The reason not to attach is that this is the only guard
   * on the shipped examples, and a server that has been up for an hour carries an
   * hour of accumulated HMR state and a dep optimizer that can decide to
   * re-bundle mid-session and fail requests in flight. A freshly booted server
   * cannot serve a stale module; a long-lived one can. That costs about 300 ms of
   * first transform, measured — a bad trade to take in the one direction this
   * repo has already been burned.
   *
   * `read` is exempt from that argument because it asks what the DOM says now,
   * rather than producing a picture to be trusted later.
   */
  const { server, url } = await startServer({ dir, port: 0 })
  let browser: Browser | undefined
  const results: Capture[] = []

  try {
    browser = await launch()
    for (const { round, design } of targets) {
      const outDir = outFlag === undefined ? round.shotsDir : path.resolve(cwd, outFlag)
      // A specimen and a sweep each qualify what the file shows, so both are
      // said in its name — otherwise the second shot of the day overwrites the
      // first, and one specimen would clobber the whole sheet.
      const suffix = [only, sweep?.key]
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
        specimens = await specimenNames(browser, url, design.id)
      }

      // oxlint-disable-next-line eslint/no-await-in-loop
      const wrongName = await checkSpecimen(browser, url, design, only)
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

  /*
   * Non-zero when a capture was refused. This is the entry `notes/TODO.md` carried
   * about a guard that could not fail: `printResults` said no PNG was written and
   * returned normally, so `pnpm check:examples` passed when every example failed to
   * render.
   *
   * Bounded, and worth saying so — the examples have to be looked at either way,
   * and this catches the loud failure rather than the quiet one. It buys a cheap
   * signal, not a safety net.
   */
  const blocked = results.filter((result) => result.blocked.length > 0)
  if (blocked.length > 0) process.exitCode = 1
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
