import assert from 'node:assert/strict'
import path from 'node:path'
import { after as afterAll, describe, it, mock } from 'node:test'
import { pathToFileURL } from 'node:url'
import { DESK } from '../src/audit/audit.ts'
import { launch } from '../src/audit/launch.ts'
import { buildPage } from '../src/cli/build.ts'
import { claimOf, refsIn, replaceRefs } from '../src/record/refs.ts'
import { fixtureRepo, minimalRecord, tmpDir, writeRecord } from './support.ts'

describe('references', () => {
  it('finds a link to `#` and an id, with code in its words, and no other link', () => {
    const text =
      'A [`save.flag` guard](#save.flag), [docs](https://x.y), [none](#).\nThen [b](#a.b).'
    assert.deepEqual(
      refsIn(text).map((r) => [r.words, r.id, r.line]),
      [
        ['`save.flag` guard', 'save.flag', 0],
        ['b', 'a.b', 1],
      ],
    )
  })

  it('skips a link quoted in a code span or a fence', () => {
    const text = 'Write `[x](#a)`.\n\n```md\n[y](#b)\n```\n\n~~~\n[z](#c)\n~~~\n[w](#d)'
    assert.deepEqual(
      refsIn(text).map((r) => r.id),
      ['d'],
    )
  })

  it('rewrites each reference and keeps the rest as written', () => {
    assert.equal(
      replaceRefs('See [a](#x) and `[b](#y)` and [c](#z).', (r) => `<${r.id}>`),
      'See <x> and `[b](#y)` and <z>.',
    )
  })

  it('reads a percent-encoded id back', () => {
    assert.equal(claimOf('#caf%C3%A9'), 'café')
    assert.equal(claimOf('https://x.y'), null)
  })
})

const browser = await launch().catch(() => null)
const skip = browser === null ? 'no browser launches: npx playwright install chromium' : false
afterAll(async () => {
  await browser?.close()
})

describe('references and the outline, on the built page', { skip }, () => {
  it('opens a claim in place of the page, by its address, with the tree and the way back beside it', async () => {
    if (browser === null) throw new Error('unreachable: the test is skipped')
    const { repo, commit } = fixtureRepo()
    const record = minimalRecord(commit)
    const [one, two] = record.claims
    if (one === undefined || two === undefined) throw new Error('the minimal record has two claims')
    const folder = writeRecord(tmpDir('refs-page'), {
      ...record,
      sections: [{ heading: 'The second', at: 1 }],
      claims: [
        { ...one, line: 'Leans on [step b](#two.a).' },
        {
          ...two,
          context: ['after the first', 'the second'],
          body: ['See [the risk](#one.r).'],
          claims: [
            { id: 'two.a', title: 'Step b', line: 'Under [two](#two).', code: ['a.txt#2:1-3'] },
          ],
        },
      ],
    })
    const html = path.join(tmpDir('refs-page'), 'page.html')
    const log = mock.method(console, 'log', () => undefined)
    try {
      buildPage({ record: folder, repo, out: html })
    } finally {
      log.mock.restore()
    }
    const tab = await browser.newPage({ viewport: DESK })
    const outline = async (): Promise<string[]> => {
      const rows = tab.locator('[data-outline]')
      const ids = await Promise.all(
        Array.from({ length: await rows.count() }, (_, i) =>
          rows.nth(i).getAttribute('data-outline'),
        ),
      )
      return ids.map((id) => id ?? '')
    }
    try {
      await tab.goto(pathToFileURL(html).href)
      await tab.locator('[data-page="r"]').waitFor()
      // Leaves are left out of the outline, and only the lit claim's branch is open.
      assert.deepEqual(await outline(), ['r', 'one', 'two'])
      assert.equal(await tab.locator('[data-outline-section]').innerText(), 'THE SECOND')
      assert.equal(await tab.locator('[data-page="r"] [data-section]').innerText(), 'The second')
      // The reference sits in the row of `one`, whose own click would open `one`.
      await tab.locator('[data-row="one"] a[data-ref="two.a"]').click()
      await tab.locator('[data-page="two.a"]').waitFor()
      assert.equal(await tab.locator('[data-page="r"]').count(), 0)
      assert.equal(new URL(tab.url()).hash, '#two.a')
      // The trail is the claim's place in the tree, not the way the reader came.
      assert.match(await tab.locator('[data-trail]').innerText(), /r\s*›\s*two\s*›\s*two\.a/)
      assert.deepEqual(await outline(), ['r', 'one', 'two', 'two.a'])
      assert.equal(await tab.locator('[data-outline="two.a"] [aria-current="page"]').count(), 1)
      // Back is the reader's history: to the top page, where they were.
      await tab.getByRole('button', { name: 'Back', exact: true }).click()
      await tab.locator('[data-page="r"]').waitFor()
      await tab.goForward()
      await tab.locator('[data-page="two.a"]').waitFor()
      // Up the trail to `two`, whose breadcrumb sits over its title.
      await tab.locator('[data-trail] button', { hasText: /^two$/ }).click()
      await tab.locator('[data-page="two"]').waitFor()
      assert.equal(
        await tab.locator('[data-page="two"] [data-context]').innerText(),
        'after the first\n›\nthe second',
      )
      // `one.r` is a leaf, so its reference opens `one`, the page its row is on, with it lit.
      await tab.locator('[data-page="two"] a[data-ref="one.r"]').click()
      await tab.locator('[data-page="one"]').waitFor()
      assert.equal(new URL(tab.url()).hash, '#one.r')
      await tab.locator('[data-row="one.r"] > button[aria-current="true"]').waitFor()
      // A reload stays where it was.
      await tab.reload()
      await tab
        .locator('[data-page="one"] [data-row="one.r"] > button[aria-current="true"]')
        .waitFor()
    } finally {
      await tab.close()
    }
  })
})
