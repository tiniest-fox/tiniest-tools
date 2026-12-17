// # Loading a crowded view
//
// What opening the library, a large round and a long specimen sheet costs, and what
// the frames in them keep as they scroll.

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { after, before, describe, it, type TestContext } from 'node:test'
import type { Browser, Page } from 'playwright'
import { ensureInit } from '../src/cli/init.ts'
import { launch } from '../src/cli/manifest.ts'
import { startServer, type Started } from '../src/vite/server.ts'
import { tmpDir } from './support.ts'

/*
 * What a crowded view costs to open. Every design frame is a whole document with its own
 * module graph and its own Vite socket, so a view that mounted every one of them at once
 * cost thousands of requests on a library of a couple of hundred designs — enough to make
 * a hosted dev server fall over. The gate in `app/lib/gate.ts` loads a frame only near the
 * screen and only a few at a time. Whether that holds is a count of what a browser actually
 * asked for, which nothing but a browser can say.
 */

const VIEWPORT = { width: 1280, height: 720 }

/** Studies in the library, three designs each: the strip a card shows is three wide. */
const STUDIES = 70

/** Cells in the large round, and papers on the long sheet. */
const CELLS = 24

/**
 * Frames a 1280×720 library shows when the screen is full of cards: two rows of two, three
 * thumbnails each, and the top of a third. Fewer, and the counts below are flattering.
 */
const FULL_SCREEN = 12

/** No new request for this long counts as the network having gone quiet. */
const QUIET = 750

/** The success line for opening the library, warm. */
const MOST_REQUESTS = 500
const SETTLED_MS = 2000

/** How far past the canvas's edge the gate starts a frame: `MARGIN` in `app/lib/gate.ts`. */
const REACH = 80

/**
 * Live thumbnails allowed past those on screen while scrolling: two rows of cards' strips.
 *
 * Two, not one, because the gate's margin reaches past both edges at once. A card's
 * strips repeat down the library with a gap between them narrower than the screen is
 * tall, so at some heights a row sits just above the canvas and another just below it,
 * both inside the margin and neither on screen. Allowing one row made the test pass or
 * fail on how many of those had loaded by the time it looked.
 */
const SLACK = 12

/**
 * A page design with nothing in it but its name, and with an icon when `icon` is set.
 *
 * The icon is the point of the cold test: `lucide-react` is a library only a design
 * imports, absent from `optimizeDeps.include`, so the dev server learns of it only by
 * warming the designs. Learnt late, when a frame first asked for it, it re-ran the
 * optimiser and reloaded every frame open at the time.
 */
function plain(name: string, icon = false): string {
  return `import { defineMeta } from 'atelier'
${icon ? "import { Star } from 'lucide-react'" : ''}

export const meta = defineMeta({
  name: '${name}',
  claim: 'Filler for a crowded view',
  why: 'A fixture, not a design: one of many, so the view holding it has to defer.',
})

export default function Plain() {
  return <main style={{ padding: 24 }}>${icon ? '<Star />' : ''}${name}</main>
}
`
}

/*
 * A design with many specimens, each a counter: a paper that kept its frame still shows
 * the count it was clicked to, and one reloaded under it shows zero again.
 */
function sheet(count: number): string {
  const entries = Array.from(
    { length: count },
    (_, i) =>
      `  s${i}: { name: 'Specimen ${i}', claim: 'One of many', render: () => <Counter /> },`,
  ).join('\n')
  return `import { useState } from 'react'
import { defineControls, defineMeta, defineSpecimens } from 'atelier'

export const meta = defineMeta({
  name: 'Long sheet',
  claim: 'A sheet longer than the window',
  frame: { width: 320, ground: '#ffffff' },
})

export const controls = defineControls({})

function Counter() {
  const [n, setN] = useState(0)
  return <button id="count" style={{ height: 120 }} onClick={() => setN(n + 1)}>{n}</button>
}

export const specimens = defineSpecimens(controls, {
${entries}
})
`
}

/** What a box measures, as far as these tests read it. */
type Box = { top: number; bottom: number; height: number }
/** An iframe, as the page sees it: its document and window can be missing while it loads. */
type Frame = {
  src: string
  getBoundingClientRect(): Box
  contentDocument: {
    documentElement: { getAttribute(name: string): string | null } | null
    getElementById(id: string): { textContent: string | null; click(): void } | null
  } | null
  contentWindow: { name: string } | null
}
/** A cell or the canvas, as the page sees it. */
type El = {
  scrollTop: number
  scrollHeight: number
  clientHeight: number
  getBoundingClientRect(): Box
  querySelector(selector: 'iframe'): Frame | null
}
declare const document: {
  querySelector(selector: string): El | null
  querySelectorAll(selector: string): Iterable<El>
  getElementsByTagName(name: 'iframe'): Iterable<Frame>
}
declare const window: { innerHeight: number }

/**
 * Design frames live farther outside the canvas than the gate's margin reaches.
 *
 * Runs in the page, so its reach is passed in. Each one is a thumbnail that should have
 * been given up, which is the unloading itself rather than a count near it.
 */
const stranded = (reach: number) => {
  const canvas = document.querySelector('.at-canvas')?.getBoundingClientRect()
  if (canvas === undefined) return 0
  return [...document.getElementsByTagName('iframe')]
    .filter((f) => f.src.includes('/frame.html') && !f.src.includes('declare='))
    .filter((f) => {
      const box = f.getBoundingClientRect()
      return box.bottom < canvas.top - reach || box.top > canvas.bottom + reach
    }).length
}

/**
 * The design frames in the page, how many are on screen, and whether those have painted.
 *
 * Runs in the page, so it closes over nothing. The round's reader is a frame document
 * too, but it draws nothing and is not what the gate holds back.
 */
const census = () => {
  const frames = [...document.getElementsByTagName('iframe')].filter(
    (f) => f.src.includes('/frame.html') && !f.src.includes('declare='),
  )
  const visible = frames.filter((f) => {
    const box = f.getBoundingClientRect()
    return box.bottom > 0 && box.top < window.innerHeight && box.height > 0
  })
  const ready = visible.every(
    (f) => f.contentDocument?.documentElement?.getAttribute('data-atelier-ready') === 'true',
  )
  return {
    mounted: frames.length,
    visible: visible.length,
    // Nothing on screen is not painted: it is a view whose frames have yet to mount.
    painted: visible.length > 0 && ready,
  }
}

/** Every design frame on screen has painted. */
async function painted(page: Page): Promise<void> {
  const ask = async (): Promise<void> => {
    if ((await page.evaluate(census)).painted) return
    await page.waitForTimeout(50)
    return ask()
  }
  await ask()
}

/** What one load of a view cost, from navigation to settled. */
type Cost = {
  requests: number
  sockets: number
  /** Navigations of design frames: one per frame that mounted, if nothing reloaded. */
  pageLoads: number
  /** Design frames whose box is on screen once settled. */
  onScreen: number
  /** Design frames in the document once settled. */
  mounted: number
  ms: number
}

/**
 * Open a URL in a fresh context and count what it costs until it settles.
 *
 * A fresh context, so nothing comes out of the browser's cache: what is counted is what
 * a first visit costs. Settled is the network gone quiet and every design frame on
 * screen having painted its design; the time is to the later of the last request and
 * the last frame ready, not to the end of the quiet that proved it.
 */
async function measure(browser: Browser, url: string): Promise<Cost> {
  const context = await browser.newContext({ viewport: VIEWPORT })
  const page = await context.newPage()
  const cost = { requests: 0, sockets: 0, pageLoads: 0 }
  let last = Date.now()
  page.on('request', (request) => {
    cost.requests += 1
    last = Date.now()
    const address = request.url()
    const design = address.includes('/frame.html') && !address.includes('declare=')
    if (request.resourceType() === 'document' && design) cost.pageLoads += 1
  })
  page.on('websocket', () => {
    cost.sockets += 1
  })

  const start = Date.now()
  await page.goto(url)
  let readyAt = start
  const settle = async (): Promise<Cost> => {
    const now = await page.evaluate(census)
    if (!now.painted) readyAt = Date.now()
    if (now.painted && Date.now() - last > QUIET) {
      const ms = Math.max(last, readyAt) - start
      return { ...cost, onScreen: now.visible, mounted: now.mounted, ms }
    }
    if (Date.now() - start > 120_000) throw new Error(`${url} never settled`)
    await page.waitForTimeout(50)
    return settle()
  }
  const settled = await settle()
  await context.close()
  return settled
}

/** Scroll `.at-canvas` to a height and let the gate answer. */
async function scrollTo(page: Page, top: number): Promise<void> {
  await page.evaluate((y) => {
    const canvas = document.querySelector('.at-canvas')
    if (canvas) canvas.scrollTop = y
  }, top)
  // Long enough for the observer to report and a frame or two to load; how many are
  // live is what is asserted, not how fast they arrive.
  await page.waitForTimeout(250)
}

/** Visit every height from the top to the bottom of the canvas, a step at a time. */
async function walk(
  page: Page,
  step: number,
  at: (top: number) => Promise<void>,
  top = 0,
): Promise<void> {
  await scrollTo(page, top)
  await at(top)
  const reach = await page.evaluate(() => {
    const canvas = document.querySelector('.at-canvas')
    return canvas ? canvas.scrollHeight - canvas.clientHeight : 0
  })
  if (top < reach) await walk(page, step, at, top + step)
}

/** Each cell of a view: its height, and whether its frame is mounted. */
const cells = (page: Page, selector: string) =>
  page.evaluate(
    (sel) =>
      [...document.querySelectorAll(sel)].map((cell) => ({
        height: cell.getBoundingClientRect().height,
        live: cell.querySelector('iframe') !== null,
      })),
    selector,
  )

describe('a crowded view', () => {
  let started: Started | undefined
  let browser: Browser | undefined

  before(async () => {
    const root = tmpDir('frame-load')
    ensureInit(root)
    const write = (study: string, round: string, file: string, source: string) => {
      const dir = path.join(root, '.atelier', '2026-11', study, round)
      fs.mkdirSync(dir, { recursive: true })
      fs.writeFileSync(path.join(dir, file), source)
    }
    // The newest, so they fill the first screen as an ordinary library does: the
    // library lists the newest day first, and the large round and the long sheet are
    // one card each.
    for (let n = 0; n < STUDIES; n++) {
      for (const letter of ['a', 'b', 'c']) {
        const design = plain(`Study ${n} ${letter}`, letter === 'b')
        write(`study-${n}`, '2026-11-04-v1', `${letter}.tsx`, design)
      }
    }
    for (let n = 0; n < CELLS; n++) {
      write('large-round', '2026-11-02-v1', `cell-${n}.tsx`, plain(`Cell ${n}`))
    }
    write('long-sheet', '2026-11-03-v1', 'sheet.tsx', sheet(CELLS))

    started = await startServer({ dir: path.join(root, '.atelier'), port: 0 })
    browser = await launch()
  })

  after(async () => {
    await browser?.close()
    await started?.server.close()
  })

  const opened = async (query = ''): Promise<Page> => {
    if (browser === undefined || started === undefined) throw new Error('no gallery')
    const page = await browser.newPage({ viewport: VIEWPORT })
    await page.goto(`${started.url}/${query}`)
    return page
  }
  const cost = (t: TestContext): Promise<Cost> => {
    if (browser === undefined || started === undefined) throw new Error('no gallery')
    return measure(browser, `${started.url}/`).then((counted) => {
      t.diagnostic(
        `${counted.requests} requests, ${counted.sockets} sockets, ${counted.pageLoads} frame ` +
          `loads for ${counted.mounted} frames mounted and ${counted.onScreen} on screen, ` +
          `settled in ${counted.ms} ms`,
      )
      return counted
    })
  }

  /*
   * First, so Vite's dependency cache is empty. Loads, requests and sockets are held here,
   * time is not: how fast a cold server answers is the dependency optimiser's business. A
   * frame the gate mounted twice, or one reloaded because the optimiser met a design's
   * library late, would show up as a second load.
   */
  it('loads each mounted frame once on a cold server', async (t) => {
    const counted = await cost(t)
    assert.ok(counted.onScreen >= FULL_SCREEN, `only ${counted.onScreen} frames on screen`)
    assert.equal(counted.pageLoads, counted.mounted, 'a design frame loaded more than once')
    assert.ok(counted.requests < MOST_REQUESTS, `${counted.requests} requests`)
    assert.ok(counted.sockets <= counted.onScreen + 1, `${counted.sockets} sockets`)
  })

  it('keeps no more live thumbnails than the screen shows while the library scrolls', async () => {
    const page = await opened()
    await painted(page)
    const first = await cells(page, '.at-card__thumb')
    let most = 0
    await walk(page, 400, async (top) => {
      const now = await page.evaluate(census)
      most = Math.max(most, now.mounted)
      assert.ok(now.mounted <= now.visible + SLACK, `${now.mounted} live at ${top}px`)
      // The observer has had the same wait to report what left; a frame it reported and
      // that is still here would be one unloading late.
      const left = await page.evaluate(stranded, REACH)
      assert.equal(left, 0, `${left} live past the gate's margin at ${top}px`)
    })
    const last = await cells(page, '.at-card__thumb')
    assert.ok(most > 0, 'no thumbnail ever loaded')
    // Scrolled to the bottom, so the top's thumbnails have been given up.
    assert.equal(last[0]?.live, false, 'the first thumbnail stayed loaded off screen')
    // An unloaded thumbnail holds its box: nothing collapses as frames come and go.
    assert.deepEqual(
      last.map((cell) => cell.height),
      first.map((cell) => cell.height),
      'a thumbnail changed size as frames came and went',
    )
    await page.close()
  })

  it('keeps a large round’s frames, and their cells’ size, once loaded', async () => {
    const page = await opened('?p=large-round')
    await page.locator('.at-design__preview').first().waitFor()
    await painted(page)
    const first = await cells(page, '.at-design__preview')
    assert.ok(
      first.some((cell) => !cell.live),
      'every cell mounted at once, so nothing was deferred',
    )
    // Marked from inside, so a frame reloaded under it would come back without it.
    await page.evaluate(() => {
      const frame = document.querySelector('.at-design__preview')?.querySelector('iframe')
      if (frame?.contentWindow) frame.contentWindow.name = 'kept'
    })
    // Waiting at each height for what is on screen, as a person reading the view
    // would: a frame scrolled straight past is meant never to load.
    await walk(page, 600, () => painted(page))
    await scrollTo(page, 0)
    const last = await cells(page, '.at-design__preview')
    assert.ok(
      last.every((cell) => cell.live),
      'a cell scrolled past never loaded, or unloaded',
    )
    assert.deepEqual(
      last.map((cell) => cell.height),
      first.map((cell) => cell.height),
      'a cell changed size when its frame arrived',
    )
    const name = await page.evaluate(
      () =>
        document.querySelector('.at-design__preview')?.querySelector('iframe')?.contentWindow
          ?.name ?? null,
    )
    assert.equal(name, 'kept', 'the first cell’s frame reloaded after scrolling away')
    await page.close()
  })

  it('keeps a long specimen sheet’s papers, and what was done in them, once loaded', async () => {
    const page = await opened('?d=2026-11/long-sheet/v1/sheet')
    await page.locator('.at-sheet__paper').first().waitFor()
    await painted(page)
    const first = await cells(page, '.at-sheet__paper')
    assert.ok(
      first.some((cell) => !cell.live),
      'every paper mounted at once, so nothing was deferred',
    )
    await page.evaluate(() =>
      document
        .querySelector('.at-sheet__paper')
        ?.querySelector('iframe')
        ?.contentDocument?.getElementById('count')
        ?.click(),
    )
    // Waiting at each height for what is on screen, as a person reading the view
    // would: a frame scrolled straight past is meant never to load.
    await walk(page, 600, () => painted(page))
    await scrollTo(page, 0)
    const last = await cells(page, '.at-sheet__paper')
    assert.ok(
      last.every((cell) => cell.live),
      'a paper scrolled past never loaded, or unloaded',
    )
    const count = await page.evaluate(
      () =>
        document
          .querySelector('.at-sheet__paper')
          ?.querySelector('iframe')
          ?.contentDocument?.getElementById('count')?.textContent ?? null,
    )
    assert.equal(count, '1', 'the first specimen lost its state after scrolling away')
    await page.close()
  })

  /*
   * The time is the best of a few loads, and the counts are held on every one. The
   * counts are the gate's and come out the same each time; the time is also the
   * machine's, and `verify` runs this beside the other browser tests, which can take a
   * second off any one load. Last in the file for that reason: by the time it runs,
   * the other files have mostly finished with the machine.
   */
  it('opens the library warm in few requests, few sockets and under two seconds', async (t) => {
    const load = async (tries: number): Promise<number> => {
      const counted = await cost(t)
      assert.ok(counted.mounted < STUDIES, `${counted.mounted} frames mounted for one screen`)
      assert.ok(counted.onScreen >= FULL_SCREEN, `only ${counted.onScreen} frames on screen`)
      assert.ok(counted.requests < MOST_REQUESTS, `${counted.requests} requests`)
      // One per design frame on screen, and the chrome's own.
      assert.ok(counted.sockets <= counted.onScreen + 1, `${counted.sockets} sockets`)
      if (counted.ms < SETTLED_MS || tries <= 1) return counted.ms
      return Math.min(counted.ms, await load(tries - 1))
    }
    const ms = await load(5)
    assert.ok(ms < SETTLED_MS, `settled in ${ms} ms at best`)
  })
})
