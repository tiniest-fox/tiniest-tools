// # The archive in the gallery
//
// One library whichever server draws it: a study kept only in the archive is listed, opened and
// restored from it, and a study that is also here is listed once. Both servers are driven in a
// browser because a restored study reaches the page by reloading it, and each server decides
// when to do that in its own way. The archive is in memory and the drawing is stood in for.

import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { after, before, describe, it } from 'node:test'
import type { OpenStore } from '@tiniestfox/kit/archive/shelf'
import type { Browser, Page } from 'playwright'
import { StoreError, type StoreFailure } from '@tiniestfox/kit/publish/private-store'
import type { Render } from '../src/archive/build.ts'
import { archive } from '../src/cli/archive.ts'
import { launch } from '../src/cli/manifest.ts'
import { addReference } from '../src/lib/inspiration.ts'
import { startServer, type Started } from '../src/vite/server.ts'
import { bareRemote, hostRepo, memoryStore, printed, writeStudy } from './support.ts'

const DESIGN = 'export default function Design() { return <main>drawn</main> }\n'

/** One dark pixel, which is a picture as far as a browser is concerned. */
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
)

/** Every design drawn as a pixel, but for one called `broken`. */
const render: Render = (study) =>
  Promise.resolve(
    study.rounds.map((round) => ({
      html: Buffer.from('<p>page</p>'),
      missing: null,
      designs: round.designs.map(({ name }) => ({
        title: name === 'ledger' ? 'The ledger' : null,
        claim: 'Totals first',
        why: null,
        picture: name === 'broken' ? null : PIXEL,
        problem: name === 'broken' ? 'not rendering — gone' : null,
      })),
    })),
  )

for (const how of ['dev', 'dev --built'] as const) {
  describe(`the archive under \`atelier ${how}\``, () => {
    let root = ''
    let started: Started | undefined
    let browser: Browser | undefined
    let held: Page | undefined
    /** How the archive is failing, when it is. */
    let failing: StoreFailure | null = null

    before(async () => {
      root = hostRepo('archive-gallery')
      // The shipped examples, which would be cards here too.
      fs.rmSync(path.join(root, '.atelier', '2026-01'), { recursive: true, force: true })
      const { open } = memoryStore()
      const store = (id: string) => printed(() => archive([id], root, { open, render }))

      const away = writeStudy(root, '2026-11/checkout', {
        '2026-11-12-v1/ledger.tsx': DESIGN,
        '2026-11-12-v1/broken.tsx': DESIGN,
      })
      await store('2026-11/checkout')
      writeStudy(root, '2026-11/checkout', { '2026-11-13-v2/broken.tsx': DESIGN })
      await store('2026-11/checkout')
      fs.rmSync(away, { recursive: true })
      for (const slug of ['receipt', 'search']) {
        writeStudy(root, `2026-12/${slug}`, { '2026-12-03-v1/one.tsx': DESIGN })
        // oxlint-disable-next-line eslint/no-await-in-loop -- each render shares the folder
        await store(`2026-12/${slug}`)
      }
      writeStudy(root, '2026-12/search', { '2026-12-03-v1/notes.md': '- tighter\n' })
      const onlyRefs = path.join(root, '.atelier/2026-12/mood')
      fs.mkdirSync(onlyRefs)
      addReference(
        { dir: onlyRefs },
        {
          name: 'Ledger site',
          url: 'https://one.example/',
          line: 'Totals stay put',
          addedBy: 'you',
          at: null,
          problem: null,
          words: null,
          covered: null,
          picture: PIXEL,
        },
      )
      await store('2026-12/mood')
      fs.rmSync(onlyRefs, { recursive: true })

      const failingOpen: OpenStore = (config) => {
        const real = open(config)
        return {
          ...real,
          list: (prefix) =>
            failing === null
              ? real.list(prefix)
              : Promise.reject(new StoreError(failing, 'said the store')),
        }
      }
      started = await startServer({
        dir: path.join(root, '.atelier'),
        port: 0,
        openStore: failingOpen,
        built: how === 'dev' ? null : { log: () => {} },
      })
      browser = await launch()
      held = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    })

    after(async () => {
      await browser?.close()
      await started?.server.close()
    })

    const page = (): Page => {
      if (held === undefined) throw new Error('the gallery never opened')
      return held
    }
    const goto = (query = '') => page().goto(`${started?.url ?? ''}/${query}`)
    const card = (title: string) => page().locator('.at-card', { hasText: title })
    const line = () => page().locator('.at-kept-line')

    it('lists each study once, by the day it was made, and says where it is', async () => {
      await goto()
      await page().getByText('2 studies on this machine, 2 only in the archive').waitFor()
      assert.equal(await card('Checkout').count(), 1)
      assert.match((await card('Checkout').textContent()) ?? '', /only in the archive2 records/)
      assert.match((await card('Receipt').textContent()) ?? '', /archived$/)
      assert.match((await card('Search').textContent()) ?? '', /archived, changed since$/)
      const last = page().locator('.at-index section').last()
      assert.match((await last.textContent()) ?? '', /November 13.*Checkout/)

      await line().getByRole('button', { name: 'On this machine' }).click()
      assert.equal(await card('Checkout').count(), 0)
      await line().getByRole('button', { name: 'All' }).click()
    })

    it('says why the archive cannot be read, keeps local studies, and tries again', async () => {
      for (const [reason, says] of [
        ['offline', /Can’t reach the archive/],
        ['logged-out', /logged out of Cloudflare.*npx wrangler login/],
        ['refused', /Can’t read the archive.*said the store/],
      ] as const) {
        failing = reason
        // oxlint-disable-next-line eslint/no-await-in-loop -- one page, one state at a time
        await goto()
        // oxlint-disable-next-line eslint/no-await-in-loop -- as above
        await line().getByRole('button', { name: 'Try again' }).waitFor()
        // oxlint-disable-next-line eslint/no-await-in-loop -- as above
        assert.match((await line().textContent()) ?? '', says)
        // oxlint-disable-next-line eslint/no-await-in-loop -- as above
        assert.equal(await card('Checkout').count(), 0)
        // oxlint-disable-next-line eslint/no-await-in-loop -- as above
        assert.doesNotMatch((await card('Receipt').textContent()) ?? '', /archived/)
      }
      failing = null
      await line().getByRole('button', { name: 'Try again' }).click()
      await card('Checkout').waitFor()
    })

    it('opens a record on a round that drew, with its stored pictures', async () => {
      await card('Checkout').click()
      await page().locator('.at-design--stored').first().waitFor()
      assert.match(new URL(page().url()).searchParams.get('r') ?? '', /^2026-11\/checkout@/)
      assert.match((await page().locator('.at-canvas').textContent()) ?? '', /The ledger/)
      const picture = page().locator('.at-design__preview img')
      await picture.waitFor()
      const src = (await picture.getAttribute('src')) ?? ''
      const answer = await page().request.get(new URL(src, started?.url).href, {
        headers: { 'sec-fetch-site': 'same-origin' },
      })
      assert.deepEqual(await answer.body(), PIXEL)

      await page().locator('.at-tab', { hasText: 'v2' }).click()
      await page().getByText('v2 no longer draws').waitFor()
      assert.match(page().url(), /checkout%2Fv2%40/)
    })

    it('restores the record on screen, and refuses once the study is here', async () => {
      await page().getByRole('button', { name: 'Restore' }).click()
      await page().getByRole('button', { name: 'Open it' }).waitFor()
      assert.ok(fs.existsSync(path.join(root, '.atelier/2026-11/checkout/2026-11-13-v2')))
      await page().getByRole('button', { name: 'Open it' }).click()
      await page().locator('.at-tab', { hasText: 'Here now' }).waitFor()

      const mine = path.join(root, '.atelier/2026-11/checkout/2026-11-13-v2/broken.tsx')
      fs.writeFileSync(mine, '// mine\n')
      await page().goto(`${started?.url ?? ''}/?r=checkout`)
      // The same record says it was restored; the older one offers to be, and may not.
      await page().getByText('Restored to your studies').waitFor()
      await page().locator('.at-tab', { hasText: 'Not settled' }).last().click()
      await page().getByRole('button', { name: 'Restore' }).click()
      assert.match(
        (await page().locator('.at-record__refused').textContent()) ?? '',
        /Not restored\..*already here/,
      )
      assert.equal(fs.readFileSync(mine, 'utf8'), '// mine\n')
    })

    it('opens a study archived as only its references, in words', async () => {
      await goto()
      assert.match((await card('Mood').textContent()) ?? '', /1 reference/)
      await card('Mood').click()
      await page().getByText('Totals stay put').waitFor()
      const said = (await page().locator('.at-kept-refs').textContent()) ?? ''
      assert.match(said, /01 · yours · approved.*Ledger site.*one\.example/)
      assert.match(page().url(), /mood%2Finspiration%40/)
    })

    it('answers no page but the gallery', async () => {
      for (const at of ['', '/picture?r=x&d=v1/one']) {
        // oxlint-disable-next-line eslint/no-await-in-loop -- two requests
        const answer = await fetch(`${started?.url ?? ''}/__atelier/archive${at}`, {
          headers: { origin: 'http://localhost:9' },
        })
        assert.equal(answer.status, 403)
      }
    })
  })
}

/** A git host that takes no login, and its address. */
async function lockedHost(): Promise<{ url: string; close: () => void }> {
  const server = http.createServer((_req, res) => {
    res.writeHead(401, { 'www-authenticate': 'Basic realm="git"' }).end()
  })
  await new Promise<void>((ready) => {
    server.listen(0, '127.0.0.1', ready)
  })
  const at: AddressInfo | string | null = server.address()
  assert.ok(typeof at === 'object' && at !== null)
  return { url: `http://127.0.0.1:${at.port}/acme/designs.git`, close: () => server.close() }
}

for (const how of ['dev', 'dev --built'] as const) {
  for (const place of ['local', 'refs'] as const) {
    it(`lists, opens and restores from ${place} git refs under \`atelier ${how}\``, async () => {
      const remote = bareRemote('designs')
      const config = place === 'local' ? { in: 'local' } : { in: 'refs', remote }
      const root = hostRepo('archive-gallery', { archive: config })
      fs.rmSync(path.join(root, '.atelier', '2026-01'), { recursive: true, force: true })
      if (place === 'refs') await printed(() => archive(['--confirm'], root))
      const away = writeStudy(root, '2026-11/checkout', { '2026-11-12-v1/ledger.tsx': DESIGN })
      writeStudy(root, '2026-12/receipt', { '2026-12-03-v1/one.tsx': DESIGN })
      await printed(() => archive(['checkout'], root, { render }))
      fs.rmSync(away, { recursive: true })

      const built = how === 'dev' ? null : { log: () => {} }
      const started = await startServer({ dir: path.join(root, '.atelier'), port: 0, built })
      const browser = await launch()
      const locked = await lockedHost()
      try {
        const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
        await page.goto(started.url)
        const card = page.locator('.at-card', { hasText: 'Checkout' })
        await card.waitFor()

        if (place === 'refs') {
          const file = path.join(root, '.atelier', 'atelier.config.json')
          const held = fs.readFileSync(file, 'utf8')
          for (const [at, says] of [
            ['http://127.0.0.1:1/acme/designs.git', /Can’t reach the archive/],
            [locked.url, /Git couldn’t log in.*could not log in to 127\.0\.0\.1/],
            [`${remote}.gone`, /Can’t read the archive.*refused git/],
          ] as const) {
            fs.writeFileSync(file, JSON.stringify({ archive: { in: 'refs', remote: at } }))
            // oxlint-disable-next-line eslint/no-await-in-loop -- one page, one state at a time
            await page.goto(started.url)
            // oxlint-disable-next-line eslint/no-await-in-loop -- as above
            await page.getByRole('button', { name: 'Try again' }).waitFor()
            // oxlint-disable-next-line eslint/no-await-in-loop -- as above
            const line = (await page.locator('.at-kept-line').textContent()) ?? ''
            assert.match(line, says)
            assert.doesNotMatch(line, /Cloudflare|wrangler/)
          }
          fs.writeFileSync(file, held)
          await page.getByRole('button', { name: 'Try again' }).click()
        }

        await card.click()
        const picture = page.locator('.at-design__preview img')
        await picture.waitFor()
        const src = (await picture.getAttribute('src')) ?? ''
        const answer = await page.request.get(new URL(src, started.url).href, {
          headers: { 'sec-fetch-site': 'same-origin' },
        })
        assert.deepEqual(await answer.body(), PIXEL)
        await page.getByRole('button', { name: 'Restore' }).click()
        await page.getByRole('button', { name: 'Open it' }).waitFor()
        assert.ok(fs.existsSync(path.join(away, '2026-11-12-v1', 'ledger.tsx')))
      } finally {
        locked.close()
        await browser.close()
        await started.server.close()
      }
    })
  }
}

it('says there is no archive below the library, having asked nobody', async () => {
  const root = hostRepo('archive-gallery', {})
  writeStudy(root, '2026-12/receipt', { '2026-12-03-v1/one.tsx': DESIGN })
  const { open, opened } = memoryStore()
  const started = await startServer({ dir: path.join(root, '.atelier'), port: 0, openStore: open })
  const browser = await launch()
  try {
    const page = await browser.newPage()
    await page.goto(started.url)
    const below = page.locator('.at-index ~ .at-kept-line')
    await below.waitFor()
    assert.match((await below.textContent()) ?? '', /no archive.*atelier\.config\.json/)
    assert.equal(opened(), 0)
  } finally {
    await browser.close()
    await started.server.close()
  }
})

it('logs in again, once, when the login it holds has stopped working', async () => {
  const root = hostRepo('archive-gallery')
  writeStudy(root, '2026-12/receipt', { '2026-12-03-v1/one.tsx': DESIGN })
  const { open } = memoryStore()
  await printed(() => archive(['receipt'], root, { open, render }))

  /** Which logins have expired, by the order they were made in. */
  const expired = new Set<number>()
  let logins = 0
  const expiring: OpenStore = (config) => {
    const real = open(config)
    const mine = (logins += 1)
    const live = (): void => {
      if (expired.has(mine)) throw new StoreError('logged-out', 'expired')
    }
    return {
      ...real,
      list: async (prefix) => {
        live()
        return real.list(prefix)
      },
      get: async (key) => {
        live()
        return real.get(key)
      },
    }
  }
  const dir = path.join(root, '.atelier')
  const started = await startServer({ dir, port: 0, openStore: expiring })
  try {
    const listed = async (): Promise<string> =>
      (await fetch(`${started.url}/__atelier/archive`)).text()
    const ref = /"ref":"([^"]+)"/.exec(await listed())?.[1] ?? ''
    await listed()
    assert.equal(logins, 1, 'the login is held between requests')

    expired.add(1)
    const picture = await fetch(
      `${started.url}/__atelier/archive/picture?r=${encodeURIComponent(ref)}&d=v1/one`,
    )
    assert.equal(picture.status, 200)
    expired.add(2)
    assert.match(await listed(), /"state":"ready"/)
    assert.equal(logins, 3)
  } finally {
    await started.server.close()
  }
})
