import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { after, describe, it, mock } from 'node:test'
import { launch } from '../src/audit/launch.ts'
import { build } from '../src/cli/build.ts'
import { publish, publishedPage } from '../src/cli/publish.ts'
import { UsageError } from '@tiniestfox/kit/errors'
import { faviconLink } from '@tiniestfox/kit/ui/favicon'
import { FAVICON } from '../src/page/config.ts'
import { fixtureRepo, minimalRecord, tmpDir, writeRecord } from './support.ts'

/*
 * What `publish` puts on R2, short of putting it there: the open page is `build`'s, and the
 * sealed one shows nothing of the record until the merged commit's SHA opens it. The upload
 * is wrangler's and is not run here. The sealed page is opened in a browser, and those
 * tests skip without one.
 */

const browser = await launch().catch(() => null)
const skip = browser === null ? 'no browser launches: npx playwright install chromium' : false
after(async () => {
  await browser?.close()
})

// `build` prints what `check` prints; the tests read the result, not stdout.
async function quietly<T>(f: () => T | Promise<T>): Promise<T> {
  const log = mock.method(console, 'log', () => {})
  try {
    return await f()
  } finally {
    log.mock.restore()
  }
}

/** A record whose second claim is called `forget-two`, which a gate must not read as asking. */
function record(): { repo: string; commit: string; file: string; dir: string } {
  const { repo, commit } = fixtureRepo()
  const r = minimalRecord(commit)
  const two = r.claims[1]
  if (two === undefined) throw new Error('the minimal record has no second claim')
  two.id = 'forget-two'
  two.title = 'The claim behind the link'
  const dir = tmpDir('publish')
  return { repo, commit, file: writeRecord(dir, r), dir }
}

async function sealedFile(): Promise<{ url: string; commit: string }> {
  const { repo, commit, file, dir } = record()
  const page = await quietly(() => publishedPage({ record: file, repo, unsealed: false }))
  const out = path.join(dir, 'sealed.html')
  fs.writeFileSync(out, page.html)
  return { url: pathToFileURL(out).href, commit }
}

describe('publish', () => {
  it('publishes --unsealed as exactly the page build writes', async () => {
    const { repo, file, dir } = record()
    const out = path.join(dir, 'built.html')
    const page = await quietly(async () => {
      build([file, '--repo', repo, '--out', out])
      return publishedPage({ record: file, repo, unsealed: true })
    })
    assert.equal(page.html, fs.readFileSync(out, 'utf8'))
    assert.equal(page.slug, 'r')
    assert.equal(page.password, null)
  })

  it('seals with the head commit, and leaves the record out of the page', async () => {
    const { repo, commit, file } = record()
    const page = await quietly(() => publishedPage({ record: file, repo, unsealed: false }))
    assert.equal(page.password, commit)
    assert.match(page.html, /<title>walkdown<\/title>/)
    // The tab names the tool before the page is open, outside the encryption.
    assert.ok(page.html.includes(faviconLink(FAVICON)))
    for (const said of ['A change', 'The claim behind the link', 'Why it was made', commit]) {
      assert.ok(!page.html.includes(said), `the sealed page says "${said}"`)
    }
  })

  it('refuses without a record and a repository', async () => {
    await assert.rejects(publish(['--repo', '.']), UsageError)
  })

  it(
    'opens with the SHA and nothing else, landing on the claim a link named',
    { skip },
    async () => {
      if (browser === null) throw new Error('unreachable: the test is skipped')
      const { url, commit } = await sealedFile()
      const context = await browser.newContext()
      try {
        const tab = await context.newPage()
        await tab.goto(`${url}#forget-two`)
        assert.equal(await tab.title(), 'walkdown')
        assert.ok(!(await tab.content()).includes('The claim behind the link'))

        await tab.fill('input[type=password]', commit.slice(0, 7))
        await tab.click('button[type=submit]')
        await tab.locator('.tf-gate p', { hasText: 'that is not the password' }).waitFor()
        await tab.fill('input[type=password]', commit)
        await tab.click('button[type=submit]')
        await tab.waitForSelector('.tf-gate', { state: 'detached' })
        assert.equal(await tab.title(), 'A change')
        assert.equal(new URL(tab.url()).hash, '#forget-two')
        await tab.getByRole('heading', { name: 'The claim behind the link' }).waitFor()

        // Remembered: the same link opens straight onto its claim, and forgets nothing.
        const again = await context.newPage()
        await again.goto(`${url}#forget-two`)
        await again.getByRole('heading', { name: 'The claim behind the link' }).waitFor()
        assert.equal(await again.locator('.tf-gate').count(), 0)
      } finally {
        await context.close()
      }
    },
  )

  it('forgets on ?forget, and asks again', { skip }, async () => {
    if (browser === null) throw new Error('unreachable: the test is skipped')
    const { url, commit } = await sealedFile()
    const context = await browser.newContext()
    try {
      const tab = await context.newPage()
      await tab.goto(url)
      await tab.fill('input[type=password]', commit)
      await tab.click('button[type=submit]')
      await tab.waitForSelector('.tf-gate', { state: 'detached' })

      await tab.goto(`${url}?forget`)
      assert.equal(await tab.textContent('.tf-gate p'), 'forgotten on this machine')
      await tab.goto(url)
      assert.equal(await tab.locator('.tf-gate input[type=password]').isEnabled(), true)
      assert.equal(await tab.textContent('.tf-gate p'), '')
    } finally {
      await context.close()
    }
  })
})
