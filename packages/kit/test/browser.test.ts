import assert from 'node:assert/strict'
import { it } from 'node:test'
import { launchChromium } from '../src/browser.ts'

it('names the tool when Playwright is not installed', async () => {
  await assert.rejects(
    launchChromium(() => Promise.reject(new Error('Cannot find package')), 'walkdown'),
    /playwright is not installed beside walkdown/,
  )
})

it('keeps the first line of a launch failure and says how to fix it', async () => {
  const chromium = { launch: () => Promise.reject(new Error('Executable doesn’t exist\nbanner')) }
  await assert.rejects(
    launchChromium(() => Promise.resolve({ chromium }), 'atelier'),
    (err: unknown) => {
      assert.ok(err instanceof Error)
      assert.equal(
        err.message,
        'could not launch Chromium (Executable doesn’t exist).\n  Try: npx playwright install chromium',
      )
      return true
    },
  )
})
