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
 * The index jumping partway down by itself on first load. A card with no current
 * shot thumbnails as a live frame, and a design that brings something into view as
 * it mounts — the kit's tab strip, stillroom's bench, both with `scrollIntoView` —
 * does that inside a same-origin iframe. Chromium carries that scroll on through the
 * frame into the chrome, so `.at-canvas` scrolls to wherever that card happens to sit,
 * seconds after load, once the frame gets round to mounting. Which card and when is
 * what made it look arbitrary.
 */

const VIEWPORT = { width: 1280, height: 600 }

/** Days of filler above the jumpy card, enough to put it well below the fold. */
const DAYS = 6

function plain(name: string): string {
  return `import { defineMeta } from 'atelier'

export const meta = defineMeta({
  name: '${name}',
  claim: 'Filler for the index',
  why: 'A fixture, not a design: it puts height above the card being measured.',
})

export default function Plain() {
  return <main>${name}</main>
}
`
}

/**
 * A design that does what a tab strip does on mount: scrolls its selected item into view.
 * The item sits below the frame's own fold, so the scroll still has somewhere to go
 * once it is kept inside the frame.
 */
const JUMPY = `import { useEffect, useRef } from 'react'
import { defineMeta } from 'atelier'

export const meta = defineMeta({
  name: 'Jumpy',
  claim: 'A design that scrolls its own content into view as it mounts',
  why: 'A fixture, not a design: it stands for a tab strip bringing its selected tab into view.',
})

export default function Jumpy() {
  const ref = useRef(null)
  useEffect(() => {
    ref.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    document.documentElement.dataset.scrolled = ''
  }, [])
  return <main><div style={{ height: 2000 }} /><div ref={ref}>the selected tab</div></main>
}
`

type El = {
  scrollTop: number
  clientHeight: number
  textContent: string | null
  getBoundingClientRect(): { top: number }
  querySelector(selector: string): El | null
}
/**
 * A card's iframe, as the page sees it.
 *
 * Both levels of its document can be missing. A frame still loading has committed its
 * document before the parser has made `<html>`, so `documentElement` is `null` for a
 * moment on every card, and the poll below lands in that moment often enough to fail a run.
 */
type Frame = El & {
  contentDocument: { documentElement: { hasAttribute(name: string): boolean } | null } | null
  contentWindow: { scrollY: number } | null
  src: string
}
declare const document: {
  querySelector(selector: string): El | null
  querySelectorAll(selector: '.at-card'): Iterable<El>
  querySelectorAll(selector: 'iframe'): Iterable<Frame>
}
declare const window: { innerHeight: number }

describe('the index on first load', () => {
  let started: Started | undefined
  let browser: Browser | undefined
  let page: Page | undefined

  before(async () => {
    const root = tmpDir('index-scroll')
    ensureInit(root)
    const write = (study: string, round: string, file: string, source: string) => {
      const dir = path.join(root, '.atelier', '2026-10', study, round)
      fs.mkdirSync(dir, { recursive: true })
      fs.writeFileSync(path.join(dir, file), source)
    }
    // Newer days list first, so every filler sits above the jumpy card.
    for (let day = 0; day < DAYS; day++) {
      const date = `2026-10-${String(20 + day).padStart(2, '0')}`
      for (const n of [1, 2]) {
        write(`filler-${day}-${n}`, `${date}-v1`, 'plain.tsx', plain(`Filler ${day}.${n}`))
      }
    }
    write('jumpy', '2026-10-01-v1', 'jumpy.tsx', JUMPY)

    started = await startServer({ dir: path.join(root, '.atelier'), port: 0 })
    browser = await launch()
    page = await browser.newPage({ viewport: VIEWPORT })
    await page.goto(`${started.url}/`)
    await page.locator('.at-card').first().waitFor()
  })

  after(async () => {
    await browser?.close()
    await started?.server.close()
  })

  const shown = (): Page => {
    if (page === undefined) throw new Error('the gallery never opened')
    return page
  }

  it('stays put while a live thumbnail scrolls inside itself', async () => {
    /*
     * A thumbnail only loads near the screen — `app/lib/gate.ts` — so the jumpy card is
     * brought to just under the fold, inside the gate's margin and outside the window:
     * near enough to load, far enough that bringing it into view would move the canvas.
     */
    const parked = await shown().evaluate(() => {
      const canvas = document.querySelector('.at-canvas')
      const card = [...document.querySelectorAll('.at-card')].find(
        (c) => c.textContent?.includes('Jumpy') === true,
      )
      const thumb = card?.querySelector('.at-card__thumb')
      if (!canvas || !thumb) return -1
      const top = thumb.getBoundingClientRect().top - canvas.getBoundingClientRect().top
      canvas.scrollTop = canvas.scrollTop + top - canvas.clientHeight - 40
      return canvas.scrollTop
    })
    assert.ok(parked > 0, 'the jumpy card could not be scrolled to')
    // The jumpy design has run its scroll — the moment the canvas used to move.
    await shown().waitForFunction(
      () =>
        [...document.querySelectorAll('iframe')].some(
          (f) => f.contentDocument?.documentElement?.hasAttribute('data-scrolled') === true,
        ),
      undefined,
      { timeout: 60_000 },
    )
    const {
      scrollTop,
      frameTop,
      inner,
      window: height,
    } = await shown().evaluate(() => {
      const canvas = document.querySelector('.at-canvas')
      const frame = [...document.querySelectorAll('iframe')].find((f) => f.src.includes('jumpy'))
      return {
        scrollTop: canvas?.scrollTop ?? -1,
        frameTop: frame?.getBoundingClientRect().top ?? -1,
        inner: frame?.contentWindow?.scrollY ?? -1,
        window: window.innerHeight,
      }
    })
    // Without this the test would pass for a card that was on screen all along.
    assert.ok(frameTop > height, `the jumpy card is at ${frameTop}px, inside a ${height}px window`)
    assert.equal(scrollTop, parked, `the index scrolled itself ${scrollTop - parked}px`)
    // Kept inside the frame rather than dropped: the design still shows what it chose.
    assert.ok(inner > 0, `the design did not scroll inside its own frame (${inner})`)
  })
})
