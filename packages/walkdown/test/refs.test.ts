import assert from 'node:assert/strict'
import path from 'node:path'
import { after as afterAll, describe, it, mock } from 'node:test'
import { pathToFileURL } from 'node:url'
import type { Page as Tab } from 'playwright'
import { DESK } from '../src/audit/audit.ts'
import { launch } from '../src/audit/launch.ts'
import { buildPage } from '../src/cli/build.ts'
import { claimOf, refsIn, replaceRefs } from '../src/record/refs.ts'
import { PKG_ROOT } from '../src/lib/paths.ts'
import { FIXTURE_INVENTED, fixtureRepo, minimalRecord, tmpDir, writeRecord } from './support.ts'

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
    // Three pages are too few for the outline to stand, so at desk it is the INDEX menu.
    const index = tab.locator('[data-index] > button')
    const outline = async (): Promise<string[]> => {
      await index.click()
      const rows = tab.locator('[data-outline]')
      const ids = await Promise.all(
        Array.from({ length: await rows.count() }, (_, i) =>
          rows.nth(i).getAttribute('data-outline'),
        ),
      )
      await index.click()
      return ids.map((id) => id ?? '')
    }
    try {
      await tab.goto(pathToFileURL(html).href)
      await tab.locator('[data-page="r"]').waitFor()
      // Leaves are left out of the outline, and only the lit claim's branch is open.
      assert.equal(await tab.locator('[data-outline-root]').count(), 0)
      assert.deepEqual(await outline(), ['r', 'one', 'two'])
      await index.click()
      assert.equal(await tab.locator('[data-outline-section]').innerText(), 'THE SECOND')
      await index.click()
      assert.equal(await tab.locator('[data-page="r"] [data-section]').innerText(), 'The second')
      // The reference sits in the row of `one`, whose own click would open `one`.
      await tab.locator('[data-row="one"] a[data-ref="two.a"]').click()
      await tab.locator('[data-page="two.a"]').waitFor()
      assert.equal(await tab.locator('[data-page="r"]').count(), 0)
      assert.equal(new URL(tab.url()).hash, '#two.a')
      // The trail is the claim's place in the tree, not the way the reader came.
      assert.match(await tab.locator('[data-trail]').innerText(), /r\s*›\s*two\s*›\s*two\.a/)
      assert.deepEqual(await outline(), ['r', 'one', 'two', 'two.a'])
      await index.click()
      assert.equal(await tab.locator('[data-outline="two.a"] [aria-current="page"]').count(), 1)
      await index.click()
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

/** The row of `id`, lit, and inside the window once the page has settled. */
async function lit(tab: Tab, id: string) {
  const row = tab.locator(`[data-row="${id}"] > button[aria-current="true"]`)
  await row.waitFor()
  await tab.waitForTimeout(300)
  const box = await row.boundingBox()
  assert.ok(box !== null && box.y >= 0 && box.y + box.height <= DESK.height, `${id} is off screen`)
}

const leaf = (id: string) => ({
  id,
  title: `Leaf ${id}`,
  line: `Why ${id}.`,
  body: [`Says ${id}.`],
})

describe('a leaf opened by its address, wherever the page draws it', { skip }, () => {
  /** Builds `record` from `repo` and opens it at `#<hash>`, handing the tab to `f`. */
  async function at(
    built: { record: string; repo: string },
    hash: string,
    f: (tab: Tab) => Promise<void>,
  ) {
    if (browser === null) throw new Error('unreachable: the test is skipped')
    const html = path.join(tmpDir('leaf-page'), 'page.html')
    const log = mock.method(console, 'log', () => undefined)
    try {
      buildPage({ ...built, out: html })
    } finally {
      log.mock.restore()
    }
    const tab = await browser.newPage({ viewport: DESK })
    try {
      await tab.goto(`${pathToFileURL(html).href}#${hash}`)
      await f(tab)
    } finally {
      await tab.close()
    }
  }

  function record(): { record: string; repo: string } {
    const { repo, commit } = fixtureRepo()
    const folder = writeRecord(tmpDir('leaf-record'), {
      ...minimalRecord(commit),
      body: [{ type: 'snippet', code: ['a.txt#1'], annotations: [{ lines: '1-2', claim: 'n' }] }],
      claims: [
        leaf('n'),
        {
          id: 'f',
          title: 'A flow',
          line: 'Two steps.',
          body: [{ type: 'flow', steps: ['s1', 's2'] }],
          claims: [leaf('s1'), leaf('s2')],
        },
        {
          id: 'g',
          title: 'A fan',
          line: 'One value, two readers.',
          body: [
            {
              type: 'flow',
              steps: [{ label: 'v = 1' }, 'r1', 'r2'],
              hops: ['r1', 'r2'].map((to) => ({ from: 'v = 1', to })),
            },
          ],
          claims: [leaf('r1'), leaf('r2')],
        },
      ],
    })
    return { record: folder, repo }
  }

  it('lights a leaf drawn as a flow step on its parent’s page', async () => {
    await at(record(), 's2', async (tab) => {
      await tab.locator('[data-page="f"]').waitFor()
      await lit(tab, 's2')
      assert.equal(await tab.locator('[data-row="s1"] > button[aria-current="true"]').count(), 0)
    })
  })

  it('lights a leaf drawn as a snippet’s annotation', async () => {
    await at(record(), 'n', async (tab) => {
      await tab.locator('[data-page="r"]').waitFor()
      await lit(tab, 'n')
    })
  })

  it('opens #91’s route on the lens that draws route.stuck, and lights it', async () => {
    await at({ record: FIXTURE_INVENTED, repo: PKG_ROOT }, 'route.stuck', async (tab) => {
      await tab.locator('[data-page="route"]').waitFor()
      await lit(tab, 'route.stuck')
      const picked = tab.locator('[data-lenses] > button[aria-pressed="true"]')
      assert.match(await picked.innerText(), /stuck, then skipped/)
    })
  })

  it('lights a leaf drawn as a fan’s reader', async () => {
    await at(record(), 'r2', async (tab) => {
      await tab.locator('[data-page="g"] [data-flow="fan"]').waitFor()
      await lit(tab, 'r2')
      assert.equal(await tab.locator('[data-row="r1"] > button[aria-current="true"]').count(), 0)
    })
  })

  it('re-picks the lens for a leaf reached from its own page, after the reader picked another', async () => {
    await at({ record: FIXTURE_INVENTED, repo: PKG_ROOT }, 'route', async (tab) => {
      await tab.locator('[data-page="route"]').waitFor()
      const lenses = tab.locator('[data-lenses] > button')
      const pressed = tab.locator('[data-lenses] > button[aria-pressed="true"]')
      const stuck = tab.locator('[data-row="route.stuck"]')
      assert.match(await pressed.innerText(), /asks, then files/)
      assert.equal(await stuck.count(), 0)
      // A link on the same page: the page stays mounted, and the flow re-picks its lens.
      await tab.evaluate('location.hash = "route.stuck"')
      await lit(tab, 'route.stuck')
      assert.match(await pressed.innerText(), /stuck, then skipped/)
      // The reader picks the lens that hides it; the address does not move, so it stays hidden.
      await lenses.nth(0).dispatchEvent('click')
      await stuck.waitFor({ state: 'detached' })
      // Back to `#route` keeps the reader's pick; forward to the leaf again re-picks.
      await tab.goBack()
      await tab.waitForFunction('location.hash === "#route"')
      assert.match(await pressed.innerText(), /asks, then files/)
      await tab.goForward()
      await lit(tab, 'route.stuck')
      assert.match(await pressed.innerText(), /stuck, then skipped/)
    })
  })
})

/** A page whose top page opens on a snippet with two long annotations, and prose after it. */
function annotatedPage(): string {
  const { repo, commit } = fixtureRepo()
  // Rows long enough that the annotations run well past the code.
  const long = (id: string) => ({ ...leaf(id), line: `Why ${id}. ${'And more. '.repeat(90)}` })
  const folder = writeRecord(tmpDir('annotated-record'), {
    ...minimalRecord(commit),
    body: [
      {
        type: 'snippet',
        code: ['a.txt#1'],
        annotations: [
          { lines: '2-3', claim: 'n1' },
          { lines: '7-8', claim: 'n2' },
        ],
      },
      'After the snippet.\n\n'.repeat(60),
    ],
    claims: [long('n1'), long('n2'), ...minimalRecord(commit).claims],
  })
  const html = path.join(tmpDir('annotated-page'), 'page.html')
  const log = mock.method(console, 'log', () => undefined)
  try {
    buildPage({ record: folder, repo, out: html })
  } finally {
    log.mock.restore()
  }
  return html
}

/** The lines the pinned code has lit, by their place in the hunk. */
async function litLines(tab: Tab): Promise<(string | null)[]> {
  const lines = tab.locator('[data-pinned] [data-line].bg-raised')
  return Promise.all(
    Array.from({ length: await lines.count() }, (_, i) => lines.nth(i).getAttribute('data-line')),
  )
}

describe('an annotated snippet, on the built page', { skip }, () => {
  it('pins its code while its annotations scroll past, lighting the lines of the one being read', async () => {
    if (browser === null) throw new Error('unreachable: the test is skipped')
    const html = annotatedPage()
    const tab = await browser.newPage({ viewport: DESK })
    const topOf = async (where: string): Promise<number> =>
      (await tab.locator(where).boundingBox())?.y ?? Number.NaN
    const readTo = async (id: string) => {
      const by = (await topOf(`[data-annotation="${id}"]`)) - DESK.height * 0.25
      await tab.evaluate(`window.scrollBy(0, ${by})`)
      await tab.locator(`[data-annotation="${id}"][data-read]`).waitFor()
    }
    try {
      await tab.goto(pathToFileURL(html).href)
      await tab.locator('[data-annotated]').waitFor()
      // Before the reader reaches it, nothing is being read and no line is dimmed.
      await tab.evaluate('window.scrollTo(0, 0)')
      assert.equal(await tab.locator('[data-annotation][data-read]').count(), 0)
      await readTo('n1')
      assert.deepEqual(await litLines(tab), ['2', '3'])
      await readTo('n2')
      // The code has stayed pinned 16px from the window's top while the rows moved on.
      assert.equal(Math.round(await topOf('[data-pinned]')), 16)
      assert.deepEqual(await litLines(tab), ['7', '8'])
    } finally {
      await tab.close()
    }
  })

  it('lets the reading line, not a pointer resting over the rows, light the lines as the wheel scrolls', async () => {
    if (browser === null) throw new Error('unreachable: the test is skipped')
    const tab = await browser.newPage({ viewport: DESK })
    const inked = async (): Promise<(string | null)[]> => {
      const rows = tab.locator('[data-annotation].border-ink')
      return Promise.all(
        Array.from({ length: await rows.count() }, (_, i) =>
          rows.nth(i).getAttribute('data-annotation'),
        ),
      )
    }
    try {
      await tab.goto(pathToFileURL(annotatedPage()).href)
      await tab.locator('[data-annotated]').waitFor()
      const column = await tab.locator('[data-annotation="n1"]').boundingBox()
      if (column === null) throw new Error('n1 is drawn')
      const x = column.x + column.width / 2
      // Moving the pointer onto a row lights its lines over the reading line's, until a scroll.
      await tab.mouse.move(x, column.y + 30)
      await tab.mouse.move(x, column.y + 34)
      assert.deepEqual(await inked(), ['n1'])
      assert.deepEqual(await litLines(tab), ['2', '3'])
      await tab.mouse.wheel(0, 40)
      await tab.waitForFunction(
        'document.querySelector(\'[data-annotation="n1"].border-ink\') === null',
      )
      // The pointer comes to rest low over the column, where the rows scroll under it.
      await tab.mouse.move(x, DESK.height * 0.8)
      /** Scrolls a notch at a time; at each, the row being read is the one inked and lit. */
      const wheel = async (left: number, seen: number): Promise<number> => {
        if (left === 0) return seen
        await tab.mouse.wheel(0, 120)
        await tab.waitForTimeout(80)
        const reading = tab.locator('[data-annotation][data-read]')
        const read =
          (await reading.count()) === 0 ? null : await reading.getAttribute('data-annotation')
        assert.deepEqual(await inked(), read === null ? [] : [read])
        assert.deepEqual(
          await litLines(tab),
          read === null ? [] : read === 'n1' ? ['2', '3'] : ['7', '8'],
        )
        return wheel(left - 1, read === null ? seen : seen + 1)
      }
      assert.ok((await wheel(40, 0)) > 0, 'the wheel scrolled an annotation past the reading line')
    } finally {
      await tab.close()
    }
  })
})
