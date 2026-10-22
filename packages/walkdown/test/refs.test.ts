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

  it('opens #91’s gate on the lens that draws gate.back, and lights it', async () => {
    await at({ record: FIXTURE_INVENTED, repo: PKG_ROOT }, 'gate.back', async (tab) => {
      await tab.locator('[data-page="route.gate"]').waitFor()
      await lit(tab, 'gate.back')
      const picked = tab.locator('[data-lenses] > button[aria-pressed="true"]')
      assert.match(await picked.innerText(), /sent back/)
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
    await at({ record: FIXTURE_INVENTED, repo: PKG_ROOT }, 'route.gate', async (tab) => {
      await tab.locator('[data-page="route.gate"]').waitFor()
      const lenses = tab.locator('[data-lenses] > button')
      const pressed = tab.locator('[data-lenses] > button[aria-pressed="true"]')
      const back = tab.locator('[data-row="gate.back"]')
      assert.match(await pressed.innerText(), /approved/)
      assert.equal(await back.count(), 0)
      // A link on the same page: the page stays mounted, and the flow re-picks its lens.
      await tab.evaluate('location.hash = "gate.back"')
      await lit(tab, 'gate.back')
      assert.match(await pressed.innerText(), /sent back/)
      // The reader picks the lens that hides it; the address does not move, so it stays hidden.
      await lenses.nth(0).dispatchEvent('click')
      await back.waitFor({ state: 'detached' })
      // Back to `#route.gate` keeps the reader's pick; forward to the leaf again re-picks.
      await tab.goBack()
      await tab.waitForFunction('location.hash === "#route.gate"')
      assert.match(await pressed.innerText(), /approved/)
      await tab.goForward()
      await lit(tab, 'gate.back')
      assert.match(await pressed.innerText(), /sent back/)
    })
  })
})

/**
 * A page whose top page opens on a snippet with two long annotations, a range of two lines
 * and a range of one, and prose after it. The first row runs far past line 7, so the code
 * has to open a gap before it for the second row to sit level.
 */
function annotatedPage(
  annotations: readonly { lines: string | number; claim: string }[] = [
    { lines: '2-3', claim: 'n1' },
    { lines: 7, claim: 'n2' },
  ],
): string {
  const { repo, commit } = fixtureRepo()
  const long = (id: string) => ({ ...leaf(id), line: `Why ${id}. ${'And more. '.repeat(90)}` })
  const folder = writeRecord(tmpDir('annotated-record'), {
    ...minimalRecord(commit),
    body: [
      {
        type: 'snippet',
        code: ['a.txt#1'],
        annotations,
      },
      'After the snippet.\n\n'.repeat(60),
    ],
    claims: [...annotations.map((a) => long(a.claim)), ...minimalRecord(commit).claims],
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

/** The lines the code has lit, by their place in the hunk. */
async function litLines(tab: Tab): Promise<(string | null)[]> {
  const lines = tab.locator('[data-annotated] [data-line][data-lit]')
  return Promise.all(
    Array.from({ length: await lines.count() }, (_, i) => lines.nth(i).getAttribute('data-line')),
  )
}

/** The vertical centre of what `where` finds, in the window. */
async function middleOf(tab: Tab, where: string): Promise<number> {
  const box = await tab.locator(where).first().boundingBox()
  if (box === null) throw new Error(`${where} is drawn`)
  return box.y + box.height / 2
}

describe('an annotated snippet, on the built page', { skip }, () => {
  it('opens gaps in its code so each row’s title is level with its range’s first line', async () => {
    if (browser === null) throw new Error('unreachable: the test is skipped')
    const tab = await browser.newPage({ viewport: DESK })
    try {
      await tab.goto(pathToFileURL(annotatedPage()).href)
      await tab.locator('[data-annotated]').waitFor()
      const level = await Promise.all(
        (
          [
            ['n1', 2],
            ['n2', 7],
          ] as const
        ).map(async ([id, first]) => [
          id,
          Math.round(
            (await middleOf(tab, `[data-annotation="${id}"] [data-title]`)) -
              (await middleOf(tab, `[data-annotated] [data-line="${first}"]`)),
          ),
        ]),
      )
      // Within a pixel: a line and a title centre on half pixels as often as not.
      assert.ok(
        level.every(([, off]) => Math.abs(Number(off)) <= 1),
        JSON.stringify(level),
      )
      // The first row runs past line 7, so a gap opens before it and nowhere else.
      assert.equal(await tab.locator('[data-annotated] [data-gap]').count(), 1)
      // Two lines are bracketed and joined by a level line; one line gets the line alone.
      const d = async (id: string) =>
        (await tab.locator(`[data-connector="${id}"]`).getAttribute('d')) ?? ''
      assert.match(await d('n1'), /^M1,[\d.]+ H12 V[\d.]+ H1 M12,[\d.]+ H24$/)
      assert.match(await d('n2'), /^M1,[\d.]+ H24$/)
      // The code scrolls with the page rather than pinning.
      const before = await middleOf(tab, '[data-annotated] [data-line="2"]')
      await tab.evaluate('window.scrollBy(0, 300)')
      await tab.waitForFunction('window.scrollY >= 300')
      assert.equal(
        Math.round(before - (await middleOf(tab, '[data-annotated] [data-line="2"]'))),
        300,
      )
    } finally {
      await tab.close()
    }
  })

  it('draws rows written out of line order in line order, and lets one starting on a placed range’s line drift', async () => {
    if (browser === null) throw new Error('unreachable: the test is skipped')
    const tab = await browser.newPage({ viewport: DESK })
    try {
      // n2 is written after n1 but starts above it, so it is drawn first. n3 starts on n1's line,
      // so it drifts under n1, opening no gap. n4 starts below every range placed.
      await tab.goto(
        pathToFileURL(
          annotatedPage([
            { lines: 3, claim: 'n1' },
            { lines: 2, claim: 'n2' },
            { lines: '3-8', claim: 'n3' },
            { lines: 7, claim: 'n4' },
          ]),
        ).href,
      )
      await tab.locator('[data-annotated]').waitFor()
      const off = async (id: string, first: number) =>
        Math.round(
          (await middleOf(tab, `[data-annotation="${id}"] [data-title]`)) -
            (await middleOf(tab, `[data-annotated] [data-line="${first}"]`)),
        )
      const level = await Promise.all([off('n2', 2), off('n1', 3), off('n4', 7)])
      assert.ok(
        level.every((o) => Math.abs(o) <= 1),
        `n2, n1 and n4 are off their lines by ${level.join(', ')}`,
      )
      // n1 is pushed below n2 by a gap before its line, and n4 below the drifting n3 by one
      // before its own. None opens for n3.
      const gaps = await tab.evaluate(
        '[...document.querySelectorAll("[data-annotated] [data-gap]")].map((g) => g.nextElementSibling?.getAttribute("data-line"))',
      )
      assert.deepEqual(gaps, ['3', '7'])
      // The rows sit in line order, each under the one before, none over another.
      const boxes = await Promise.all(
        ['n2', 'n1', 'n3', 'n4'].map((id) =>
          tab.locator(`[data-annotation="${id}"]`).boundingBox(),
        ),
      )
      boxes.slice(1).forEach((b, i) => {
        const above = boxes[i]
        if (b === null || above === undefined || above === null)
          throw new Error('every row is drawn')
        assert.ok(b.y >= above.y + above.height, `row ${i + 2} overlaps row ${i + 1}`)
      })
    } finally {
      await tab.close()
    }
  })

  it('lights a row’s lines only while it is pointed at, not as rows scroll under a resting pointer', async () => {
    if (browser === null) throw new Error('unreachable: the test is skipped')
    const tab = await browser.newPage({ viewport: DESK })
    const inked = async (): Promise<(string | null)[]> => {
      const rows = tab.locator('[data-annotation][data-lit]')
      return Promise.all(
        Array.from({ length: await rows.count() }, (_, i) =>
          rows.nth(i).getAttribute('data-annotation'),
        ),
      )
    }
    try {
      await tab.goto(pathToFileURL(annotatedPage()).href)
      await tab.locator('[data-annotated]').waitFor()
      // Nothing is lit or dimmed until a row is pointed at.
      assert.deepEqual(await litLines(tab), [])
      const column = await tab.locator('[data-annotation="n1"]').boundingBox()
      if (column === null) throw new Error('n1 is drawn')
      const x = column.x + column.width / 2
      await tab.mouse.move(x, column.y + 30)
      await tab.mouse.move(x, column.y + 34)
      assert.deepEqual(await inked(), ['n1'])
      assert.deepEqual(await litLines(tab), ['2', '3'])
      assert.equal(
        await tab.evaluate(
          'getComputedStyle(document.querySelector(\'[data-connector="n1"]\')).strokeWidth',
        ),
        '1.5px',
      )
      const dimmed = await tab.evaluate(
        'getComputedStyle(document.querySelector(\'[data-annotated] [data-line="5"]\')).opacity',
      )
      assert.equal(dimmed, '0.6')
      // A scroll of the page puts the lines out again.
      await tab.mouse.wheel(0, 40)
      await tab.waitForFunction('document.querySelector("[data-annotation][data-lit]") === null')
      assert.deepEqual(await litLines(tab), [])
      // The pointer at rest while the wheel carries rows under it lights nothing.
      await tab.mouse.move(x, DESK.height * 0.8)
      await tab.mouse.wheel(0, 40)
      await tab.waitForFunction('document.querySelector("[data-annotation][data-lit]") === null')
      const wheel = async (left: number): Promise<void> => {
        if (left === 0) return
        await tab.mouse.wheel(0, 120)
        await tab.waitForTimeout(60)
        assert.deepEqual(await inked(), [])
        assert.deepEqual(await litLines(tab), [])
        await wheel(left - 1)
      }
      await wheel(20)
    } finally {
      await tab.close()
    }
  })
})
