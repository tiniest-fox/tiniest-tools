import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { after, before, describe, it } from 'node:test'
import type { Browser, Page } from 'playwright'
import { ensureInit } from '../src/cli/init.ts'
import { launch } from '../src/cli/manifest.ts'
import { startServer, type Started } from '../src/vite/server.ts'
import { tmpDir } from './support.ts'

/*
 * The one test here that draws the chrome. The rest are `node:test` over the CLI's
 * logic because that is where their bugs live; this bug lives in how four nested
 * flex boxes share a height, and no reading of `tweaks.css` settles what a browser
 * does with them — the stylesheet already carries one comment about a rule that
 * looked right and never scrolled.
 */

/** Enough scopes that their headings alone are taller than the card. */
const SCOPES = 40
const VIEWPORT = { width: 1280, height: 720 }

/** A design whose manifest is a few root knobs and `SCOPES` scopes of four knobs each. */
function crowded(): string {
  const scopes = Array.from({ length: SCOPES }, (_, i) => {
    const name = `part${String(i + 1).padStart(2, '0')}`
    return `  ${name}: {
    label: { type: 'text', default: '${name}' },
    size: { type: 'range', min: 10, max: 40, step: 1, unit: 'px', default: 14 },
    ink: { type: 'color', default: '#18181b' },
    show: { type: 'toggle', default: true },
  },`
  })
  return `import { defineControls, defineMeta } from 'atelier'

export const meta = defineMeta({
  name: 'Crowded',
  claim: 'A manifest with more scopes than the panel has rows for',
  why: 'A fixture, not a design: it exists so the panel can be measured holding it.',
})

export const controls = defineControls({
  bg: { type: 'color', default: '#ffffff' },
  gap: { type: 'range', min: 0, max: 40, step: 2, unit: 'px', default: 8 },
${scopes.join('\n')}
})

export default function Crowded() {
  return <main>crowded</main>
}
`
}

/*
 * The page's own globals, as far as `reach` below reads them. Declared here rather
 * than taken from the DOM lib for the reason `src/cli/shot.ts` gives: they are only
 * ever touched inside `page.evaluate`, whose callback runs in the browser, and the
 * tests are checked as Node code that has no DOM and must not grow one.
 */
type El = {
  className: string
  parentElement: El | null
  scrollTop: number
  getBoundingClientRect(): { top: number; bottom: number }
  contains(other: El): boolean
}
declare const document: {
  querySelector(selector: string): El | null
  querySelectorAll(selector: string): Iterable<El>
  documentElement: { scrollHeight: number }
}
declare const window: { innerHeight: number }
declare function getComputedStyle(el: El): { overflowY: string }

/** Two edges, in pixels below the card's own top. */
type Box = { top: number; bottom: number }

/** What the panel measures, read in the page. */
type Measured = {
  /** How tall the document has become, against the window it is in. */
  page: { height: number; window: number }
  panel: Box
  foot: Box
  /** The band between the card's head and its foot: where the panes are meant to live. */
  interior: Box
  heads: number
  /** The thing that was reached for, after every scroller holding it has been scrolled. */
  target: Box | null
  /** The scroller that still cuts the target off once scrolled, where one does. */
  clippedBy: string | null
}

/** Whole, inside the band the panes own, and not cut off by the box that scrolls it. */
function assertReachable({ target, interior, clippedBy }: Measured, name: string) {
  assert.ok(target !== null, `${name} is not drawn`)
  assert.ok(
    target.bottom > target.top && target.top >= interior.top && target.bottom <= interior.bottom,
    `${name} is at ${target.top}–${target.bottom}px; the interior is ${interior.top}–${interior.bottom}px`,
  )
  assert.equal(clippedBy, null, `${name} is cut off by ${clippedBy}`)
}

describe('the tweaks panel holding a design with many scopes', () => {
  let started: Started | undefined
  let browser: Browser | undefined
  let page: Page | undefined

  before(async () => {
    const root = tmpDir('panel-scroll')
    // For `.atelier/atelier.ts`, which is what a design's `import … from 'atelier'` lands on.
    ensureInit(root)
    const round = path.join(root, '.atelier', '2026-10', 'crowded', '2026-10-13-v1')
    fs.mkdirSync(round, { recursive: true })
    fs.writeFileSync(path.join(round, 'crowded.tsx'), crowded())

    started = await startServer({ dir: path.join(root, '.atelier'), port: 0 })
    browser = await launch()
    page = await browser.newPage({ viewport: VIEWPORT })
    await page.goto(`${started.url}/?d=crowded`)
    await page.locator('.at-tweaks__paneHead').first().waitFor()
  })

  after(async () => {
    await browser?.close()
    await started?.server.close()
  })

  /** The page `before` opened; a failed boot is reported there, not as a crash here. */
  const shown = (): Page => {
    if (page === undefined) throw new Error('the gallery never opened')
    return page
  }

  /**
   * Reaches for one element the way a person would — by scrolling whatever holds it —
   * and reports where it ended up.
   *
   * Every scroller between the element and the card is scrolled, rather than one named
   * here, so the test does not care which box the fix makes scroll: only that one does,
   * and that the element is then whole inside it. Not `scrollIntoView`, which scrolls
   * the document too — and the document is one of the things that must not move.
   */
  const reach = (what: 'last-head' | 'first-knob'): Promise<Measured> =>
    shown().evaluate((which) => {
      const one = (selector: string): El => {
        const el = document.querySelector(selector)
        if (el === null) throw new Error(`no ${selector}`)
        return el
      }
      const panel = one('.at-panel')
      // Measured from the card's top edge, so the numbers a failure prints are the card's
      // own and do not move with the header above it. Copied out edge by edge because a
      // rect does not survive the trip back to Node.
      const origin = panel.getBoundingClientRect().top
      const box = (el: El): Box => {
        const r = el.getBoundingClientRect()
        return { top: Math.round(r.top - origin), bottom: Math.round(r.bottom - origin) }
      }
      const heads = [...document.querySelectorAll('.at-tweaks__paneHead')]
      const target =
        which === 'last-head'
          ? (heads.at(-1) ?? null)
          : document.querySelector('.at-tweaks__knobs > .at-field')

      let clippedBy: string | null = null
      if (target !== null) {
        for (
          let el = target.parentElement;
          el !== null && panel.contains(el);
          el = el.parentElement
        ) {
          if (!['auto', 'scroll'].includes(getComputedStyle(el).overflowY)) continue
          const at = target.getBoundingClientRect()
          const within = el.getBoundingClientRect()
          if (at.bottom > within.bottom) el.scrollTop += at.bottom - within.bottom
          else if (at.top < within.top) el.scrollTop -= within.top - at.top
          const now = box(target)
          const held = box(el)
          if (now.top < held.top || now.bottom > held.bottom) clippedBy ??= el.className
        }
      }

      const foot = box(one('.at-tweaks__foot'))
      return {
        page: { height: document.documentElement.scrollHeight, window: window.innerHeight },
        panel: box(panel),
        foot,
        interior: { top: box(one('.at-tweaks__head')).bottom, bottom: foot.top },
        heads: heads.length,
        target: target === null ? null : box(target),
        clippedBy,
      }
    }, what)

  it('draws a heading for every scope', async () => {
    // The two root knobs are a section of their own, ahead of the scopes.
    assert.equal((await reach('last-head')).heads, SCOPES + 1)
  })

  it('does not make the page taller than the window', async () => {
    const { page: doc } = await reach('last-head')
    assert.ok(
      doc.height <= doc.window,
      `the document is ${doc.height}px tall in a ${doc.window}px window`,
    )
  })

  it('keeps the foot inside the card', async () => {
    const { panel, foot } = await reach('last-head')
    assert.ok(
      foot.bottom <= panel.bottom,
      `the foot ends at ${foot.bottom}px and the card at ${panel.bottom}px`,
    )
  })

  it('can bring the last scope heading into the interior', async () => {
    assertReachable(await reach('last-head'), 'the last heading')
  })

  it('can bring the open section’s first knob into the interior', async () => {
    assertReachable(await reach('first-knob'), 'the first knob')
  })
})
