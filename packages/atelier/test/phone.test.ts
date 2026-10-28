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
 * The phone shell, which only exists below a window width — so only a browser at that
 * width can say whether it is the shell on screen, whether the drawer stops where it
 * should, and whether the desk comes back untouched past the line. None of that is a
 * reading of a stylesheet or of `main.tsx`: which branch renders is the media query's
 * call, and how tall a drawer is depends on the room the layout leaves it.
 */

const PHONE = { width: 390, height: 844 }
const DESK = { width: 1280, height: 800 }

function design(name: string): string {
  return `import { defineControls, defineMeta } from 'atelier'

export const meta = defineMeta({
  name: '${name}',
  claim: 'A page for the phone shell to hold',
  why: 'A fixture, not a design: it gives the phone shell a round of two to step through.',
})

export const controls = defineControls({
  gap: { type: 'range', min: 0, max: 40, step: 2, unit: 'px', default: 12 },
  tone: { type: 'enum', options: { quiet: {}, loud: {} }, default: 'quiet' },
  bordered: { type: 'toggle', default: false },
})

export default function Page() {
  return <main>${name}</main>
}
`
}

/*
 * A specimen sheet of three, one of them wider than the phone, so the phone has a
 * specimen that fits and one that has to scroll.
 */
const SHEET = `import { defineControls, defineMeta, defineSpecimens } from 'atelier'

export const meta = defineMeta({
  name: 'Swatches',
  claim: 'A sheet for the phone shell to hold',
  frame: { width: 240, ground: '#ffffff' },
})

export const controls = defineControls({
  gap: { type: 'range', min: 0, max: 40, step: 2, unit: 'px', default: 12 },
})

export const specimens = defineSpecimens(controls, {
  small: { name: 'Small', claim: 'Narrower than the phone', render: () => <p>small</p> },
  wide: {
    name: 'Wide',
    claim: 'Wider than the phone',
    frame: { width: 720 },
    render: () => <p style={{ textAlign: 'right' }}>wide</p>,
  },
  third: { name: 'Third', claim: 'The last of the three', render: () => <p>third</p> },
})
`

type Box = { top: number; left: number; width: number; height: number }
type El = {
  textContent: string | null
  getAttribute(name: string): string | null
  getBoundingClientRect(): Box
  scrollLeft: number
  scrollWidth: number
  clientWidth: number
}
declare const location: { search: string }
declare const document: {
  querySelector(selector: string): El | null
  querySelectorAll(selector: string): Iterable<El>
}

describe('the shell at phone width', () => {
  let started: Started | undefined
  let browser: Browser | undefined
  let page: Page | undefined

  before(async () => {
    const root = tmpDir('phone')
    ensureInit(root)
    const dir = path.join(root, '.atelier', '2026-10', 'checkout', '2026-10-27-v1')
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'ledger.tsx'), design('Ledger'))
    fs.writeFileSync(path.join(dir, 'rail.tsx'), design('Rail'))
    const sheet = path.join(root, '.atelier', '2026-10', 'swatches', '2026-10-28-v1')
    fs.mkdirSync(sheet, { recursive: true })
    fs.writeFileSync(path.join(sheet, 'swatches.tsx'), SHEET)

    started = await startServer({ dir: path.join(root, '.atelier'), port: 0 })
    browser = await launch()
    page = await browser.newPage({ viewport: PHONE })
  })

  after(async () => {
    await browser?.close()
    await started?.server.close()
  })

  const shown = (): Page => {
    if (page === undefined || started === undefined) throw new Error('the gallery never opened')
    return page
  }
  const url = (query = ''): string => `${started?.url ?? ''}/${query}`
  const box = (selector: string) =>
    shown().evaluate(
      (sel) => document.querySelector(sel)?.getBoundingClientRect() ?? null,
      selector,
    )
  const search = () => shown().evaluate(() => new URLSearchParams(location.search).get('d'))

  it('draws the phone shell rather than the desk', async () => {
    await shown().goto(url())
    await shown().locator('.at-phone__study').first().waitFor()
    assert.equal(await shown().locator('.at-spine').count(), 0, 'the spine is drawn at 390px')
    assert.equal(await shown().locator('.at-headers').count(), 0, 'the desk header is drawn')
    // `init` seeds its examples beside the fixture, so the library is more than one row.
    assert.equal(await shown().locator('.at-phone__study', { hasText: 'Checkout' }).count(), 1)
  })

  it('opens a round as a grid of tiles, and a design under chips with the drawer at peek', async () => {
    await shown().locator('.at-phone__study', { hasText: 'Checkout' }).click()
    await shown().locator('.at-phone__tile').first().waitFor()
    assert.equal(await shown().locator('.at-phone__tile').count(), 2)

    await shown().locator('.at-phone__tile').first().click()
    await shown().locator('.at-phone__drawer').waitFor()
    assert.equal(await shown().locator('.at-phone__chips button').count(), 2)
    const drawer = await box('.at-phone__drawer')
    assert.equal(
      drawer?.height,
      120,
      `the drawer opens ${drawer?.height}px tall rather than at peek`,
    )
    assert.equal(await shown().locator('.at-phone__tabs').count(), 0, 'tabs are showing at peek')
  })

  it('opens to half on a tap of the name, with About, Tweaks and Notes', async () => {
    await shown().locator('.at-phone__name').click()
    await shown().locator('.at-phone__tabs').waitFor()
    const tabs = await shown().locator('.at-phone__tabs button').allTextContents()
    assert.deepEqual(
      tabs.map((t) => t.replace(/\d+$/, '')),
      ['About', 'Tweaks', 'Notes'],
    )
    // Settled after its transition, so the height measured is the stop and not a frame of the way there.
    await shown().waitForTimeout(400)
    const drawer = await box('.at-phone__drawer')
    const screen = await box('.at-phone__screen')
    assert.ok(drawer && screen, 'the drawer or the screen under it is missing')
    assert.ok(
      Math.abs(drawer.height - screen.height / 2) < 2,
      `half is ${drawer.height}px of ${screen.height}px`,
    )
  })

  it('gives every control in the header, drawer and knobs a 44px target', async () => {
    await shown().locator('.at-phone__tabs button', { hasText: 'Tweaks' }).click()
    await shown().locator('.at-gauge__step').first().waitFor()
    const small = await shown().evaluate(() =>
      [
        ...document.querySelectorAll(
          '.at-phone__head button, .at-phone__swipe button, .at-phone__tabs button, .at-gauge__step, .at-tweaks--touch .at-option, .at-tweaks__paneName',
        ),
      ]
        // Read field by field: a DOMRect's sizes are getters, which a spread drops.
        .map((el) => {
          const { width, height } = el.getBoundingClientRect()
          return { what: el.textContent ?? '', width, height }
        })
        .filter((r) => r.height < 44 || r.width < 44)
        .map((r) => `${r.what || '(icon)'} ${Math.round(r.width)}×${Math.round(r.height)}`),
    )
    assert.deepEqual(small, [], 'under 44px')
  })

  it('steps to the next design on a swipe across the drawer head', async () => {
    const was = await search()
    const head = await box('.at-phone__swipe')
    assert.ok(head, 'no drawer head to swipe')
    const y = head.top + head.height / 2
    await shown().mouse.move(head.left + head.width * 0.7, y)
    await shown().mouse.down()
    await shown().mouse.move(head.left + head.width * 0.4, y, { steps: 6 })
    await shown().mouse.move(head.left + head.width * 0.2, y, { steps: 6 })
    await shown().mouse.up()
    await shown().waitForFunction(
      (from) => new URLSearchParams(location.search).get('d') !== from,
      was,
    )
    assert.match((await search()) ?? '', /rail$/)
  })

  it('steps back up a level at a time: design, round, library', async () => {
    await shown().getByRole('button', { name: 'Back to the round' }).click()
    await shown().locator('.at-phone__tile').first().waitFor()
    await shown().getByRole('button', { name: 'Back to the library' }).click()
    await shown().locator('.at-phone__study').first().waitFor()
  })

  const full = () => shown().evaluate(() => new URLSearchParams(location.search).get('full'))
  const specimenChips = () => shown().locator('nav[aria-label="Specimens"] button')
  const frameWidth = () =>
    shown().evaluate(
      () => document.querySelector('.at-phone__specimenBody iframe')?.getBoundingClientRect().width,
    )

  it('draws a specimen sheet one specimen at a time, at its declared width, under a chip per specimen', async () => {
    await shown().goto(url('?d=swatches'))
    await shown().locator('.at-phone__specimenBody iframe').waitFor()
    assert.equal(await shown().locator('.at-phone__empty').count(), 0, 'the refusal is drawn')
    assert.deepEqual(await specimenChips().allTextContents(), ['Small', 'Wide', 'Third'])
    assert.equal(await shown().locator('nav[aria-label="Designs"]').count(), 1)
    assert.equal(await frameWidth(), 240)
    assert.equal(await shown().locator('.at-phone__caption b').textContent(), 'Small')
    assert.equal(
      await shown().locator('.at-phone__caption p').textContent(),
      'Narrower than the phone',
    )
    assert.equal(await shown().locator('.at-phone__take').count(), 1, 'no json button')
    // Falling back to the first writes nothing; only a tapped chip does.
    assert.equal(await full(), null)
  })

  it('a page keeps one chip row', async () => {
    await shown().goto(url('?d=ledger'))
    await shown().locator('.at-phone__drawer').waitFor()
    assert.equal(await shown().locator('.at-phone__chips').count(), 1)
  })

  it('shows the tapped specimen, addresses it, and lands on it again after a reload', async () => {
    await shown().goto(url('?d=swatches'))
    await specimenChips().filter({ hasText: 'Wide' }).click()
    await shown().waitForFunction(() => new URLSearchParams(location.search).get('full') === 'wide')
    await shown().waitForFunction(
      () =>
        document.querySelector('.at-phone__specimenBody iframe')?.getBoundingClientRect().width ===
        720,
    )
    await shown().reload()
    await shown().locator('.at-phone__specimenBody iframe').waitFor()
    assert.equal(await shown().locator('.at-phone__caption b').textContent(), 'Wide')
    assert.equal(
      await specimenChips().filter({ hasText: 'Wide' }).getAttribute('aria-pressed'),
      'true',
    )
  })

  it('scrolls a specimen wider than the phone to its right edge, never shrinking it', async () => {
    assert.equal(await frameWidth(), 720)
    const reach = await shown().evaluate(() => {
      const body = document.querySelector('.at-phone__specimenBody')
      if (body === null) return null
      body.scrollLeft = body.scrollWidth
      return { scrolled: body.scrollLeft, room: body.scrollWidth - body.clientWidth }
    })
    assert.ok(reach && reach.room > 0, 'the wide specimen does not overflow its stage')
    assert.equal(reach.scrolled, reach.room)
    const frame = await box('.at-phone__specimenBody iframe')
    assert.ok(frame && frame.left + frame.width <= PHONE.width, 'the right edge is out of reach')
  })

  it('falls back to the first specimen when the address names none', async () => {
    await shown().goto(url('?d=swatches&full=gone'))
    await shown().locator('.at-phone__specimenBody iframe').waitFor()
    assert.equal(await shown().locator('.at-phone__caption b').textContent(), 'Small')
    assert.equal(await frameWidth(), 240)
  })

  it('switches at 640px, and the desk past it is the desk', async () => {
    await shown().goto(url('?d=ledger'))
    await shown().locator('.at-phone__drawer').waitFor()

    await shown().setViewportSize({ width: 640, height: DESK.height })
    await shown().locator('.at-spine').waitFor()
    assert.equal(await shown().locator('.at-phone').count(), 0, 'the phone shell is drawn at 640px')

    await shown().setViewportSize({ width: 639, height: DESK.height })
    await shown().locator('.at-phone').waitFor()
    assert.equal(await shown().locator('.at-spine').count(), 0)

    // The same design on screen either side of the line: state is shared, only the shell changes.
    await shown().setViewportSize(DESK)
    await shown().locator('.at-headers').waitFor()
    assert.match((await search()) ?? '', /ledger$/)
  })
})
