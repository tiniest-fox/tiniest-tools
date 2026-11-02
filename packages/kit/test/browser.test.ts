// # Launching a browser, and what it falls back to

import assert from 'node:assert/strict'
import { it } from 'node:test'
import { launchChromium } from '../src/browser.ts'

/** What the fake launch was asked for. */
type Options = { channel?: string; executablePath?: string } | undefined

/** A Playwright whose launch records what it was asked for and succeeds only for `works`. */
function fake(works: (options: Options) => boolean) {
  const asked: Options[] = []
  const browser = { name: 'browser' }
  const chromium = {
    launch: (options?: Options) => {
      asked.push(options)
      return works(options)
        ? Promise.resolve(browser)
        : Promise.reject(new Error('Executable doesn’t exist\nbanner'))
    },
  }
  return { asked, browser, load: () => Promise.resolve({ chromium }) }
}

it('names the tool when Playwright is not installed', async () => {
  await assert.rejects(
    launchChromium(() => Promise.reject(new Error('Cannot find package')), 'walkdown'),
    /playwright is not installed beside walkdown/,
  )
})

it('uses Playwright’s Chromium first and says nothing', async () => {
  const p = fake(() => true)
  const notes: string[] = []
  const got = await launchChromium(p.load, 'atelier', (l) => notes.push(l), {})
  assert.equal(got, p.browser)
  assert.deepEqual(p.asked, [undefined])
  assert.deepEqual(notes, [])
})

it('falls back to installed Chrome and says so', async () => {
  const p = fake((o) => o?.channel === 'chrome')
  const notes: string[] = []
  await launchChromium(p.load, 'atelier', (l) => notes.push(l), {})
  assert.deepEqual(p.asked, [undefined, { channel: 'chrome' }])
  assert.deepEqual(notes, ['using installed Chrome: Playwright’s Chromium is not installed'])
})

it('uses only the browser named in the environment', async () => {
  const p = fake(() => false)
  await assert.rejects(
    launchChromium(p.load, 'atelier', undefined, { TINIESTFOX_BROWSER: '/opt/brave' }),
    /\/opt\/brave: Executable doesn’t exist/,
  )
  assert.deepEqual(p.asked, [{ executablePath: '/opt/brave' }])
})

it('lists every browser it tried and says how to fix it', async () => {
  const p = fake(() => false)
  await assert.rejects(launchChromium(p.load, 'atelier', undefined, {}), (err: unknown) => {
    assert.ok(err instanceof Error)
    assert.equal(
      err.message,
      [
        'could not launch a browser.',
        '  Playwright’s Chromium: Executable doesn’t exist',
        '  installed Chrome: Executable doesn’t exist',
        '  installed Edge: Executable doesn’t exist',
        '  Try: npx playwright install chromium, or set TINIESTFOX_BROWSER to a Chromium-family browser',
      ].join('\n'),
    )
    return true
  })
})
