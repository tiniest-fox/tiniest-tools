import type { Browser, Page } from 'playwright'
import {
  type Diagnostic,
  diagnostics,
  failed,
  fields,
  json,
  formatReport,
  section,
  short,
  summary,
  table,
} from '@tiniestfox/kit/report'
import { UsageError } from '@tiniestfox/kit/errors'
import { asList, asString, parseArgs } from '@tiniestfox/kit/args'
import { encodeValues, overridesFrom, type Wire } from '../lib/encode.ts'
import { isObject } from '@tiniestfox/kit/json'
import {
  discover,
  requireAtelierDir,
  resolveRef,
  withProof,
  type Design,
  type Round,
} from '../lib/paths.ts'
import { findRunning } from '../lib/running.ts'
import { startServer } from '../vite/server.ts'
import { launch, watchPage } from './manifest.ts'
import { problemsOf } from './problems.ts'

/**
 * What is actually on screen, in about thirty tokens.
 *
 * The gap this closes: an agent writing a function can read it back and know
 * whether it is right, and an agent writing a design can read it back and know
 * only what it *intended*. Whether the intention survived the render is not in
 * the source — it is in the render, and the only bridge used to be a screenshot,
 * which costs more than everything else in a session and asks a model to judge a
 * colour ratio from a picture, the perception task it is least reliable at.
 *
 * **Nothing this finds makes it fail, and one thing it cannot find does.** The
 * line is between *the design is broken* and *something about the design is
 * questionable*, and only the first is determinate.
 *
 * So: a design that never mounted exits non-zero, because there is nothing on
 * screen to report on and `0 text nodes` otherwise reads as an answer. Every
 * finding below that — contrast, clipping, occlusion, sprawl — is reported and
 * never enforced. An earlier draft of the design made *those* a gate, with a loop
 * spinning until clean, and it was the wrong instrument: a gate answers questions
 * the *tool* picked, and the agent's question is different every time and already
 * in its hands. A tool that judges gets argued with; a tool that reports gets used.
 *
 * The failure a gate would have guarded against is an agent that never checks its
 * work, and the fix for that is making a check cost thirty tokens rather than
 * refusing to proceed. Determinate failures that are *not* about this command's
 * own output — a console error, a dead knob, a stale manifest — belong to
 * `atelier check`, which is a gate and says so.
 *
 * That is also why there is no assertion syntax. `--expect header.bg=#dc2626` is a
 * query language to learn, and it only serves the case where the agent already
 * knows the exact value. Most of the time it wants to look.
 *
 * The walking is in `app/lib/read.ts`. This file evaluates and prints, and no
 * more — the sibling file says of itself that it "has no DOM and must not grow
 * one", and the same holds here.
 */

/** How the walk answers. Re-declared here because `src/` cannot import from `app/`. */
type Box = { x: number; y: number; width: number; height: number }

type TextRead = {
  css: Record<string, string>
  text: string
  tag: string
  size: number
  weight: number
  lines: number
  box: Box
  ink: string
  declaredInk: string
  cue: string
  backdrop: string
  over: string
  ratio: number | null
  bounds: [number, number] | null
  clipped: { axis: string; by: number; kind: string } | null
  occluded: { by: string; lines: string } | null
  hidden: boolean
  offscreen: boolean
}

type RegionRead = {
  scope: string | null
  index: number
  tag: string
  box: Box
  bg: string
  over: string
  pad: string | null
  gap: string | null
  radius: string | null
  css: Record<string, string>
  text: TextRead[]
  more: number
  coding: { ratio: number; a: string; b: string; sample: string } | null
}

type SpecimenRead = {
  key: string | null
  name: string | null
  frame: { width: number; ground: string | null; groundSource: string; fit?: boolean } | null
  regions: RegionRead[]
}

export type ReadReport = {
  design: string
  specimens: SpecimenRead[]
  census: Record<string, { value: string; count: number }[]> | null
  notices: { kind: string; where: string; detail: string }[]
  skipped: string[]
  blind: string[]
}

/**
 * The one threshold in the command, and it lives here rather than in the walk.
 *
 * `app/lib/read.ts` returns every ratio and takes no view. This is where a view
 * is taken, because it is the presentation layer and a flag is presentation — the
 * same number is a fact in the report and a `!` on the line. Contrast is reported
 * as a **fact**, never enforced: a design will legitimately put decoration below
 * this, and a tool that fails on it drives declarations into designs that should
 * simply be told apart from body text.
 */
const AA = 4.5

/**
 * The second threshold, and it answers a different question.
 *
 * `AA` is text against the paper behind it. This is two inks against each other,
 * where the only thing separating them is colour — WCAG 1.4.1 takes a colour
 * difference as a distinction in its own right *"as long as the difference in
 * relative luminance between the colors leads to a contrast ratio of 3:1 or
 * greater"*. So 3, from the specification, not from taste.
 *
 * It is flagged only on a **named** region. The arithmetic cannot tell a pair
 * that means something from two strings that happen to share a size, and a
 * `data-atelier` name is the nearest thing to someone saying this part is one
 * thing. On the specimen as a whole it is computed and not printed.
 *
 * And it does not reach the case the specification refuses outright: where the
 * *hue* is the meaning — green for valid against red for invalid — no ratio
 * rescues it, and no arithmetic here can tell that apart from emphasis.
 */
const CODING = 3

/** The checks `--only` can name. */
const CHECKS = ['contrast', 'clipping', 'occlusion', 'geometry', 'census'] as const
type Check = (typeof CHECKS)[number]

export async function read(argv: string[], cwd: string): Promise<void> {
  const { flags, positional } = parseArgs(argv, { booleans: ['json'] })
  const dir = requireAtelierDir(cwd)

  // Appended, so `studies[0]` still means the newest real round and a bare
  // `atelier read` still reads what you are working in.
  const studies = withProof(dir, discover(dir))
  const newest = studies[0]
  if (newest === undefined) throw new Error('no designs found — run `atelier new <study>` first')

  const ref = positional[0]
  const targets = targetsOf(studies, ref, newest.latest)

  const scope = asString(flags['scope']) ?? null
  const specimen = asString(flags['specimen']) ?? null
  const values = overridesFrom(asList(flags['set']).map((pair) => String(pair)))
  const css = asList(flags['css']).flatMap((entry) =>
    String(entry)
      .split(',')
      .map((name) => name.trim())
      .filter((name) => name !== ''),
  )
  const only = checkFrom(asString(flags['only']))

  /*
   * A round-scale tally does not attach itself to a thirty-token question.
   *
   * The census walks every element and counts distinct type sizes, colours, radii
   * and spacings, which is a statement about a whole design. Printing it under
   * `--scope header` would bury the four lines that were asked for.
   */
  const census = only === 'census' || (scope === null && only === null)

  const { baseUrl, stop } = await connect(dir)
  let browser: Browser | undefined
  const reports: { design: Design; report: ReadReport | null; errors: string[]; down: string[] }[] =
    []

  try {
    browser = await launch()
    for (const { design } of targets) {
      // Serial for the same reason `shot` is: one browser, and nothing here is
      // waiting on a human.
      // oxlint-disable-next-line eslint/no-await-in-loop
      const answer = await readDesign(browser, baseUrl, design.id, {
        values,
        scope,
        specimen,
        css,
        census,
      })
      reports.push({ design, ...answer })
    }
  } finally {
    await browser?.close()
    await stop()
  }

  const sections = reports.map(({ design, report, errors, down }) =>
    readOf(design, report, errors, down.length > 0, only),
  )
  const found = sections.flatMap((r) => r.found)
  /*
   * Non-zero when a design was not on screen to be read: those are its errors. Everything
   * else this reports is a warning, and reports do not fail — see the note at the top of the
   * file about why there is no gate here.
   */
  if (failed(found)) process.exitCode = 1

  if (flags['json'] === true) {
    const designs = reports.map(({ design, report }) => ({ design: design.id, report }))
    console.log(json({ designs, diagnostics: found }))
    return
  }
  const lines = sections.flatMap((r) => r.lines).slice(1)
  if (found.length > 0) lines.push('', ...diagnostics(found))
  lines.push('', summary(ref ?? newest.latest.id, found))
  console.log(formatReport(lines))
}

/**
 * Attach to a running gallery, or boot one.
 *
 * This is the difference between a habit and a chore, and it is why this command
 * probes where `atelier shot` deliberately does not. Getting a page open costs
 * about 700 ms of fixed overhead, which is noise once but not thirty times an
 * hour — and the argument that keeps `shot` on its own server does not reach
 * here. `shot` produces a picture to be trusted later, so a module graph that has
 * been accumulating HMR state for an hour is a real risk; `read` asks what the DOM
 * says *now*, which is a question about the running page rather than a record.
 */
async function connect(dir: string): Promise<{ baseUrl: string; stop: () => Promise<void> }> {
  const running = await findRunning(dir)
  if (running !== null) return { baseUrl: running, stop: async () => {} }

  const { server, url, host } = await startServer({ dir, port: 0 })
  // Not this command's failure when it rejects — see `check`: a design that
  // needs the host fails at the render stage with the reason, the rest run.
  await host.up.catch(() => {})
  return { baseUrl: url, stop: () => server.close() }
}

type Target = { round: Round; design: Design }

/**
 * A ref narrows, down to one design — the opposite of `atelier brief`, which
 * marks a named design and keeps its siblings.
 *
 * The difference is what each is for. A brief is about a round, and the
 * alternatives *are* the design question there, so dropping them to save tokens
 * trades away the comparison. A read is about one thing on screen that was just
 * changed, and its siblings are noise.
 *
 * There is no `--all`. It used to exist on `shot` and was read before the
 * positional, so a ref beside it was silently ignored and every round in the repo
 * got swept. A ref says which round you meant and costs one boot.
 */
function targetsOf(
  studies: ReturnType<typeof discover>,
  ref: string | undefined,
  fallback: Round,
): Target[] {
  if (ref === undefined) return fallback.designs.map((design) => ({ round: fallback, design }))

  const found = resolveRef(studies, ref)
  if (found === null) throw new Error(`no study or design matching "${ref}"`)
  // Name the round, not just the study: a bare ref silently means the latest one,
  // so "not found" is confusing without saying where it looked.
  if (found.missing !== null) {
    throw new Error(`"${found.missing}" is not in ${found.round?.id ?? found.study.id}`)
  }
  return found.design === null
    ? found.round.designs.map((design) => ({ round: found.round, design }))
    : [{ round: found.round, design: found.design }]
}

function checkFrom(raw: string | undefined): Check | null {
  if (raw === undefined) return null
  const found = CHECKS.find((check) => check === raw)
  if (found === undefined)
    throw new UsageError(`--only expects one of ${CHECKS.join(', ')}, got "${raw}"`)
  return found
}

/*
 * The two globals this file names inside `page.evaluate`, and nothing more.
 *
 * Declared locally rather than by adding "DOM" to `lib`, the same way
 * `src/cli/shot.ts` does it: a browser API that typechecks in the CLI is a crash
 * waiting to happen, so what is reachable here is exactly what is reached for.
 */
declare const window: {
  __atelierRead?: (options: Record<string, unknown>) => unknown
  __atelierFrame?: unknown
  __atelierLint?: string[]
  __atelierErrors?: string[]
  __atelierInject?: { missed?: string[] }
  __atelierSize?: number
  __atelierWidth?: number
}

declare const document: {
  /** Only the property `layOut` sets; this file has no DOM. */
  body: { style: { padding: string } }
}

type Ask = {
  values: Wire
  scope: string | null
  specimen: string | null
  css: string[]
  census: boolean
}

export async function readDesign(
  browser: Browser,
  baseUrl: string,
  designId: string,
  ask: Ask,
): Promise<{ report: ReadReport | null; errors: string[]; down: string[] }> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  const watched = watchPage(page)
  const errors: string[] = []

  try {
    const query = new URLSearchParams({ d: designId })
    if (Object.keys(ask.values).length > 0) query.set('s', encodeValues(ask.values))
    if (ask.specimen !== null) query.set('i', ask.specimen)

    await page.goto(`${baseUrl}/frame.html?${query.toString()}`, { waitUntil: 'load' })
    const ready = await page
      .waitForSelector('html[data-atelier-ready]', { timeout: 15_000 })
      .then(() => true)
      .catch(() => false)
    await page.waitForTimeout(150) // let fonts and transitions settle

    await layOut(page)
    await growToContent(page)

    const raw = await page
      .evaluate((options) => window.__atelierRead?.(options) ?? null, {
        scope: ask.scope,
        specimen: ask.specimen,
        css: ask.css,
        census: ask.census,
      })
      .catch((err: Error) => {
        errors.push(`read failed in the page — ${err.message}`)
        return null
      })

    const signals = await page
      .evaluate(() => ({
        errors: window.__atelierErrors ?? [],
        lint: window.__atelierLint ?? [],
        missed: window.__atelierInject?.missed ?? [],
      }))
      .catch(() => ({ errors: [], lint: [], missed: [] }))

    /*
     * Ordered and collapsed by `problemsOf`, which `check` and `shot` also use.
     *
     * Before that was shared, this printed every line it had: a design whose
     * manifest predates the current control types produced twenty-seven of them on
     * a command whose whole argument is that it costs forty tokens — and `check`
     * reported the same design in one line. Two answers to one question.
     */
    const problems = problemsOf({ ready, ...signals, watched })
    errors.push(...problems.lines)

    return { report: reportFrom(raw), errors, down: problems.blocking ? problems.lines : [] }
  } finally {
    await page.close()
  }
}

/**
 * Lay a widget out at the width it declared, before measuring it.
 *
 * A design rendered on its own — one specimen through `?i=`, or a design that is
 * simply one widget — has nothing constraining it, so a 260px field fills a 1280px
 * window and reports itself as 1280 wide. The same specimen inside its set reports
 * 260, because the paper around it has a width. One question, two answers, and
 * `app/frame.tsx` records having had to fix exactly that divergence once already
 * for `__atelierFrame`.
 *
 * So the window is narrowed to the declared width plus its padding, which is the
 * same two levers `captureDesign` pulls for the same reason — and it means a read
 * and a shot describe the same object.
 */
async function layOut(page: Page): Promise<void> {
  const frame = await page.evaluate(() => window.__atelierFrame ?? null).catch(() => null)

  /*
   * A fit is left alone, unlike a widget. It was laid out at the full cap on
   * purpose — that is what keeps its internal fractions resolving the way they
   * do in the app — so narrowing the window to what it happened to paint would
   * reflow the very thing being measured. The width is reported instead, from
   * the same measurement `atelier shot` crops to.
   */
  if (frame === 'fit') return

  if (!isObject(frame)) return

  const width = num(frame['width'])
  const pad = num(frame['pad'])
  if (width <= 0) return

  await page.setViewportSize({ width: width + pad * 2, height: 900 })
  await page.evaluate((p: number) => {
    document.body.style.padding = `${p}px`
  }, pad)
  await page.waitForTimeout(80)
}

/**
 * Grow the viewport to whatever the design turned out to be, before reading.
 *
 * Because `elementFromPoint` returns null outside the viewport — *silently* — and
 * a null hit reads as "something is covering this". A specimen sheet routinely
 * runs past 900px, so without this every text node below the fold would come back
 * occluded, which is a false positive attached to the tallest designs.
 *
 * Growing rather than scrolling: `position: sticky` and `fixed` move relative to
 * content under a scroll, so scrolling to reach a node changes the very stacking
 * the hit test is there to measure. This is the same dance `captureDesign` already
 * does for a widget.
 */
async function growToContent(page: Page): Promise<void> {
  const height = await page.evaluate(() => window.__atelierSize ?? 0).catch(() => 0)
  if (height <= 900) return
  // A ceiling, because a runaway design should not ask for a 200,000px window.
  await page.setViewportSize({ width: 1280, height: Math.min(height + 48, 8000) })
  await page.waitForTimeout(80)
}

/* ------------------------------------------------------------------------- *
 * Believing the page
 * ------------------------------------------------------------------------- */

/**
 * The report, believed only as far as it has been checked.
 *
 * The two halves cannot share a type — `src/` may not import from `app/`, and the
 * lint says so in three places — so what comes back over `page.evaluate` is
 * `unknown` and is narrowed here. Same arrangement as `injectionsOf` in
 * `src/cli/manifest.ts`.
 */
function reportFrom(raw: unknown): ReadReport | null {
  if (!isObject(raw)) return null
  return {
    design: str(raw['design']),
    specimens: Array.isArray(raw['specimens']) ? raw['specimens'].map(specimenFrom) : [],
    census: isObject(raw['census']) ? censusFrom(raw['census']) : null,
    notices: Array.isArray(raw['notices'])
      ? raw['notices'].filter(isObject).map((n) => ({
          kind: str(n['kind']),
          where: str(n['where']),
          detail: str(n['detail']),
        }))
      : [],
    skipped: strings(raw['skipped']),
    blind: strings(raw['blind']),
  }
}

function specimenFrom(raw: unknown): SpecimenRead {
  const r = isObject(raw) ? raw : {}
  const frame = isObject(r['frame']) ? r['frame'] : null
  return {
    key: nullableStr(r['key']),
    name: nullableStr(r['name']),
    frame:
      frame === null
        ? null
        : {
            width: num(frame['width']),
            ground: nullableStr(frame['ground']),
            groundSource: str(frame['groundSource']),
            // Every field the page sends has to be named here or it is dropped
            // at this boundary, silently — which is what this rebuild is for and
            // also its one hazard. `fit` was added to the walk and to the
            // printer and reached neither, reporting a fit as a widget with the
            // right number beside it.
            fit: frame['fit'] === true,
          },
    regions: Array.isArray(r['regions']) ? r['regions'].map(regionFrom) : [],
  }
}

function regionFrom(raw: unknown): RegionRead {
  const r = isObject(raw) ? raw : {}
  return {
    scope: nullableStr(r['scope']),
    index: num(r['index']),
    tag: str(r['tag']),
    box: boxFrom(r['box']),
    bg: str(r['bg']),
    over: str(r['over']),
    pad: nullableStr(r['pad']),
    gap: nullableStr(r['gap']),
    radius: nullableStr(r['radius']),
    css: isObject(r['css'])
      ? Object.fromEntries(Object.entries(r['css']).map(([k, v]) => [k, str(v)]))
      : {},
    text: Array.isArray(r['text']) ? r['text'].map(textFrom) : [],
    more: num(r['more']),
    coding: codingFrom(r['coding']),
  }
}

function codingFrom(raw: unknown): RegionRead['coding'] {
  if (!isObject(raw)) return null
  return {
    ratio: num(raw['ratio']),
    a: str(raw['a']),
    b: str(raw['b']),
    sample: str(raw['sample']),
  }
}

function textFrom(raw: unknown): TextRead {
  const r = isObject(raw) ? raw : {}
  const clipped = isObject(r['clipped']) ? r['clipped'] : null
  const occluded = isObject(r['occluded']) ? r['occluded'] : null
  const bounds = r['bounds']
  return {
    css: isObject(r['css'])
      ? Object.fromEntries(Object.entries(r['css']).map(([k, v]) => [k, str(v)]))
      : {},
    text: str(r['text']),
    tag: str(r['tag']),
    size: num(r['size']),
    weight: num(r['weight']),
    lines: num(r['lines']),
    box: boxFrom(r['box']),
    ink: str(r['ink']),
    declaredInk: str(r['declaredInk']),
    cue: str(r['cue']),
    backdrop: str(r['backdrop']),
    over: str(r['over']),
    ratio: typeof r['ratio'] === 'number' ? r['ratio'] : null,
    bounds: Array.isArray(bounds) && bounds.length === 2 ? [num(bounds[0]), num(bounds[1])] : null,
    clipped:
      clipped === null
        ? null
        : { axis: str(clipped['axis']), by: num(clipped['by']), kind: str(clipped['kind']) },
    occluded: occluded === null ? null : { by: str(occluded['by']), lines: str(occluded['lines']) },
    hidden: r['hidden'] === true,
    offscreen: r['offscreen'] === true,
  }
}

function censusFrom(
  raw: Record<string, unknown>,
): Record<string, { value: string; count: number }[]> {
  const census: Record<string, { value: string; count: number }[]> = {}
  for (const [axis, tallies] of Object.entries(raw)) {
    if (!Array.isArray(tallies)) continue
    census[axis] = tallies
      .filter(isObject)
      .map((t) => ({ value: str(t['value']), count: num(t['count']) }))
  }
  return census
}

const boxFrom = (raw: unknown): Box => {
  const r = isObject(raw) ? raw : {}
  return { x: num(r['x']), y: num(r['y']), width: num(r['width']), height: num(r['height']) }
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const nullableStr = (v: unknown): string | null => (typeof v === 'string' ? v : null)
const num = (v: unknown): number => (typeof v === 'number' ? v : 0)
const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : []

/* ------------------------------------------------------------------------- *
 * Printing
 * ------------------------------------------------------------------------- */

/** One design's section of the report, and what it found. */
interface Read {
  readonly lines: string[]
  readonly found: Diagnostic[]
}

function readOf(
  design: Design,
  report: ReadReport | null,
  errors: string[],
  down: boolean,
  only: Check | null,
): Read {
  // Not on screen is what `read` fails for; anything else the page said is worth fixing.
  const level = down ? 'error' : 'warning'
  const said: Diagnostic[] = [...new Set(errors)].map((message) => ({
    level,
    where: design.name,
    message,
  }))
  if (report === null) {
    return { lines: section(design.name, ['nothing to read'], []), found: said }
  }

  const regions = report.specimens.flatMap((s) => s.regions)
  // The common call: one region, right after changing it. Drawn flat, because the answer is
  // four lines and a table over four lines is a third of the cost of the question.
  const drawn = regions.some((r) => r.scope !== null)
    ? report.specimens.flatMap((specimen) =>
        specimen.regions.map((region) => regionOf(region, specimen, design, only)),
      )
    : [designOf(design, report, only)]

  const found = [
    ...drawn.flatMap((d) => d.found),
    ...noticesOf(report, design, only),
    ...report.skipped.map(
      (message): Diagnostic => ({ level: 'note', where: design.name, message }),
    ),
    ...said,
  ]
  return { lines: drawn.flatMap((d) => d.lines), found }
}

function regionOf(
  region: RegionRead,
  specimen: SpecimenRead,
  design: Design,
  only: Check | null,
): Read {
  const where = specimen.key === null ? region.scope : `${region.scope} · ${specimen.key}`
  const { box } = region
  const rows: [string, string][] = []
  if (only === null || only === 'geometry') {
    rows.push(['bg', `${region.bg}${region.over === 'colour' ? '' : `  (${region.over})`}`])
    if (region.pad !== null) rows.push(['pad', region.pad])
    if (region.gap !== null) rows.push(['gap', region.gap])
    if (region.radius !== null) rows.push(['radius', region.radius])
  }
  rows.push(...cssOf(region))
  const worst = worstOf(region.text)
  if (worst !== null && (only === null || only === 'contrast')) {
    const declared = worst.ink === worst.declaredInk ? '' : `  (declared ${worst.declaredInk})`
    rows.push(['ink', `${worst.ink}   ${ratioOf(worst)}${declared}`])
  }
  const found = flagsOf(
    region.text,
    `${design.name}/${specimen.key ?? region.scope ?? design.name}`,
    only,
  )
  const coding = region.coding
  if (coding !== null && region.scope !== null && (only === null || only === 'contrast')) {
    rows.push(['coding', `${coding.a} vs ${coding.b}   ${coding.ratio.toFixed(2)}:1`])
    if (coding.ratio < CODING) {
      found.push({
        level: 'warning',
        where: `${design.name}/${region.scope}`,
        message: `${coding.a} and ${coding.b} are told apart by colour alone, at ${coding.ratio.toFixed(2)}:1, under ${CODING}`,
      })
    }
  }
  rows.push(['text', summarise(region)])
  return {
    lines: section(
      where ?? design.name,
      [`${box.width}×${box.height} at ${box.x},${box.y}`],
      fields(rows),
    ),
    found,
  }
}

/**
 * What `--css` was asked for, taken from the text rather than only the box around it.
 *
 * A container inherits `font-family` from the page while the paragraph inside it declares
 * its own, so reporting the region alone answers a question nobody asked — and answers it
 * with a plausible wrong value, which is worse than not answering. Every distinct value
 * found is given, named by the text carrying it when there is more than one.
 */
function cssOf(region: RegionRead): [string, string][] {
  return Object.keys(region.css).flatMap((property): [string, string][] => {
    const seen = new Map<string, string[]>()
    const note = (value: string, who: string): void => {
      const held = seen.get(value)
      if (held === undefined) seen.set(value, [who])
      else if (held.length < 3) held.push(who)
    }
    note(region.css[property] ?? '', region.tag)
    for (const text of region.text) note(text.css[property] ?? '', `“${short(text.text, 18)}”`)
    const values = [...seen].filter(([value]) => value !== '')
    if (values.length === 0) return [[property, '— no such property']]
    return values.map(([value, who]) => [
      property,
      values.length === 1 ? value : `${value}   ← ${who.join(', ')}`,
    ])
  })
}

function designOf(design: Design, report: ReadReport, only: Check | null): Read {
  const specimens = report.specimens
  const first = specimens[0]
  const shape =
    first?.frame === null || first?.frame === undefined
      ? 'page'
      : first.frame.fit === true
        ? // Measured rather than declared, so the number is an outcome. Named so
          // it cannot be read as a width someone chose.
          `fit, ${first.frame.width}px`
        : `widget, ${first.frame.width}px${first.frame.groundSource === 'themed' ? ' (themed ground)' : ''}`
  const count = specimens.length
  const body: string[] = []

  if (only === null || only === 'contrast' || only === 'geometry' || only === 'clipping') {
    const rows = specimens.flatMap((specimen) => {
      const region = specimen.regions[0]
      if (region === undefined) return []
      const worst = worstOf(region.text)
      return [
        [
          specimen.key ?? design.name,
          `${region.box.width}×${region.box.height}`,
          String(region.text.length + region.more),
          worst === null ? '—' : ratioOf(worst),
          notesFor(region, worst),
        ],
      ]
    })
    if (rows.length > 0) {
      body.push(...table(['specimen', 'box', 'nodes', 'min contrast', 'notes'], rows))
    }
  }
  if (report.census !== null && (only === null || only === 'census')) {
    body.push(...censusOf(report.census))
  }
  const found = specimens.flatMap((specimen) =>
    flagsOf(
      specimen.regions.flatMap((r) => r.text),
      specimen.key === null ? design.name : `${design.name}/${specimen.key}`,
      only,
    ),
  )
  const lines = section(design.name, [`${count} specimen${count === 1 ? '' : 's'}`, shape], body)
  return { lines, found }
}

/**
 * The distinct values a design actually used, worst offender first.
 *
 * Tallies rather than a count, because the outlier is the finding: one 13px among a
 * design's 12, 14 and 16 is the thing to look at, and "4 distinct sizes" hides exactly
 * that.
 */
function censusOf(census: Record<string, { value: string; count: number }[]>): string[] {
  const interesting = Object.entries(census).filter(([, tallies]) => tallies.length > 0)
  if (interesting.length === 0) return []
  const rows = interesting.map(([axis, tallies]): [string, string] => {
    const shown = tallies
      .slice(0, 6)
      .map((t) => `${t.value}×${t.count}`)
      .join('  ')
    const rest = tallies.length > 6 ? `  +${tallies.length - 6} more` : ''
    return [axis, `${String(tallies.length).padStart(2)}   ${shown}${rest}`]
  })
  return section('distinct values', [], fields(rows))
}

/**
 * The advisory findings, as warnings at the specimen that carries them.
 *
 * Everything here is deterministic and costs nothing once the page is open, so it is
 * computed whether or not anyone asked and reported beside the answer. The value is that
 * attention gets pointed at something there was no reason to look for while busy
 * confirming the header went red.
 *
 * **Warnings and nothing more** — no exit code, nothing blocked. A false positive in a
 * report is a line you skip; a false positive in a gate is work. That distinction is why
 * VISER and Verve exist at all, and why Siteimprove withdrew its clipping rule.
 */
function flagsOf(texts: TextRead[], where: string, only: Check | null): Diagnostic[] {
  const wants = (check: Check): boolean => only === null || only === check
  const found: Diagnostic[] = []
  const warn = (message: string): void => {
    found.push({ level: 'warning', where, message })
  }
  for (const text of texts) {
    const floor = floorOf(text)
    if (wants('contrast') && floor !== null && floor < AA && !text.hidden) {
      const why =
        text.ink === text.declaredInk ? '' : ` (painted ${text.ink}, declared ${text.declaredInk})`
      const over = text.over === 'colour' ? `on ${text.backdrop}` : `across a ${text.over}`
      warn(`“${text.text}” is ${ratioOf(text)} ${over}${why}`)
    }
    // Only the kind nobody declared. `text-overflow: ellipsis` is the design saying it
    // meant this, and flagging it would be noise on a design working as written — which is
    // the whole reason the walk reports a kind and not a boolean.
    if (wants('clipping') && text.clipped?.kind === 'hidden') {
      warn(`“${text.text}” is cut off by ${text.clipped.by}px with no ellipsis or scroll`)
    }
    if (wants('occlusion') && text.occluded !== null) {
      warn(`“${text.text}” is covered by ${text.occluded.by} on ${text.occluded.lines} lines`)
    }
  }
  return found
}

/** What the walk noticed that belongs to no one text node, where it said it was. */
function noticesOf(report: ReadReport, design: Design, only: Check | null): Diagnostic[] {
  const wants = (check: Check): boolean => only === null || only === check
  return report.notices.flatMap((notice): Diagnostic[] => {
    // Occlusion is said per text node, in `flagsOf`.
    if (notice.kind === 'occluded') return []
    if (notice.kind === 'zero-box' && !wants('geometry')) return []
    // A notice names the design by its id when it is about the whole design: its name says that.
    const where = notice.where === '' || notice.where === design.id ? design.name : notice.where
    return [{ level: 'warning', where, message: notice.detail }]
  })
}

/**
 * The text node with the least contrast — the one worth naming for a region.
 *
 * A gradient answers with a range rather than a number, and it is ranked on the
 * *bottom* of that range: what matters about text crossing white to near-black is
 * the end where it disappears, not the average.
 */
function worstOf(texts: TextRead[]): TextRead | null {
  let worst: TextRead | null = null
  for (const text of texts) {
    if (text.hidden) continue
    const value = floorOf(text)
    if (value === null) continue
    const held = worst === null ? null : floorOf(worst)
    if (held === null || value < held) worst = text
  }
  return worst
}

/** The worst ratio a node could have: the number, or the low end of its range. */
const floorOf = (text: TextRead): number | null => text.bounds?.[0] ?? text.ratio

const ratioOf = (text: TextRead): string =>
  text.bounds === null
    ? `${text.ratio === null ? '—' : text.ratio.toFixed(2)}:1`
    : `${text.bounds[0].toFixed(2)}–${text.bounds[1].toFixed(2)}:1`

function summarise(region: RegionRead): string {
  const nodes = region.text.length + region.more
  const clipped = region.text.filter((t) => t.clipped !== null)
  if (nodes === 0) return `no text`
  if (clipped.length === 0) return `${nodes} text node${nodes === 1 ? '' : 's'}, none clipped`
  const kinds = [...new Set(clipped.map((t) => t.clipped?.kind))].join(', ')
  return `${nodes} text node${nodes === 1 ? '' : 's'}, ${clipped.length} clipped (${kinds})`
}

function notesFor(region: RegionRead, worst: TextRead | null): string {
  const notes: string[] = []
  if (worst !== null) notes.push(short(worst.text, 16))
  const clipped = region.text.find((t) => t.clipped !== null)
  if (clipped?.clipped !== undefined && clipped.clipped !== null) {
    notes.push(`clipped: ${short(clipped.text, 14)} (${clipped.clipped.kind})`)
  }
  const floor = worst === null ? null : floorOf(worst)
  if (floor !== null && floor < AA) notes.push(`below ${AA}`)
  return notes.join('   ')
}
