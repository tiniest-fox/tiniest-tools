// # The library's pictures
//
// A gallery left alone pictures every study's card, and each picture goes when its round's
// folder changes and not before. In a browser, because a picture is a render, and because what
// stands in for a round being built is only ever on screen for a moment.

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { after, before, describe, it } from 'node:test'
import type { Browser } from 'playwright'
import { launch } from '../src/cli/manifest.ts'
import { captureCard } from '../src/cli/shot.ts'
import { discover } from '../src/lib/paths.ts'
import { picturesOf } from '../src/lib/previews.ts'
import { startServer, type Started } from '../src/vite/server.ts'
import { builtState, design, edit, library, post, roundId, until } from './library.ts'

let browser: Browser | undefined
const open: Started[] = []

before(async () => {
  browser = await launch()
})
after(async () => {
  await Promise.all(open.map((one) => one.server.close()))
  await browser?.close()
})

/** The one browser every gallery here shares. */
const chromium = (): Browser => {
  if (browser === undefined) throw new Error('never launched')
  return browser
}

/** A running gallery, with the designs it took pictures of and the rounds it built, in turn. */
type Running = Started & { taken: string[]; said: string[]; built: string[] }

/** Start a gallery that takes pictures as `atelier dev` does. */
async function gallery(dir: string, mode: 'live' | 'built'): Promise<Running> {
  const built: string[] = []
  const log = (line: string): void => void built.push(/built (\S+)/.exec(line)?.[1] ?? line)
  const started = await startServer({ dir, port: 0, built: mode === 'built' ? { log } : null })
  open.push(started)
  const taken: string[] = []
  const said: string[] = []
  started.pictures.start(
    async (id) => {
      const picture = await captureCard(chromium(), started.url, id)
      taken.push(id)
      return picture
    },
    (line) => said.push(line),
  )
  return { ...started, taken, said, built }
}

/** Every study's picture's version, by study, for those that have one. */
function pictured(dir: string): Record<string, string> {
  return Object.fromEntries(
    discover(dir).flatMap((study) =>
      study.rounds.flatMap((round) =>
        [...picturesOf(dir, round).values()].map(({ version }) => [study.slug, version]),
      ),
    ),
  )
}

/** How many studies have a picture. */
const count = (dir: string): number => Object.keys(pictured(dir)).length
/** Long enough for something to have happened that should not. */
const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

for (const mode of ['live', 'built'] as const) {
  describe(`a ${mode} gallery's pictures`, { concurrency: false }, () => {
    it('fill the library on an open page, survive a restart, and follow the folder', async () => {
      const at = library(`pictures-${mode}`, { studies: 8, imports: true })
      at.write('2026-02/study-8/2026-01-01-v0/a.tsx', design('Older'), 200)
      const shared = at.write('2026-02/study-8/2026-02-01-v1/shared.ts', 'export {}', 200)
      const first = await gallery(at.dir, mode)
      const page = await chromium().newPage({ viewport: { width: 1280, height: 720 } })
      await page.goto(first.url)
      await page.locator('.at-card').first().waitFor()

      // Opened part way through: its picture is the next one taken.
      await until('the first picture', () => first.taken.length >= 1)
      const late = mode === 'built' ? 7 : 6
      await post(first, '/__atelier/opened', { round: roundId(late) })
      const sofar = first.taken.length
      await until('the opened study was pictured', () => first.taken.includes(`${roundId(late)}/a`))
      assert.ok(first.taken.indexOf(`${roundId(late)}/a`) <= sofar + 1, first.taken.join(' '))

      await until('every study was pictured', () => count(at.dir) === 8)
      await page.locator('.at-card__thumb img').nth(7).waitFor({ state: 'attached' })
      assert.equal(await page.locator('.at-card__thumb iframe').count(), 0, 'a card is still live')
      assert.ok(!first.taken.some((id) => id.includes('/v0/')), 'an older round was pictured')
      if (mode === 'built') assert.ok(!first.built.includes('2026-02/study-8/v0'))

      const kept = pictured(at.dir)
      const second = await gallery(at.dir, mode)
      await pause(3500)
      assert.deepEqual(second.taken, [], 'a current picture was taken again')
      if (mode === 'built') assert.equal(second.built.length, 6, second.built.join(' '))

      // The app's code: nothing is retired, until the study is opened.
      edit(at.app, `export const label = 'After'\n`)
      await pause(4500)
      assert.deepEqual(second.taken, [])
      await post(second, '/__atelier/opened', { round: roundId(3) })
      await until('the opened study was pictured again', () => {
        const now = pictured(at.dir)['study-3']
        return now !== undefined && now !== kept['study-3']
      })

      // A shared file: that study's alone, and the open page gives the old one up.
      second.taken.length = 0
      const cards = await chromium().newPage({ viewport: { width: 1280, height: 720 } })
      await cards.goto(second.url)
      const image = cards.locator('.at-card', { hasText: 'Study 8' }).locator('img')
      const old = await image.getAttribute('src')
      edit(shared, 'export const a = 1')
      assert.equal(pictured(at.dir)['study-8'], undefined, 'the old picture still passes')
      await until('the edited study was pictured again', () => count(at.dir) === 8)
      await until('the page drew the new one', async () => {
        const now = await image.getAttribute('src', { timeout: 200 }).catch(() => null)
        return now !== null && now !== old
      })
      assert.deepEqual([...new Set(second.taken)], [`${roundId(8)}/a`])
      if (mode === 'built') assert.ok(!second.built.includes('2026-02/study-8/v0'))
      await page.close()
      await cards.close()
    })

    it('leave out a design that does not render, without trying it over and over', async () => {
      const at = library(`pictures-broken-${mode}`, { studies: 3 })
      const broken = path.join(at.dir, '2026-02/study-1/2026-02-01-v1/a.tsx')
      at.write('2026-02/study-1/2026-02-01-v1/a.tsx', `import './nowhere'\n${design('Broken')}`, 1)
      const first = await gallery(at.dir, mode)
      await until('the others were pictured', () => count(at.dir) === 2)
      await pause(1000)
      const tries = first.taken.filter((id) => id.includes('study-1')).length
      assert.ok(tries <= 2, `tried ${tries} times`)
      await pause(2500)
      assert.equal(first.taken.filter((id) => id.includes('study-1')).length, tries)
      const second = await gallery(at.dir, mode)
      await pause(3500)
      assert.deepEqual(second.taken, [], 'a restart tried it again')
      assert.deepEqual(second.said, [])

      edit(broken, design('Mended'))
      await until('the mended design was pictured', () => count(at.dir) === 3)
    })

    it('are done without where there is no browser, which is said once', async () => {
      const at = library(`pictures-none-${mode}`, { studies: 2 })
      const started = await startServer({
        dir: at.dir,
        port: 0,
        built: mode === 'built' ? { log: () => {} } : null,
      })
      open.push(started)
      let asked = 0
      const said: string[] = []
      started.pictures.start(
        () => {
          asked += 1
          return Promise.reject(new Error('no Chromium here\nmore about it'))
        },
        (line) => said.push(line),
      )
      await until('it was said', () => said.length > 0)
      await post(started, '/__atelier/opened', { round: roundId(2) })
      await pause(2500)
      assert.equal(asked, 1)
      assert.equal(said.length, 1)
      assert.match(said[0] ?? '', /no Chromium here$/)
      const page = await chromium().newPage()
      await page.goto(`${started.url}/?p=study-2`)
      await page.frameLocator('iframe.at-frame').locator('h1').first().waitFor()
      await page.close()
    })
  })
}

// ## Opening a study not built yet

describe('opening an unbuilt study in a built gallery', () => {
  for (const [shell, viewport] of [
    ['desktop', { width: 1280, height: 720 }],
    ['phone', { width: 390, height: 844 }],
  ] as const) {
    it(`stands its picture in until the live design has drawn, on a ${shell}`, async () => {
      const at = library(`standing-${shell}`, { studies: 8 })
      const first = await gallery(at.dir, 'built')
      await until('every study was pictured', () => count(at.dir) === 8)
      // One that has no picture, and is not among the likely either.
      for (const name of fs.readdirSync(path.join(at.dir, '.cache/previews'))) {
        if (name.includes('study-7')) {
          fs.rmSync(path.join(at.dir, '.cache/previews', name), { recursive: true })
        }
      }
      assert.ok(first.built.includes(roundId(8)))

      // No pictures taken here, so what is unbuilt stays so until it is opened.
      const started = await startServer({ dir: at.dir, port: 0, built: { log: () => {} } })
      open.push(started)
      await until('the likely were built', async () => {
        const units = Object.values(await builtState(started))
        return units.filter((unit) => JSON.stringify(unit).includes('"entry"')).length === 6
      })
      const page = await chromium().newPage({ viewport })
      // Held, so the moment between the click and the build can be looked at.
      const { promise: held, resolve: release } = Promise.withResolvers<void>()
      await page.route('**/__atelier/built/look', async (route) => {
        await held
        await route.continue()
      })
      const card = shell === 'phone' ? '.at-phone__study' : '.at-card'
      await page.goto(started.url)
      const eight = page.locator(card, { hasText: 'Study 8' })
      await eight.locator('img').waitFor()
      assert.equal(await page.getByText('Building…').count(), 0)
      assert.equal(await page.locator(`${card} .at-built-spin`).count(), 0)
      // With no picture, a card says the design's name and nothing of a build.
      const seven = page.locator(card, { hasText: 'Study 7' })
      assert.equal(await seven.locator('.at-built-hole').first().textContent(), 'a')

      await eight.click()
      await page.locator('.at-built-standin').first().waitFor()
      assert.equal(await page.locator('.at-built-stamp').first().textContent(), 'building')
      assert.equal(await page.locator('iframe.at-frame').count(), 0)
      release()
      await page.frameLocator('iframe.at-frame').getByText('Study 8').first().waitFor()
      await page.locator('.at-built-standin').waitFor({ state: 'detached' })
      await page.close()
    })
  }
})
