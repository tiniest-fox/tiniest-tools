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

describe('references, on the built page', { skip }, () => {
  it('opens the claim a reference names, not the row it sits in, and a leaf’s page for a leaf, over the route the reader took', async () => {
    if (browser === null) throw new Error('unreachable: the test is skipped')
    const { repo, commit } = fixtureRepo()
    const record = minimalRecord(commit)
    const [one, two] = record.claims
    if (one === undefined || two === undefined) throw new Error('the minimal record has two claims')
    const folder = writeRecord(tmpDir('refs-page'), {
      ...record,
      claims: [
        { ...one, line: 'Leans on [step b](#two.a).' },
        {
          ...two,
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
    try {
      await tab.goto(pathToFileURL(html).href)
      // The reference sits in the row of `one`, whose own click would open `drawer:one`.
      await tab.locator('[data-row="one"] a[data-ref="two.a"]').click()
      await tab.locator('[data-drawer="drawer:two.a"]').waitFor()
      assert.equal(await tab.locator('[data-drawer="drawer:one"]').count(), 0)
      assert.equal(new URL(tab.url()).hash, '')
      // The stack is the route, not the tree: `two`, the page `two.a` sits on, never opened.
      assert.equal(await tab.locator('[data-spine]').count(), 1)
      await tab.locator('[data-spine="0"]').click()
      await tab.locator('[data-row="two"] > button').click()
      // `one.r` is a leaf, so its reference opens `one`, the page its row is on.
      await tab.locator('[data-drawer="drawer:two"] a[data-ref="one.r"]').click()
      await tab.locator('[data-drawer="drawer:one"]').waitFor()
      // `one` sits over `two`, where the reader came from.
      assert.equal(await tab.locator('[data-spine="1"]').getAttribute('title'), 'two — Claim two')
      // A claim already in the route is pushed again, not closed back to.
      await tab.locator('[data-drawer="drawer:one"] a[data-ref="two.a"]').click()
      await tab.locator('[data-drawer="drawer:two.a"] a[data-ref="two"]').click()
      await tab.locator('[data-drawer="drawer:two"]').waitFor()
      assert.equal(await tab.locator('[data-spine]').count(), 4)
      assert.equal(await tab.locator('[data-spine="1"]').getAttribute('title'), 'two — Claim two')
      // Its close goes back along the route, to `two.a`.
      await tab.getByRole('button', { name: 'Close this drawer' }).click()
      await tab.locator('[data-drawer="drawer:two.a"]').waitFor()
    } finally {
      await tab.close()
    }
  })
})
