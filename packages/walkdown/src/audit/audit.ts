import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Page as Tab } from 'playwright'
import { PAGE_ASSETS } from '../html/page.ts'
import type { Page, View } from '../view/model.ts'
import { TOP } from '../view/model.ts'
import type { DefectKind, Found } from './defects.ts'
import { readFound } from './defects.ts'
import { launch } from './launch.ts'

/*
 * `walkdown audit`: a built page opened headless at desk width, every claim page in it
 * visited — the top page, then each drawer in the view model's order — and on each one the
 * leaves shown, the probe run and every figure screenshotted.
 *
 * The walk follows the view model's page tree and clicks the page's own rows, rather than
 * crawling the DOM: the tree says what opens from where, and a crawl would have to guess
 * which buttons are rows. The pages come parent first, depth first, so the next page's
 * parent is always on the stack of drawers the last one left open.
 */

/** Desk width, as the page is designed at. A phone pass is not asked for. */
export const DESK = { width: 1440, height: 900 } as const

/** Where the probe is bundled: beside the page's own script. */
export const PROBE = path.join(PAGE_ASSETS, 'audit.js')

/** A defect, placed: the claim page it is on and the screenshot of its figure. */
export interface Defect {
  readonly kind: DefectKind
  /** The claim page's address: its claim's id. */
  readonly page: string
  /** 1-based among the page's figures, with its type; null outside a figure. */
  readonly figure: { readonly n: number; readonly type: string } | null
  /** The lens picked and the payload stage open, `lens edited · sheet at 2`; null as opened. */
  readonly state: string | null
  readonly detail: string
  /** The figure's PNG, or null outside a figure. */
  readonly shot: string | null
}

export interface Shot {
  readonly page: string
  readonly n: number
  readonly type: string
  /** As a defect's: null for the figure as the page opens. */
  readonly state: string | null
  readonly file: string
}

export interface AuditReport {
  readonly pages: number
  readonly shots: readonly Shot[]
  readonly defects: readonly Defect[]
}

/** The probe's source, or an error that says how to make it. */
export function readProbe(file: string = PROBE): string {
  if (!fs.existsSync(file)) {
    throw new Error(`the audit probe is not bundled: ${file} is missing. Run \`pnpm bundle\``)
  }
  return fs.readFileSync(file, 'utf8')
}

/** A CSS attribute value, quoted. */
const quoted = (s: string): string => `"${s.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`

/** The element a claim page is drawn in: `main` for the top page, its drawer otherwise. */
export const containerOf = (id: string): string =>
  id === TOP ? 'main' : `[data-drawer=${quoted(id)}]`

/**
 * `f` over `items` one at a time, in order. A browser walk is sequential by nature, since
 * each click acts on the page the last one left, so this is that loop written as a chain.
 */
function inTurn<T, R>(items: readonly T[], f: (item: T, i: number) => Promise<R>): Promise<R[]> {
  return items.reduce<Promise<R[]>>(
    (done, item, i) => done.then(async (out) => [...out, await f(item, i)]),
    Promise.resolve([]),
  )
}

const upTo = (n: number): number[] => Array.from({ length: n }, (_, i) => i)

/** Everything the probe reports inside `root`, the maps included. */
export async function probe(tab: Tab, root: string): Promise<Found[]> {
  const call = (fn: string, ...args: number[]): Promise<unknown> =>
    tab.evaluate(`window.walkdownAudit.${fn}(${[JSON.stringify(root), ...args].join(', ')})`)
  const all = readFound(await call('probe'))
  const maps = await call('maps')
  const onMaps = await inTurn(upTo(typeof maps === 'number' ? maps : 0), async (i) => {
    await call('showMap', i)
    await settle(tab)
    return readFound(await call('probeMap', i))
  })
  return [...all, ...onMaps.flat()]
}

/**
 * Fonts in, two frames drawn, and the map's glide to its step (300ms) finished: a
 * measurement before then measures a page nobody sees.
 */
async function settle(tab: Tab): Promise<void> {
  await tab.evaluate(
    'document.fonts.ready.then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))',
  )
  await tab.waitForTimeout(350)
}

/**
 * Opens a page this tab already shows the parent of, by clicking its row there, or the
 * label step that opens it, which is the only way in to a claim a label names.
 */
async function clickInto(tab: Tab, parent: string, page: Page): Promise<void> {
  const claim = quoted(page.address)
  await tab
    .locator(containerOf(parent))
    .locator(
      `:is(:is([data-row=${claim}], article[data-step=${claim}]) > button, button[data-opens=${quoted(page.id)}])`,
    )
    .first()
    .click()
  await tab.locator(containerOf(page.id)).waitFor()
}

/**
 * Opens `page` from wherever the last one left the stack: back down to its parent by the
 * parent's spine, then its row. A spine the layout dropped means starting from the top.
 */
async function open(tab: Tab, pages: ReadonlyMap<string, Page>, stack: string[], page: Page) {
  const parent = page.parent?.page ?? TOP
  const level = stack.indexOf(parent)
  const spine = tab.locator(`[data-spine="${level}"]`)
  if (level >= 0 && level < stack.length - 1 && (await spine.count()) > 0) {
    await spine.click()
    stack.splice(level + 1)
  } else if (level < 0 || level < stack.length - 1) {
    await tab.reload()
    stack.splice(1)
    await inTurn(chainOf(pages, parent).slice(1), async (up) => {
      await clickInto(tab, stack.at(-1) ?? TOP, up)
      stack.push(up.id)
    })
  }
  await clickInto(tab, parent, page)
  stack.push(page.id)
}

function chainOf(pages: ReadonlyMap<string, Page>, id: string): Page[] {
  const out: Page[] = []
  for (let at = pages.get(id); at !== undefined; at = pages.get(at.parent?.page ?? '')) {
    out.unshift(at)
  }
  return out
}

/**
 * Shows every leaf's markdown in place: a leaf's row opens nothing, but what it shows is
 * drawn. Each click opens one leaf, so the first shut one is always the next; `left` stops
 * a leaf that will not open from holding the walk forever.
 */
async function showLeaves(tab: Tab, root: string, left = 500): Promise<void> {
  const shut = tab.locator(root).locator('button[aria-expanded="false"]').first()
  if (left === 0 || (await shut.count()) === 0) return
  await shut.click()
  await showLeaves(tab, root, left - 1)
}

const slug = (s: string): string => s.replaceAll(/[^\w.-]+/g, '-')

interface Box {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  /** The figure's whole height, of which `height` is the part in its window. */
  readonly whole: number
}

/** The probe's answer about a figure's box, narrowed. */
function boxOf(raw: unknown): Box | null {
  if (typeof raw !== 'object' || raw === null) return null
  const n = (key: string): number => {
    const v: unknown = Reflect.get(raw, key)
    return typeof v === 'number' ? v : 0
  }
  return { x: n('x'), y: n('y'), width: n('width'), height: n('height'), whole: n('whole') }
}

/**
 * A figure scrolled to the top of the window it scrolls in and shot there. One taller
 * than that window is shot on a viewport stretched to hold it, except a flow: a branching
 * flow's map fills the window's height, so stretching it would shoot a map nobody sees.
 * A flow is shot as far as the window reaches.
 */
async function shootOne(tab: Tab, root: string, i: number, type: string, file: string) {
  const at = async (fn: string): Promise<Box | null> => {
    await tab.evaluate(`window.walkdownAudit.showFigure(${JSON.stringify(root)}, ${i})`)
    await settle(tab)
    return boxOf(await tab.evaluate(`window.walkdownAudit.${fn}(${JSON.stringify(root)}, ${i})`))
  }
  const box = await at('figureBox')
  const tall = box !== null && type !== 'flow' && box.whole > box.height + 1
  if (tall) await tab.setViewportSize({ ...DESK, height: Math.ceil(box.whole) + DESK.height })
  const shot = tall ? await at('figureBox') : box
  if (shot !== null) await tab.screenshot({ path: file, clip: shot })
  if (tall) await tab.setViewportSize(DESK)
  return shot !== null
}

async function shoot(tab: Tab, root: string, n: number, page: Page, out: string) {
  const figures = tab.locator(root).locator('[data-figure]')
  const taken = await inTurn(upTo(await figures.count()), async (i): Promise<Shot[]> => {
    const type = (await figures.nth(i).getAttribute('data-figure')) ?? 'figure'
    const name = `${String(n).padStart(2, '0')}-${slug(page.address)}-${i + 1}-${type}.png`
    const file = path.join(out, name)
    const shot = await shootOne(tab, root, i, type, file)
    return shot ? [{ page: page.address, n: i + 1, type, state: null, file }] : []
  })
  return taken.flat()
}

/**
 * Audits a built page at `html` whose view is `view`, writing one PNG per figure into
 * `out`. It reports what it finds and never throws for a defect.
 */
export async function auditPage(html: string, view: View, out: string): Promise<AuditReport> {
  const script = readProbe()
  fs.mkdirSync(out, { recursive: true })
  const browser = await launch()
  try {
    const tab = await browser.newPage({ viewport: DESK })
    // Before the page's own script, on every load: a reload starts the walk over.
    await tab.addInitScript({ content: script })
    await tab.goto(pathToFileURL(html).href)
    const pages = new Map(view.pages.map((p) => [p.id, p]))
    const stack = [TOP]
    const each = await inTurn(view.pages, async (page, n) => {
      if (page.id !== TOP) await open(tab, pages, stack, page)
      const root = containerOf(page.id)
      await showLeaves(tab, root)
      await settle(tab)
      const found = await probe(tab, root)
      const shots = await shoot(tab, root, n, page, out)
      const states = await flowStates(tab, root, n, page, out)
      return {
        shots: [...shots, ...states.flatMap((s) => s.shots)],
        defects: once([
          ...found.map((f) => place(f, page, shots)),
          ...states.flatMap((s) => s.defects),
        ]),
      }
    })
    return {
      pages: view.pages.length,
      shots: each.flatMap((e) => e.shots),
      defects: each.flatMap((e) => e.defects),
    }
  } finally {
    await browser.close()
  }
}

function place(f: Found, page: Page, shots: readonly Shot[]): Defect {
  const shot = shots.find((s) => s.n === (f.figure ?? -1) + 1)
  return {
    kind: f.kind,
    page: page.address,
    figure: shot === undefined ? null : { n: shot.n, type: shot.type },
    state: shot?.state ?? null,
    detail: f.detail,
    shot: shot?.file ?? null,
  }
}

/**
 * Each defect once: one the page has as it opens is still there under every lens, and is
 * reported where it was first seen.
 */
function once(defects: readonly Defect[]): Defect[] {
  const seen = new Set<string>()
  return defects.filter((d) => {
    const key = [d.kind, d.figure?.n ?? '', d.detail].join('\n')
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

interface Taken {
  readonly shots: readonly Shot[]
  readonly defects: readonly Defect[]
}

/**
 * Every flow on the page in the states the page opens it in none of: each lens after the
 * first picked, and under every lens each stop of its payload's sheet, from `in` to the
 * last stage. A lens lights and fades other hops and labels, and a sheet covers half the
 * flow, so each is a drawing of its own and is probed and shot as one. The flow is left
 * as it opened, on its first lens with no sheet, for the walk to go on from.
 *
 * Clicks are dispatched rather than made: a map pans, so a mark on a station may be
 * outside its window, and the sheet is drawn over the steps.
 */
async function flowStates(tab: Tab, root: string, n: number, page: Page, out: string) {
  const figures = tab.locator(root).locator('[data-figure]')
  const types = await inTurn(upTo(await figures.count()), (i) =>
    figures.nth(i).getAttribute('data-figure'),
  )
  const flows = upTo(types.length).filter((i) => types[i] === 'flow')
  const each = await inTurn(flows, async (i): Promise<Taken[]> => {
    const figure = figures.nth(i)
    const capture = async (state: string): Promise<Taken> => {
      await settle(tab)
      const found = (await probe(tab, root)).filter((f) => f.figure === i)
      const file = path.join(
        out,
        `${String(n).padStart(2, '0')}-${slug(page.address)}-${i + 1}-flow-${slug(state)}.png`,
      )
      const shot = await shootOne(tab, root, i, 'flow', file)
      const shots = shot ? [{ page: page.address, n: i + 1, type: 'flow', state, file }] : []
      return { shots, defects: found.map((f) => place(f, page, shots)) }
    }
    const buttons = figure.locator('[data-lenses] > button')
    const names = await buttons.allTextContents()
    // A flow with no lenses written is its one lens, which may still carry a payload.
    const lenses = names.length === 0 ? [null] : names
    const taken = await inTurn(lenses, async (name, j): Promise<Taken[]> => {
      const lens = name === null ? null : `lens ${name}`
      if (j > 0) await buttons.nth(j).dispatchEvent('click')
      const picked = lens === null || j === 0 ? [] : [await capture(lens)]
      const mark = figure.locator('[data-payload-mark]').first()
      if ((await mark.count()) === 0) return picked
      await mark.dispatchEvent('click')
      const stops = figure.locator('[data-payload-sheet] [data-route] button:not([disabled])')
      const tags = await stops.allTextContents()
      const sheet = await inTurn(tags, async (tag, k) => {
        await stops.nth(k).dispatchEvent('click')
        // A step round a loop is two stops with one tag; the second is its second pass.
        const pass = tags.slice(0, k + 1).filter((t) => t === tag).length
        const at = `sheet at ${tag}${pass > 1 ? ` pass ${pass}` : ''}`
        return capture(lens === null ? at : `${lens} · ${at}`)
      })
      await figure.locator('[aria-label="Close the payload"]').dispatchEvent('click')
      return [...picked, ...sheet]
    })
    if (names.length > 1) await buttons.nth(0).dispatchEvent('click')
    await settle(tab)
    return taken.flat()
  })
  return each.flat()
}
