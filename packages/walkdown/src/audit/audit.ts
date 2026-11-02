import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Page as Tab } from 'playwright'
import { PAGE_ASSETS } from '../html/page.ts'
import type { Page, View } from '../view/model.ts'
import { outcomeWalks } from '../view/model.ts'
import type { DefectKind, Found } from './defects.ts'
import { readFound } from './defects.ts'
import { launch } from './launch.ts'

/*
 * `walkdown audit`: a built page opened headless at desk width, every claim page in it
 * visited — the top page, then each page under it in the view model's order — and on each
 * one the leaves shown, the probe run and every figure screenshotted.
 *
 * The walk takes its pages from the view model and opens each by its address, rather than
 * crawling the DOM: every page has one, so nothing is clicked to reach it, and a crawl
 * would have to guess which buttons are rows.
 */

/**
 * Desk width, as the page is designed at. Only an atlas is walked at a phone's width too
 * (`atlasStates`): its rail becomes a row of chips there, a layout of its own.
 */
export const DESK = { width: 1440, height: 900 } as const

/** A phone's window, as the entries-figure round drew it. */
export const PHONE = { width: 390, height: 844 } as const

/** Where the probe is bundled: beside the page's own script. */
export const PROBE = path.join(PAGE_ASSETS, 'audit.js')

/** A defect, placed: the claim page it is on and the screenshot of its figure. */
export interface Defect {
  readonly kind: DefectKind
  /** The claim page's address: its claim's id. */
  readonly page: string
  /** 1-based among the page's figures, with its type; null outside a figure. */
  readonly figure: { readonly n: number; readonly type: string } | null
  /**
   * The lens picked, `lens edited`, or the outcome a walkthrough was walked to, `walk to
   * exact`; null for the figure as the page opens it.
   */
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

/**
 * The element every claim page is drawn in. A page replaces the one before it in `main`,
 * and the outline beside it holds no figure.
 */
export const PAGE_ROOT = 'main'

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
 * Opens a page by its address, as a reader following a link does: the top page has none,
 * and every other page is `#` and its claim's id. The page it draws says which it is by
 * `data-page`, so the walk waits for that rather than for time.
 */
async function open(tab: Tab, page: Page): Promise<void> {
  const hash = page.kind === 'top' ? '' : `#${encodeURIComponent(page.id)}`
  await tab.evaluate(`location.hash = ${JSON.stringify(hash)}`)
  await tab.locator(`${PAGE_ROOT} [data-page=${quoted(page.id)}]`).waitFor()
}

/** A CSS attribute value, quoted. */
const quoted = (s: string): string => `"${s.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`

/**
 * Shows every leaf's markdown in place: a leaf's row opens nothing, but what it shows is
 * drawn. Each click opens one leaf, so the first shut one is always the next; `left` stops
 * a leaf that will not open from holding the walk forever.
 *
 * The click lands in the row's top-left padding, not at its centre as Playwright's does:
 * the centre may be a glossary term, whose hover card holds the click up and whose own
 * click opens the glossary page rather than the leaf. Every row pads its top.
 */
export async function showLeaves(tab: Tab, root: string, left = 500): Promise<void> {
  // A guide's rows are not leaves: one is open at a time, so opening each in turn would
  // never run out of shut ones. `guideStates` opens them.
  const shut = tab
    .locator(root)
    .locator('button[aria-expanded="false"]:not([data-guide] *)')
    .first()
  if (left === 0 || (await shut.count()) === 0) return
  await shut.click({ position: { x: 2, y: 2 } })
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
async function shootOne(
  tab: Tab,
  root: string,
  i: number,
  type: string,
  {
    file,
    size = DESK,
  }: { file: string; size?: { readonly width: number; readonly height: number } },
) {
  const at = async (fn: string): Promise<Box | null> => {
    await tab.evaluate(`window.walkdownAudit.showFigure(${JSON.stringify(root)}, ${i})`)
    await settle(tab)
    return boxOf(await tab.evaluate(`window.walkdownAudit.${fn}(${JSON.stringify(root)}, ${i})`))
  }
  const box = await at('figureBox')
  const tall = box !== null && type !== 'flow' && box.whole > box.height + 1
  if (tall) await tab.setViewportSize({ ...size, height: Math.ceil(box.whole) + size.height })
  const shot = tall ? await at('figureBox') : box
  if (shot !== null) await tab.screenshot({ path: file, clip: shot })
  if (tall) await tab.setViewportSize(size)
  return shot !== null
}

async function shoot(tab: Tab, root: string, n: number, page: Page, out: string) {
  const figures = tab.locator(root).locator('[data-figure]')
  const taken = await inTurn(upTo(await figures.count()), async (i): Promise<Shot[]> => {
    const type = (await figures.nth(i).getAttribute('data-figure')) ?? 'figure'
    const name = `${String(n).padStart(2, '0')}-${slug(page.address)}-${i + 1}-${type}.png`
    const file = path.join(out, name)
    const shot = await shootOne(tab, root, i, type, { file })
    return shot ? [{ page: page.address, n: i + 1, type, state: null, file }] : []
  })
  return taken.flat()
}

/**
 * Audits a built page at `html` whose view is `view`, writing one PNG per figure into
 * `out`. It reports what it finds and never throws for a defect. `note` hears which
 * browser drew the shots when it is not Playwright's own.
 */
export async function auditPage(
  html: string,
  view: View,
  out: string,
  note?: (line: string) => void,
): Promise<AuditReport> {
  const script = readProbe()
  fs.mkdirSync(out, { recursive: true })
  const browser = await launch(note)
  try {
    const tab = await browser.newPage({ viewport: DESK })
    // Before the page's own script, on every load: a reload starts the walk over.
    await tab.addInitScript({ content: script })
    await tab.goto(pathToFileURL(html).href)
    const each = await inTurn(view.pages, async (page, n) => {
      await open(tab, page)
      const root = PAGE_ROOT
      await showLeaves(tab, root)
      await settle(tab)
      const found = await probe(tab, root)
      const shots = await shoot(tab, root, n, page, out)
      const states = [
        ...(await flowStates(tab, root, n, page, out)),
        ...(await walkStates(tab, root, n, page, out)),
        ...(await atlasStates(tab, root, n, page, out)),
        ...(await guideStates(tab, root, n, page, out)),
      ]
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
 * Every flow on the page under each lens after the first, which the page opens on. A lens
 * lights and fades other hops and labels on the map, and draws other steps and stages in
 * the column, so each is a drawing of its own and is probed and shot as one. The flow is
 * left as it opened, on its first lens, for the walk to go on from.
 *
 * Clicks are dispatched rather than made: the lens strip is pinned, and may sit over
 * something else when the walk reaches it.
 */
async function flowStates(tab: Tab, root: string, n: number, page: Page, out: string) {
  const figures = tab.locator(root).locator('[data-figure]')
  const types = await inTurn(upTo(await figures.count()), (i) =>
    figures.nth(i).getAttribute('data-figure'),
  )
  const flows = upTo(types.length).filter((i) => types[i] === 'flow')
  const each = await inTurn(flows, async (i): Promise<Taken[]> => {
    const figure = figures.nth(i)
    const buttons = figure.locator('[data-lenses] > button')
    const names = await buttons.allTextContents()
    const taken = await inTurn(names.slice(1), async (name, j): Promise<Taken> => {
      await buttons.nth(j + 1).dispatchEvent('click')
      await settle(tab)
      const state = `lens ${name}`
      const found = (await probe(tab, root)).filter((f) => f.figure === i)
      const file = path.join(
        out,
        `${String(n).padStart(2, '0')}-${slug(page.address)}-${i + 1}-flow-${slug(state)}.png`,
      )
      const shot = await shootOne(tab, root, i, 'flow', { file })
      const shots = shot ? [{ page: page.address, n: i + 1, type: 'flow', state, file }] : []
      return { shots, defects: found.map((f) => place(f, page, shots)) }
    })
    if (names.length > 1) await buttons.nth(0).dispatchEvent('click')
    await settle(tab)
    return taken
  })
  return each.flat()
}

/**
 * Every walkthrough on the page walked to each of its outcomes, by the first way there
 * (`outcomeWalks`), and probed and shot there: each outcome draws its own step, example and
 * pinned table. The walk starts again from the start for each, from the trail, and is left
 * at the start for the walk to go on from. Clicks are dispatched, as a lens's are.
 */
async function walkStates(tab: Tab, root: string, n: number, page: Page, out: string) {
  const figures = tab.locator(root).locator('[data-figure]')
  const types = await inTurn(upTo(await figures.count()), (i) =>
    figures.nth(i).getAttribute('data-figure'),
  )
  const at = upTo(types.length).filter((i) => types[i] === 'walkthrough')
  const walks = page.body.flatMap((b) => (b.kind === 'walkthrough' ? [b.walk] : []))
  const each = await inTurn(at, async (i, k): Promise<Taken[]> => {
    const walk = walks[k]
    if (walk === undefined) return []
    const figure = figures.nth(i)
    const restart = async () => {
      const start = figure.locator('[data-trail-step]').first()
      if ((await start.count()) > 0) await start.dispatchEvent('click')
      await settle(tab)
    }
    const taken = await inTurn(outcomeWalks(walk), async ({ outcome, path: route }) => {
      await restart()
      await inTurn(route.slice(1), async (to) => {
        await figure.locator(`[data-option=${JSON.stringify(to)}]`).dispatchEvent('click')
        await settle(tab)
      })
      const state = `walk to ${outcome}`
      const found = (await probe(tab, root)).filter((f) => f.figure === i)
      const file = path.join(
        out,
        `${String(n).padStart(2, '0')}-${slug(page.address)}-${i + 1}-walkthrough-${slug(state)}.png`,
      )
      const shot = await shootOne(tab, root, i, 'walkthrough', { file })
      const shots = shot ? [{ page: page.address, n: i + 1, type: 'walkthrough', state, file }] : []
      return { shots, defects: found.map((f) => place(f, page, shots)) }
    })
    await restart()
    return taken
  })
  return each.flat()
}

/** How far the page runs past the window's right edge, in pixels: 0 when it does not. */
async function overrun(tab: Tab): Promise<number> {
  const over: unknown = await tab.evaluate(
    'document.documentElement.scrollWidth - document.documentElement.clientWidth',
  )
  return typeof over === 'number' ? Math.max(0, over) : 0
}

/**
 * Every atlas on the page with each of its entries picked, and probed and shot there: each
 * entry draws its own card. Then the same at a phone's width, where the rail is a row of
 * chips, with the page checked for scrolling sideways. The atlas is left on its first entry,
 * at desk width, for the walk to go on from. Clicks are dispatched, as a lens's are: at
 * either width one of the two ways to pick is not drawn.
 */
async function atlasStates(tab: Tab, root: string, n: number, page: Page, out: string) {
  const figures = tab.locator(root).locator('[data-figure]')
  const types = await inTurn(upTo(await figures.count()), (i) =>
    figures.nth(i).getAttribute('data-figure'),
  )
  const atlases = upTo(types.length).filter((i) => types[i] === 'atlas')
  const each = await inTurn(atlases, async (i): Promise<Taken[]> => {
    const figure = figures.nth(i)
    const names = figure.locator('[data-entry]')
    const chips = figure.locator('[data-chip]')
    const ids = await inTurn(upTo(await names.count()), async (k) =>
      String(await names.nth(k).getAttribute('data-entry')),
    )
    const take = async (
      state: string,
      size: typeof DESK | typeof PHONE,
      extra: readonly Found[],
    ): Promise<Taken> => {
      const found = [...(await probe(tab, root)).filter((f) => f.figure === i), ...extra]
      const file = path.join(
        out,
        `${String(n).padStart(2, '0')}-${slug(page.address)}-${i + 1}-atlas-${slug(state)}.png`,
      )
      const shot = await shootOne(tab, root, i, 'atlas', { file, size })
      const shots = shot ? [{ page: page.address, n: i + 1, type: 'atlas', state, file }] : []
      return { shots, defects: found.map((f) => place(f, page, shots)) }
    }
    const desk = await inTurn(ids.slice(1), async (id, k) => {
      await names.nth(k + 1).dispatchEvent('click')
      await settle(tab)
      return take(`entry ${id}`, DESK, [])
    })
    await tab.setViewportSize(PHONE)
    const phone = await inTurn(ids, async (id, k) => {
      await chips.nth(k).dispatchEvent('click')
      await settle(tab)
      const over = await overrun(tab)
      const wide: Found[] =
        over === 0
          ? []
          : [
              {
                kind: 'sideways-scroll',
                figure: i,
                detail: `the page runs ${over}px past a ${PHONE.width}px window`,
              },
            ]
      return take(`phone, entry ${id}`, PHONE, wide)
    })
    await chips.nth(0).dispatchEvent('click')
    await tab.setViewportSize(DESK)
    await settle(tab)
    return [...desk, ...phone]
  })
  return each.flat()
}

/**
 * A guide with each claim it opens in place and each of its files opened in turn, and
 * probed and shot there: at rest the guide draws no figure, so its frames are seen only
 * open. One is open at a time, so opening the next closes the last, and the last is closed
 * for the walk to go on from. Clicks are dispatched, as a lens's are: a concept's header
 * sticks, and may sit over the row.
 */
async function guideStates(tab: Tab, root: string, n: number, page: Page, out: string) {
  if (page.guide === null) return []
  const rows = tab.locator(root).locator('[data-guide] [data-guide-opens]')
  const each = await inTurn(upTo(await rows.count()), async (k): Promise<Taken> => {
    const row = rows.nth(k)
    const holder = row.locator('xpath=..')
    const name =
      (await holder.getAttribute('data-guide-row')) ??
      (await holder.getAttribute('data-guide-file')) ??
      String(k)
    const state = `${(await row.getAttribute('data-guide-opens')) ?? 'row'} ${name}`
    await row.dispatchEvent('click')
    await settle(tab)
    const figures = tab.locator(root).locator('[data-figure]')
    const inside = await inTurn(
      upTo(await figures.count()),
      async (i) => (await figures.nth(i).locator('xpath=ancestor::*[@data-frame]').count()) > 0,
    )
    const at = upTo(inside.length).filter((i) => inside[i] === true)
    const found = (await probe(tab, root)).filter((f) => f.figure !== null && at.includes(f.figure))
    const shots = await inTurn(at, async (i): Promise<Shot[]> => {
      const type = (await figures.nth(i).getAttribute('data-figure')) ?? 'figure'
      const file = path.join(
        out,
        `${String(n).padStart(2, '0')}-${slug(page.address)}-guide-${slug(state)}-${i + 1}-${type}.png`,
      )
      const shot = await shootOne(tab, root, i, type, { file })
      return shot ? [{ page: page.address, n: i + 1, type, state, file }] : []
    })
    await row.dispatchEvent('click')
    await settle(tab)
    return { shots: shots.flat(), defects: found.map((f) => place(f, page, shots.flat())) }
  })
  return each
}
