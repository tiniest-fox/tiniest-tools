import assert from 'node:assert/strict'
import path from 'node:path'
import { after, describe, it, mock } from 'node:test'
import { pathToFileURL } from 'node:url'
import type { Page as Tab } from 'playwright'
import { launch } from '../src/audit/launch.ts'
import { buildPage } from '../src/cli/build.ts'
import { fixtureRepo, minimalRecord, tmpDir, writeRecord } from './support.ts'

/*
 * A flow's spans on a built page: boxes round the steps they hold on Rail, in Split's
 * column, on the map and round the stop bar's squares, with every step on one left edge
 * however many boxes hold it. Each test builds a real page with the flow on its top page.
 * They need a browser, and skip without one.
 */

const browser = await launch().catch(() => null)
const skip = browser === null ? 'no browser launches: npx playwright install chromium' : false
after(async () => {
  await browser?.close()
})

const SPANS = [
  {
    name: 'transaction',
    line: 'logidze.meta set',
    steps: ['open', 'check', 'flag', 'skip', 'save'],
  },
  { name: 'Document#save', steps: ['check', 'flag', 'skip', 'save'] },
]

const IDS = ['open', 'check', 'flag', 'skip', 'save', 'commit']

/**
 * A page whose top claim's body is the flow, forked at `check` unless `rail`, with a lens
 * for each way out of the fork: the `changed` one is picked on open.
 */
function spanPage(rail: boolean): string {
  const steps = rail ? ['open', 'check', 'save', 'commit'] : IDS
  const hops = rail
    ? undefined
    : [
        { from: 'open', to: 'check' },
        { from: 'check', to: 'flag', label: 'changed' },
        { from: 'check', to: 'skip', label: 'same' },
        { from: 'flag', to: 'save' },
        { from: 'skip', to: 'save' },
        { from: 'save', to: 'commit' },
      ]
  const spans = SPANS.map((sp) => {
    const kept = structuredClone(sp)
    kept.steps = sp.steps.filter((id) => steps.includes(id))
    return kept
  })
  const { repo, commit } = fixtureRepo()
  const record = {
    ...minimalRecord(commit),
    body: [
      {
        type: 'flow',
        steps,
        ...(hops === undefined
          ? {}
          : {
              hops,
              lenses: [
                { name: 'changed', steps: ['open', 'check', 'flag', 'save', 'commit'] },
                { name: 'same', steps: ['open', 'check', 'skip', 'save', 'commit'] },
              ],
            }),
        spans,
      },
    ],
    claims: steps.map((id) => ({ id, title: `Step ${id}`, line: 'Does its part.' })),
  }
  const dir = tmpDir('span')
  const file = writeRecord(dir, record)
  const out = path.join(dir, 'page.html')
  // `build` prints what `check` prints: the hunks nothing names.
  const log = mock.method(console, 'log', () => undefined)
  try {
    buildPage({ record: file, repo, out })
  } finally {
    log.mock.restore()
  }
  return out
}

async function open(html: string, width: number, f: (tab: Tab) => Promise<void>) {
  if (browser === null) throw new Error('unreachable: the test is skipped')
  const tab = await browser.newPage({ viewport: { width, height: 900 } })
  try {
    await tab.goto(pathToFileURL(html).href)
    await tab.locator('[data-span]').first().waitFor()
    await f(tab)
  } finally {
    await tab.close()
  }
}

/** Asked as a string expression: the tests are typed without the DOM's globals. */
const run = async (tab: Tab, expr: string): Promise<unknown> => tab.evaluate(expr)

/** How many different left edges the `[data-step]`s inside `scope` have, to the pixel. */
const edges = async (tab: Tab, scope: string): Promise<number> =>
  Number(
    await run(
      tab,
      `new Set([...document.querySelectorAll(${JSON.stringify(`${scope} [data-step]`)})].map((e) => Math.round(e.getBoundingClientRect().left))).size`,
    ),
  )

/** The steps each box holds, by box name. */
const held = async (tab: Tab, scope: string): Promise<unknown> =>
  run(
    tab,
    `Object.fromEntries([...document.querySelectorAll(${JSON.stringify(`${scope} [data-span]`)})].map((b) => [b.dataset.span, [...b.querySelectorAll('[data-step]')].map((s) => s.dataset.step)]))`,
  )

describe('spans on the page', () => {
  it(
    'boxes Rail’s rows, the inner box inside the outer, every row on one edge',
    { skip },
    async () => {
      await open(spanPage(true), 1280, async (tab) => {
        assert.deepEqual(await held(tab, '[data-flow="rail"]'), {
          transaction: ['open', 'check', 'save'],
          'Document#save': ['check', 'save'],
        })
        assert.equal(await edges(tab, '[data-flow="rail"]'), 1)
        // The tab is the box's first child: its name, then its line.
        const name = await run(
          tab,
          `document.querySelector('[data-span="transaction"] > div').textContent`,
        )
        assert.equal(name, 'transaction· logidze.meta set')
      })
    },
  )

  it(
    'boxes Split’s column and frames the map, with the name only on the map’s tab',
    { skip },
    async () => {
      await open(spanPage(false), 1280, async (tab) => {
        // The column reads the picked lens's way only: `skip` is the other lens's.
        assert.deepEqual(await held(tab, '[data-flow="split"] .max-w-measure'), {
          transaction: ['open', 'check', 'flag', 'save'],
          'Document#save': ['check', 'flag', 'save'],
        })
        assert.equal(await edges(tab, '[data-flow="split"] .max-w-measure'), 1)
        const frames = await run(
          tab,
          `[...document.querySelectorAll('[data-map] [data-span]')].map((f) => f.textContent)`,
        )
        assert.deepEqual(frames, ['transaction', 'Document#save'])
        // `commit` sits below both frames, outside them.
        const below = await run(
          tab,
          `document.querySelector('[data-map] [data-station="commit"]').getBoundingClientRect().top > document.querySelector('[data-map] [data-span="transaction"]').getBoundingClientRect().bottom`,
        )
        assert.equal(below, true)
      })
    },
  )

  it(
    'boxes the stop bar’s squares on a phone, and names the spans the step being read is in',
    { skip },
    async () => {
      await open(spanPage(false), 390, async (tab) => {
        const squares = await run(
          tab,
          `Object.fromEntries([...document.querySelectorAll('[data-stop-bar] [data-span]')].map((b) => [b.dataset.span, b.querySelectorAll('button').length]))`,
        )
        assert.deepEqual(squares, { transaction: 5, 'Document#save': 4 })
        await tab.locator('[data-stop-bar] button[aria-label^="Step 2,"]').click()
        await tab.waitForFunction(
          `document.querySelector('[data-stop-bar]').textContent.includes('in transaction › Document#save')`,
        )
      })
    },
  )
})
