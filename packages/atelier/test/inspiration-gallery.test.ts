// # Inspiration in the gallery
//
// What the person does to a study's references reaches the files the commands read, and what
// the agent does reaches a page that is already open. Both servers are driven in a browser: a
// reference arriving must not reload the page, a first round must, and each server decides that
// in its own way. So is where a pin lands on a picture far taller than the window.

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { after, before, describe, it } from 'node:test'
import zlib from 'node:zlib'
import type { Browser, Page } from 'playwright'
import { launch } from '../src/cli/manifest.ts'
import {
  addReference,
  isApproved,
  type NewReference,
  type Reference,
  referencesOf,
  setApproval,
} from '../src/lib/inspiration.ts'
import { discover, type Study } from '../src/lib/paths.ts'
import { startServer, type Started } from '../src/vite/server.ts'
import { hostRepo, writeStudy } from './support.ts'

// ## A set to look at

/** One part of a PNG, with its size and sum. */
function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
  const [size, sum] = [Buffer.alloc(4), Buffer.alloc(4)]
  size.writeUInt32BE(data.length)
  sum.writeUInt32BE(zlib.crc32(body))
  return Buffer.concat([size, body, sum])
}

/** A grey picture a browser draws, at any size. */
function picture(width: number, height: number): Buffer {
  const head = Buffer.alloc(13)
  head.writeUInt32BE(width, 0)
  head.writeUInt32BE(height, 4)
  head[8] = 8 // bits to a pixel, and grey alone
  const rows = Buffer.alloc((width + 1) * height, 0x99)
  for (let row = 0; row < height; row++) rows[row * (width + 1)] = 0
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', head),
    chunk('IDAT', zlib.deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

const TALL = { width: 1440, height: 9000 }

/** What the agent gathers, by the name it gives it. */
const found = (name: string, more: Partial<NewReference> = {}): NewReference => ({
  name,
  url: `https://www.example.com/${name}`,
  line: `Look at ${name}`,
  addedBy: 'agent',
  at: null,
  problem: null,
  covered: null,
  picture: picture(TALL.width, TALL.height),
  ...more,
})

const ID = '2026-12/checkout'

for (const how of ['dev', 'dev --built'] as const) {
  describe(`inspiration under \`atelier ${how}\``, () => {
    let root = ''
    let home = ''
    let started: Started | undefined
    let browser: Browser | undefined
    let held: Page | undefined

    before(async () => {
      root = hostRepo('inspiration-gallery')
      fs.rmSync(path.join(root, '.atelier', '2026-01'), { recursive: true, force: true })
      home = path.join(root, '.atelier', ID)
      fs.mkdirSync(home, { recursive: true })
      for (const name of ['one', 'two', 'three']) addReference({ dir: home }, found(name))
      addReference({ dir: home }, found('four', { picture: null, problem: 'it asked for a human' }))
      setApproval(reference(2), true, 'agent')
      started = await startServer({
        dir: path.join(root, '.atelier'),
        port: 0,
        built: how === 'dev' ? null : { log: () => {} },
      })
      browser = await launch()
      held = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    })

    after(async () => {
      // The page first left open, whose stream would otherwise hold the server for good.
      await goto(`?p=checkout/inspiration`)
      await cell('one').waitFor()
      await started?.server.close()
      await browser?.close()
    })

    const study = (): Study => {
      const [only] = discover(path.join(root, '.atelier'))
      assert.ok(only)
      return only
    }
    const reference = (n: number): Reference => {
      const one = referencesOf(study()).find((each) => each.n === n)
      assert.ok(one, `reference ${n} is in the set`)
      return one
    }
    const page = (): Page => {
      if (held === undefined) throw new Error('the gallery never opened')
      return held
    }
    const goto = (query: string) => page().goto(`${started?.url ?? ''}/${query}`)
    const cell = (name: string) => page().locator('.at-set article', { hasText: `Look at ${name}` })
    const steps = () => page().locator('.at-steprail__steps span')
    /** Leaves a mark on the page that a reload would take away. */
    const mark = () => page().evaluate('window.stayed = true')
    const stayed = () => page().evaluate('window.stayed === true')

    it('opens a study that is only its references, and saves an approval', async () => {
      await goto('')
      await page().locator('.at-card', { hasText: '4 references · 1 approved' }).click()
      await cell('one').waitFor()
      assert.equal(new URL(page().url()).searchParams.get('p'), `${ID}/inspiration`)
      assert.match((await cell('two').textContent()) ?? '', /approved via the agent/)
      assert.match((await cell('four').textContent()) ?? '', /No picture\. It asked for a human\./)

      await cell('one').getByRole('button', { name: 'Approve: one' }).click()
      await page().getByText('2 of 4 approved').waitFor()
      await cell('two').getByRole('button', { name: 'Approved: two' }).click()
      await page().getByText('1 of 4 approved').waitFor()
      // The page shows an approval before it is saved, so a reload is what proves both were.
      await page().waitForLoadState('networkidle')
      await page().reload()
      await page().getByText('1 of 4 approved').waitFor()
      assert.deepEqual(
        [reference(1).approval?.by, reference(2).approval?.by, reference(3).approval],
        ['you', 'you', null],
      )
    })

    it('steps through them by the rail and the keys, stopping at either end', async () => {
      await cell('one').click()
      await steps().waitFor()
      assert.equal(await steps().textContent(), '1 / 4')
      assert.ok(await page().getByRole('button', { name: 'Previous reference' }).isDisabled())
      await page().keyboard.press('ArrowLeft')
      await page().getByRole('button', { name: 'Next reference' }).click()
      assert.equal(await steps().textContent(), '2 / 4')
      await page().keyboard.press('ArrowRight')
      assert.equal(new URL(page().url()).searchParams.get('p'), `${ID}/inspiration/3`)
      await page().keyboard.press('a')
      await page()
        .getByRole('button', { name: /Reference\s*Approved/ })
        .waitFor()
      await page().keyboard.press('Control+a')
      await page().keyboard.press('Escape')
      await page().getByText('2 of 4 approved').waitFor()
    })

    it('writes a pin on a tall picture where it was dropped', async () => {
      await goto(`?p=checkout/inspiration/3`)
      const sheet = page().locator('.at-whole__page')
      await sheet.waitFor()
      await page().evaluate("document.querySelector('.at-whole').scrollTop = 3000")
      const box = await sheet.boundingBox()
      assert.ok(box)
      await page().mouse.click(box.x + box.width * 0.25, 500)
      await page().keyboard.type('this gap')
      await page().keyboard.press('Enter')
      await page().getByRole('button', { name: 'Write 1' }).click()
      await page().getByText('Wrote 1 note').waitFor()
      const [note] = reference(3).notes
      assert.ok(note)
      assert.equal(note.text, 'this gap')
      assert.ok(Math.abs((note.spot?.x ?? 0) - 0.25) < 0.01)
      const down = (500 - box.y) / box.height
      assert.ok(down > 0.3 && Math.abs((note.spot?.y ?? 0) - down) < 0.001)
      assert.equal(await page().locator('.at-pin__mark').count(), 1)
    })

    it('shows what the agent adds without losing the page, and takes a picture of one’s own', async () => {
      await goto(`?p=checkout/inspiration`)
      await cell('one').waitFor()
      await mark()
      addReference({ dir: home }, found('five'))
      await cell('five').waitFor()

      await page()
        .locator('.at-set input[type=file]')
        .setInputFiles({ name: 'hall.png', mimeType: 'image/png', buffer: picture(300, 200) })
      await page().getByRole('button', { name: 'Approved: hall' }).waitFor()
      const mine = reference(6)
      assert.deepEqual([mine.name, mine.addedBy, isApproved(mine)], ['hall', 'you', true])

      await page()
        .locator('.at-set input[type=file]')
        .setInputFiles({
          name: 'fake.png',
          mimeType: 'image/png',
          buffer: Buffer.from('<svg onload="x()"/>'),
        })
      await page()
        .getByText(/fake\.png was not added: that is not a PNG/)
        .waitFor()
      assert.equal(referencesOf(study()).length, 6)
      assert.equal(await stayed(), true, 'the page was never reloaded')
    })

    it('has a reference’s screens at phone width', async () => {
      await page().setViewportSize({ width: 390, height: 844 })
      await goto(`?p=checkout/inspiration`)
      const approve = page().getByRole('button', { name: 'Approve: five' })
      await approve.waitFor()
      assert.ok(((await approve.boundingBox())?.height ?? 0) >= 44)
      await page().locator('.at-reftile[data-n="5"] .at-reftile__picture').click()
      await page().locator('.at-approve[data-float]').click()
      await page().locator('.at-approve[data-float][aria-pressed="true"]').waitFor()
      await page().getByRole('button', { name: 'Next reference' }).click()
      await page().locator('.at-phone__name', { hasText: 'hall' }).waitFor()
      await page().setViewportSize({ width: 1280, height: 900 })
    })

    it('has the first round beside the same set', async () => {
      await goto(`?p=checkout/inspiration`)
      await cell('one').waitFor()
      writeStudy(root, ID, {
        '2026-12-29-v1/ledger.tsx': 'export default function Design() { return <p>Ledger</p> }\n',
      })
      await page().locator('.at-tab', { hasText: 'v1' }).click()
      await page().locator('.at-grid .at-design', { hasText: 'ledger' }).waitFor()
      await page().locator('.at-tab', { hasText: 'Inspiration' }).click()
      await cell('one').waitFor()
    })

    it('answers no page but the gallery', async () => {
      const at = `${started?.url ?? ''}/__atelier/inspiration`
      const answers = await Promise.all(
        [
          [`?study=${ID}`, 'GET'],
          [`/picture?study=${ID}&n=1`, 'GET'],
          ['/events', 'GET'],
          ['/approve', 'POST'],
          [`/add?study=${ID}`, 'POST'],
        ].map(([asked, method]) =>
          fetch(`${at}${asked ?? ''}`, {
            headers: { origin: 'http://localhost:9' },
            ...(method === undefined ? {} : { method }),
          }),
        ),
      )
      assert.deepEqual(
        answers.map(({ status }) => status),
        [403, 403, 403, 403, 403],
      )
    })
  })
}
