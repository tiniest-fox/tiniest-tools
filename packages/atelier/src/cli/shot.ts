import fs from 'node:fs'
import { UsageError } from '@tiniestfox/kit/errors'
import path from 'node:path'
import type { Browser, Page } from 'playwright'
import { asList, asString, parseArgs } from '@tiniestfox/kit/args'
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
  locate,
  requireAtelierDir,
  withProof,
  type Design,
  type Round,
  type Study,
} from '../lib/paths.ts'
import { TARGETS, targetFrom } from '@tiniestfox/kit/publish/targets'
import { repoName, shotKeyFor } from '../publish/naming.ts'
import type { Target } from '@tiniestfox/kit/publish/target'
import { startServer } from '../vite/server.ts'
import { bucketFrom } from './bucket.ts'
import { launch, watchPage } from './manifest.ts'
import { problemsOf } from './problems.ts'

const DEFAULTS = { width: 1280, height: 900, dpr: 1 }

/**
 * What a publish renders at instead, unless `--dpr` says otherwise.
 *
 * Every default on this command is priced for an agent, and a publish is the one
 * call where that premise is wrong: the picture is going into a pull request, so
 * a person on a retina display is the reader and a 1× render is visibly soft to
 * them. `dev` already saves the user's PNG at 2 for exactly this reason — this
 * is the same rule reaching the other command that produces a picture for a
 * human.
 *
 * It changes the file on disk too, because there is only ever one render. That
 * is the intended trade and not a leak: an agent that passed `--r2` was
 * publishing rather than looking, and `--dpr 1` is there for anyone who wants
 * the cheap picture back.
 */
const PUBLISHED_DPR = 2

/**
 * The tallest a `--full` capture is allowed to be, in CSS pixels.
 *
 * The same number `atelier read` stops growing its viewport at (`growToContent`
 * in read.ts), so both commands give up on a runaway design in the same place. A
 * lower cap chosen for legibility would truncate designs somebody deliberately
 * asked for whole; this one is only there so a design that lays out to 200,000px
 * does not ask Chromium for a 200,000px PNG. When it bites, the shot says so.
 */
const FULL_CEILING = 8000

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

/**
 * `notes` are what the picture leaves out, said in words: the page was taller
 * than the capture, or taller than `--full` will go. They are not errors — a
 * cropped picture is correct, not broken — so they never reach `problemsOf`,
 * never set the exit code and print without a `!`. What they stop is a capture
 * showing the top 900px of a 1600px page reading exactly like one showing the
 * whole design, which nothing else on the line can tell you.
 */
export type Capture = { out: string | null; errors: string[]; blocked: string[]; notes: string[] }

/** A rectangle in CSS pixels, as `page.screenshot({ clip })` wants it. */
type Box = { x: number; y: number; width: number; height: number }

/** How long a painted page is left before it is photographed: fonts and transitions land late. */
const SETTLE = 150

/** The page a library card shows a design as, which `app/ui/Thumb.tsx` draws one live at. */
const CARD = { width: 1280, height: 800 }

/**
 * The picture a library card shows: `broken` when the design said it failed, and null when it
 * only never drew.
 *
 * Always the whole page, whatever frame the design declares: a card draws a widget as a page
 * too, and this stands in for that. A design that only complains, of a missing key or a rule
 * that matched nothing, is still drawn live on its card, so it is still pictured. Throws when
 * the browser has gone, since then there is no picture to be had of anything.
 */
export async function captureCard(
  browser: Browser,
  baseUrl: string,
  designId: string,
): Promise<Buffer | 'broken' | null> {
  const page = await browser.newPage({ viewport: CARD, deviceScaleFactor: 1 })
  try {
    const query = new URLSearchParams({ d: designId, preview: '' })
    await page.goto(`${baseUrl}/frame.html?${query.toString()}`, { waitUntil: 'load' })
    // A design that fails never says it is ready, so its error ends the wait as well: the next
    // picture is queued behind this one.
    const drawn = page.waitForSelector('html[data-atelier-ready]', { timeout: 15_000 })
    const broke = page.waitForFunction(() => (window.__atelierErrors ?? []).length > 0, null, {
      timeout: 15_000,
    })
    await Promise.any([drawn, broke]).catch(() => null)
    // Whichever is left gives up when the page closes, which is no news.
    for (const wait of [drawn, broke]) wait.catch(() => {})
    await page.waitForTimeout(SETTLE)
    const errors = await page.evaluate(() => window.__atelierErrors ?? [])
    const ready = await page.locator('html[data-atelier-ready]').count()
    if (errors.length > 0) return 'broken'
    return ready > 0 ? await page.screenshot() : null
  } catch (err) {
    // A page that reloaded under this, or a server on its way down, is one picture lost.
    if (browser.isConnected()) return null
    throw err
  } finally {
    await page.close().catch(() => {})
  }
}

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
  await page.waitForTimeout(SETTLE)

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
  const fitClip = declared === 'fit' ? await fitBox(page, width, errors) : null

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

  // A page only — a fit and a widget are cropped to their height above — and
  // only when no `--scope` chose the crop; see `pastTheCapture` for the miss case.
  const past =
    declared === null && scopeClip === null
      ? await pastTheCapture(page, { width, height, fullPage })
      : { clip: null, note: null }
  const ceilingClip = past.clip
  const notes = past.note === null ? [] : [past.note]

  // An explicit `--scope` outranks the frame: it is the more specific request,
  // the same way it already outranks `--full`.
  const clip = scopeClip ?? widgetClip ?? fitClip ?? ceilingClip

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
    return { out: null, errors, blocked, notes: [] }
  }

  fs.mkdirSync(path.dirname(out), { recursive: true })
  /*
   * A scope, a widget and a fit are clips *of the viewport*, so each outranks
   * `fullPage` — a clip without it is trimmed to the viewport, whatever height it
   * asks for. The ceiling is the one clip taken of the full page: with `fullPage`
   * set, Playwright reads the clip against the document, which is what lets the
   * capture stop at 8000px without the viewport growing to get there. Growing it
   * would re-lay-out anything sized in viewport units — `read` accepts that
   * because it is measuring; a picture cannot.
   */
  await page.screenshot(
    clip === null ? { path: out, fullPage } : { path: out, clip, fullPage: clip === ceilingClip },
  )
  await page.close()

  return { out, errors, blocked: [], notes }
}

/**
 * The box a fit painted, or null with the reason pushed to `errors`. The 80ms is
 * for `__atelierSize`, which a ResizeObserver sets after the ready flag goes up.
 */
async function fitBox(page: Page, width: number, errors: string[]): Promise<Box | null> {
  await page.waitForTimeout(80)
  const box = await page
    .evaluate(() => ({
      width: window.__atelierWidth ?? 0,
      height: window.__atelierSize ?? 0,
    }))
    .catch(() => ({ width: 0, height: 0 }))
  if (box.width > 0 && box.height > 0) {
    return { x: 0, y: 0, width: Math.min(box.width, width), height: box.height }
  }
  errors.push('fit reported no size — photographed as a page instead')
  return null
}

/**
 * What a page capture leaves out, and the clip that stops `--full` at the ceiling.
 *
 * Read for what it says about the picture rather than to size it: whether the
 * design runs past the capture, and by how much. Same 80ms the fit and widget
 * paths pay, for the same reason — `__atelierSize` is set by a ResizeObserver and
 * is not final when the ready flag goes up.
 *
 * Not asked when a `--scope` chose the crop: that is a request for part of the
 * page, so a note that the rest is missing would be telling the caller what they
 * asked for. A scope that matched nothing does fall through, because the picture
 * it produces is the viewport and the note is true of it.
 *
 * The ceiling is a clip because that is the only way to stop short of the
 * document's end. It is taken *with* `fullPage`, not instead of it — see the
 * screenshot call in `captureDesign`.
 */
async function pastTheCapture(
  page: Page,
  { width, height, fullPage }: { width: number; height: number; fullPage: boolean },
): Promise<{ clip: Box | null; note: string | null }> {
  await page.waitForTimeout(80)
  const tall = await page.evaluate(() => window.__atelierSize ?? 0).catch(() => 0)
  if (!fullPage && tall > height) {
    // `--full` stops at the ceiling, so a design taller than it does not have a
    // "rest" to offer — promising one would make this note the second thing on
    // the line that is not true of the picture, which is what it exists to stop.
    const rest =
      tall > FULL_CEILING ? `--full has the first ${FULL_CEILING}px` : '--full has the rest'
    return {
      clip: null,
      note: `cropped at ${height}px — the design is ${tall}px tall; ${rest}`,
    }
  }
  if (fullPage && tall > FULL_CEILING) {
    return {
      clip: { x: 0, y: 0, width, height: FULL_CEILING },
      note:
        `cut at ${FULL_CEILING}px — the design is ${tall}px tall, ` +
        `so ${tall - FULL_CEILING}px below this is not shown`,
    }
  }
  return { clip: null, note: null }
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
 * The widest a contact sheet is worth making: past this an agent's reader
 * downscales anyway.
 *
 * It is a cap on the *sheet*, so it lands on the tiles — three 1280px pages
 * tiled inside it come back about 490px each, a 2.6× downscale, which is the
 * point when one image has to answer "which value of this knob". A publish lifts
 * it, because nobody looking at a pull request asked for that trade.
 */
const SHEET_WIDTH = 1568

/**
 * How a contact sheet is composed, as distinct from what is on it.
 *
 * `dpr` is here because the tiles arrive as finished PNGs and go in at their own
 * pixel size, so a 2× capture is 2560 CSS px wide inside the sheet document. The
 * sheet's own chrome — the gap, the caption, the hairline round each tile — is
 * written in the same units, and at that point a 12px caption beside a 2560px
 * picture is a caption nobody can read. Everything the sheet draws is multiplied
 * by the same number the pictures already were, so the composition is identical
 * and only its density changes.
 */
type Sheet = { capped: boolean; dpr: number }

/** `--sweep pad=sm,md,lg` — one knob, the values to walk it through. */
function sweepFrom(raw: string | undefined): { key: string; values: ScalarValue[] } | null {
  if (raw === undefined) return null
  const index = raw.indexOf('=')
  if (index < 0) throw new UsageError(`--sweep expects key=a,b,c, got "${raw}"`)
  const key = raw.slice(0, index)
  const values = raw
    .slice(index + 1)
    .split(',')
    .filter((entry) => entry !== '')
    .map(parseSetValue)
  if (values.length < 2) throw new UsageError(`--sweep ${key} needs at least two values to compare`)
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
  capped: boolean,
): Promise<Capture> {
  const errors: string[] = []
  const notes: string[] = []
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
    notes.push(...capture.notes.map((note) => `${sweep.key}=${String(value)}: ${note}`))
    // One dead tile makes the whole comparison a lie, and a sheet with a hole in
    // it is worse than no sheet — so the first blocked value abandons the run.
    if (capture.out === null) {
      fs.rmSync(tile, { force: true })
      return { out: null, errors, blocked: capture.blocked, notes: [] }
    }
    tiles.push({
      label: `${sweep.key} = ${String(value)}`,
      data: fs.readFileSync(tile).toString('base64'),
    })
    fs.rmSync(tile, { force: true })
  }

  return tileSheet(browser, tiles, out, { errors, notes }, { capped, dpr: base.dpr })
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
  said: { errors: string[]; notes: string[] },
  sheet: Sheet,
): Promise<Capture> {
  const cols = Math.min(
    tiles.length,
    tiles.length <= 3 ? tiles.length : Math.ceil(Math.sqrt(tiles.length)),
  )
  const page = await browser.newPage({
    viewport: { width: SHEET_WIDTH, height: 900 },
    // 1 whatever the captures were taken at. The tiles are already-rendered PNGs
    // at whatever `--dpr` asked for, and they go in at their own pixel size — so
    // scaling this page as well would double the density of the labels against
    // the pictures and change nothing about the pictures themselves.
    deviceScaleFactor: 1,
  })
  await page.setContent(sheetHtml(tiles, cols, sheet))
  fs.mkdirSync(path.dirname(out), { recursive: true })
  // The grid, not the page: `fullPage` would pad the sheet out to the viewport
  // height, and on a row of short crops that is mostly blank pixels — which an
  // agent pays for at the same rate as the design.
  await page.locator('main').screenshot({ path: out })
  await page.close()

  return { out, ...said, blocked: [] }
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
export async function captureSpecimens(
  browser: Browser,
  base: Omit<CaptureOptions, 'out'>,
  names: string[],
  out: string,
  capped: boolean,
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
      return { out: null, errors, blocked: capture.blocked, notes: [] }
    }
    tiles.push({ label: name, data: fs.readFileSync(tile).toString('base64') })
    fs.rmSync(tile, { force: true })
  }

  // No notes: every specimen is a widget, and a widget is cropped to its own height.
  return tileSheet(browser, tiles, out, { errors, notes: [] }, { capped, dpr: base.dpr })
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

function sheetHtml(
  tiles: { label: string; data: string }[],
  cols: number,
  { capped, dpr }: Sheet,
): string {
  // Every measurement the sheet draws, in the units the tiles came in at.
  const pad = 16 * dpr
  const type = 12 * dpr
  const rule = dpr
  const caption = 6 * dpr

  const cells = tiles
    .map(
      ({ label, data }) => `<figure>
        <img src="data:image/png;base64,${data}" alt="">
        <figcaption>${label.replace(/[<&]/g, (c) => (c === '<' ? '&lt;' : '&amp;'))}</figcaption>
      </figure>`,
    )
    .join('')

  return `<style>
    body { margin: 0; padding: ${pad}px; background: #fafafa;
           color: #3f3f46; font: ${type}px ui-monospace, Menlo, monospace; }
    /* Tracks that can be their content's width but are allowed to shrink below
       it, and a grid that is only as wide as it needs to be. Three 1280px pages
       still compress to fit the sheet; four 308px widgets leave the sheet 1264
       wide instead of 1568 with 900px of nothing in it, which an agent would
       have paid for. */
    /* max-width is the whole cap. Without it the grid is max-content — every
       tile at its own pixel size, nothing scaled — and main grows past the
       viewport, which is fine because the screenshot targets main rather than
       the page. That is the uncapped sheet a publish gets. */
    main { display: grid; grid-template-columns: repeat(${cols}, minmax(0, max-content));
           gap: ${pad}px; width: max-content; max-width: ${capped ? '100%' : 'none'}; }
    figure { margin: 0; }
    /* max-width, never width. A tile wider than its column is scaled down — a
       1280px page has to be. A tile *narrower* than its column is left alone: a
       308px widget blown up to fill 768 is a blurry picture of nothing anyone
       will see, and an agent pays for those pixels at the same rate as the
       design. This is the whole difference between tiling pages and tiling
       widgets, and it is one word. */
    img { display: block; max-width: 100%; height: auto;
          border: ${rule}px solid #e4e4e7; }
    figcaption { padding-top: ${caption}px; }
  </style><main>${cells}</main>`
}

/**
 * One design to photograph, and where it came from.
 *
 * The study is carried alongside the round because a publish needs it for the
 * key — and because deriving it back from the round afterwards would mean
 * searching for the round that produced a shot we already had in hand.
 */
type Subject = { study: Study; round: Round; design: Design }

const subjectsOf = (study: Study, round: Round): Subject[] =>
  round.designs.map((design) => ({ study, round, design }))

/**
 * Which designs a ref asks for, and whether it went all the way down to one.
 *
 * A bare ref means the latest round, which is almost always the one you are
 * working in; naming one narrows to it, down to a single design.
 *
 * There used to be an `--all` that swept every round in the repo. It is gone,
 * and the reason is worth keeping: it was read *before* the positional, so
 * `shot example-field-states --all` ignored the ref beside it and shot
 * everything — which is why `check:examples` was doing double the work it needed
 * across two invocations that each swept the lot. Shooting by ref costs one boot
 * per round and says which round you meant, which was the whole of what the flag
 * was for.
 *
 * `named` rides alongside the list because it cannot be recovered from it: a
 * round holding one design produces the same one-element list as a ref that
 * picked that design out by name, and a publish has to tell those apart.
 */
function subjectsFrom(
  studies: Study[],
  ref: string | undefined,
): { subjects: Subject[]; named: boolean } {
  const { study, round, design } = locate(studies, ref)
  return design === null
    ? { subjects: subjectsOf(study, round), named: false }
    : { subjects: [{ study, round, design }], named: true }
}

/**
 * One picture, sent, and the link printed.
 *
 * The file on disk is still the artifact and this is a copy of it. There is only
 * ever one render, so the published picture cannot disagree with the local one —
 * a `--sweep` sheet, one `--specimen`, a `--scope` crop and a `--set`
 * combination all go up as whatever the capture produced.
 *
 * What `--r2` does change is two *defaults*, and it changes them for the file on
 * disk too: the capture is taken at `PUBLISHED_DPR`, and a contact sheet is not
 * capped to `SHEET_WIDTH`. Both of those numbers are priced for an agent reading
 * the result, and this is the one call where the reader is a person. Naming
 * either flag outranks it.
 *
 * **It publishes the defaults unless `--set` said otherwise.** `atelier shot`
 * has never read `saved/` and this does not change that — what goes up is the
 * image that was asked for, so what a shot shows stays the one sentence it
 * already was. `atelier export` is the command that ships settled values, and it
 * ships the gallery rather than a picture of one.
 */
async function publish({
  target,
  subject,
  file,
  bucket,
  cwd,
}: {
  target: Target
  subject: Subject
  /** The PNG `shot` just wrote. Its basename is what the key is built from. */
  file: string
  bucket: string
  cwd: string
}): Promise<void> {
  const stem = path.basename(file, '.png')
  const key = shotKeyFor(repoName(cwd), subject.study, subject.round, stem)
  console.log(`  publishing to ${target.flag} — ${bucket}/${key}`)

  const link = await target.send({
    file,
    key,
    bucket,
    type: 'image/png',
    note: (text) => {
      console.log(`  ${text}`)
    },
  })

  console.log(`  ${link}`)
  // The asymmetry with `export --password`, said once and where it bites. A
  // sealed export carries its gate inside the file; a picture has nowhere to put
  // one, so the link is the whole of the access control there is.
  console.log(`  anyone with the link can read it — a picture cannot be sealed`)
  console.log('')
}

export async function shot(argv: string[], cwd: string): Promise<void> {
  // The target flags are listed as booleans so `atelier shot --r2 checkout` puts
  // the checkout round up rather than reading "checkout" as `--r2`'s value and
  // shooting the newest round instead.
  const { flags, positional } = parseArgs(argv, {
    booleans: ['full', ...TARGETS.map((entry) => entry.flag)],
  })
  const dir = requireAtelierDir(cwd)

  // Appended, so `studies[0]` still means the newest real round and a bare
  // `atelier shot` still shoots what you are working in.
  const studies = withProof(dir, discover(dir))

  const overrides = overridesFrom(asList(flags['set']).map((pair) => String(pair)))
  const { subjects, named } = subjectsFrom(studies, positional[0])

  /*
   * Where the picture goes afterwards, if anywhere.
   *
   * Both checks happen before the browser boots, for the reason `export` settles
   * its target before bundling: an expired login is a message either way, and
   * the only question is whether you waited through a render to read it.
   *
   * **A publish names one design.** A bare ref shoots a whole round, and putting
   * six pictures on a public bucket should not be something you can do by
   * leaving a word out. The rule is about the ref rather than the count — "there
   * was only one design in the round, so it went up" is a rule that changes
   * meaning the day somebody adds a second one.
   */
  const target = targetFrom((flag) => flags[flag] === true)
  if (target !== null) {
    if (!named) {
      const one = subjects[0]
      const example =
        one === undefined
          ? `<study>/<design>`
          : `${one.study.slug}/${one.round.name}/${one.design.name}`
      throw new Error(
        `--${target.flag} publishes one picture, so name the design:\n` +
          `      atelier shot ${example} --${target.flag}`,
      )
    }
  }
  const bucket = target === null ? null : bucketFrom(asString(flags['bucket']), cwd, dir)
  if (target !== null) {
    const why = await target.blocked()
    if (why !== null) throw new Error(`cannot publish to ${target.flag}: ${why}`)
  }

  /*
   * Read after the target, because the target moves two of them.
   *
   * Every default here is priced for an agent reading the result — 1× pixels,
   * and a contact sheet capped at the width past which an agent's reader
   * downscales anyway. A publish is the one call where the reader is a person,
   * so both stop being savings and start being damage: a soft picture, and on a
   * tiled sheet a real 2.6× downscale of every tile.
   *
   * Only the *defaults* move. `--dpr 1 --r2` still publishes the cheap picture,
   * because someone who names the number has said what they want.
   */
  const width = Number(asString(flags['width']) ?? DEFAULTS.width)
  const height = Number(asString(flags['height']) ?? DEFAULTS.height)
  const dpr = Number(asString(flags['dpr']) ?? (target === null ? DEFAULTS.dpr : PUBLISHED_DPR))
  const capped = target === null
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
  const { server, url, host } = await startServer({ dir, port: 0, warm: 'every' })
  let browser: Browser | undefined
  const results: Capture[] = []

  try {
    // Not this command's failure when it rejects — see `check`: a design that
    // needs the host fails at the render stage with the reason, the rest run.
    await host.up.catch(() => {})
    browser = await launch()
    for (const { round, design } of subjects) {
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
        results.push({ out: null, errors: [], blocked: [wrongName], notes: [] })
        continue
      }

      // One at a time on purpose: these render in one browser, and a dozen
      // concurrent pages compete for the same CPU that has to paint them. The
      // output is a review of a design, so a fast blur is worth nothing.
      // oxlint-disable-next-line eslint/no-await-in-loop
      const capture = await (sweep !== null
        ? captureSweep(browser, options, sweep, out, capped)
        : specimens.length > 0
          ? captureSpecimens(browser, options, specimens, out, capped)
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
   * Nothing goes up when nothing came back. `strict` is on here, so a design
   * that failed to render has already said why, and sending the stale PNG left
   * on disk would put a picture of yesterday behind a link handed over today.
   */
  const subject = subjects[0]
  const written = results[0]?.out ?? null
  if (target !== null && bucket !== null && subject !== undefined && written !== null) {
    await publish({ target, subject, file: written, bucket, cwd })
  }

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
function printResults(results: Capture[]) {
  for (const result of results) {
    if (result.out === null) {
      console.log(`  no PNG written — nothing worth looking at`)
      for (const label of result.blocked) console.log(`      ! ${label}`)
    } else {
      console.log(`  ${result.out}`)
    }
    // Under the path and without a `!`: what the picture leaves out is information
    // about a correct capture, not a problem with it.
    for (const note of result.notes) console.log(`      ${note}`)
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
