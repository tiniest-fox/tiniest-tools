import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { after, before, describe, it } from 'node:test'
import { faviconLink } from '@tiniestfox/kit/ui/favicon'
import { PAGE_DIST } from '../src/lib/paths.ts'
import { FAVICON } from '../src/page/config.ts'
import { createIndexServer, createServer } from '../src/serve/server.ts'
import { EXPERIMENT, GOLD, repoWith, snapshot } from './support.ts'

describe('open', () => {
  const root = repoWith(EXPERIMENT)
  const dir = path.join(root, '.experiments/mite')
  const server = createServer({ dir, name: 'mite', pageDir: PAGE_DIST })
  let base = ''
  before(async () => {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const address: AddressInfo | string | null = server.address()
    base = `http://127.0.0.1:${typeof address === 'object' && address !== null ? address.port : 0}`
  })
  after(() => server.close())

  const json = async (url: string): Promise<unknown> => (await fetch(base + url)).json()

  it('changes nothing: every route only reads, and a write is refused', async () => {
    const was = snapshot(root)
    const routes = [
      '/',
      '/page.js',
      '/page.css',
      '/api/experiment',
      '/api/rows?take=label/take-1&exhibit=stories.csv',
      '/api/rows?take=label/take-1&exhibit=stories.csv&lens=big&offset=1',
      '/api/rows?take=label/take-1&exhibit=../take.yaml',
      '/api/output?take=label/take-1&run=1',
      '/api/output?take=../../x&run=1',
      '/nothing',
    ]
    const statuses = await Promise.all(routes.map(async (r) => (await fetch(base + r)).status))
    assert.deepEqual(statuses, [200, 200, 200, 200, 200, 200, 404, 200, 400, 404])
    const writes = await Promise.all(
      ['POST', 'PUT', 'PATCH', 'DELETE'].map(async (method) => {
        const res = await fetch(`${base}/api/experiment`, { method })
        return res.status
      }),
    )
    assert.deepEqual(writes, [405, 405, 405, 405])
    assert.deepEqual(snapshot(root), was)
  })

  it('sends the experiment as the page draws it', async () => {
    const x = await json('/api/experiment')
    assert.ok(typeof x === 'object' && x !== null && 'title' in x && 'problems' in x)
    assert.equal(x.title, 'Reader interest')
    assert.equal(x.problems, 0)
  })

  it('applies a lens over every row, and says how many match of how many', async () => {
    const all = await json('/api/rows?take=label/take-1&exhibit=stories.csv')
    assert.deepEqual(all, {
      columns: ['story', 'readers', 'note'],
      rows: [
        ['sleep', '5', 'two\nlines'],
        ['food', '1', ''],
        ['play', '3', 'has "quotes"'],
      ],
      lines: [1, 2, 3],
      offset: 0,
      matched: 3,
      total: 3,
      skipped: 0,
      gold: null,
      marks: null,
    })
    const big = await json('/api/rows?take=label/take-1&exhibit=stories.csv&lens=big')
    assert.ok(
      typeof big === 'object' &&
        big !== null &&
        'rows' in big &&
        'matched' in big &&
        'lines' in big,
    )
    assert.equal(big.matched, 2)
    // Each row keeps its place in the file, whichever rows the lens lets through.
    assert.deepEqual(big.lines, [1, 3])
    assert.deepEqual(big.rows, [
      ['sleep', '5', 'two\nlines'],
      ['play', '3', 'has "quotes"'],
    ])
    assert.equal(
      (await fetch(`${base}/api/rows?take=label/take-1&exhibit=stories.csv&lens=nope`)).status,
      404,
    )
  })

  it("serves a run's stdout as text", async () => {
    assert.equal(
      await (await fetch(`${base}/api/output?take=label/take-1&run=1`)).text(),
      'label\n',
    )
  })
})

describe('open, over a gold set and inputs', () => {
  const root = repoWith(GOLD)
  const dir = path.join(root, '.experiments/mite')
  const server = createServer({ dir, name: 'mite', pageDir: PAGE_DIST })
  let base = ''
  before(async () => {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const address: AddressInfo | string | null = server.address()
    base = `http://127.0.0.1:${typeof address === 'object' && address !== null ? address.port : 0}`
  })
  after(() => server.close())

  const rows = async (q: string): Promise<Record<string, unknown>> => {
    const body: unknown = await (await fetch(`${base}/api/rows?take=label/take-1&${q}`)).json()
    assert.ok(typeof body === 'object' && body !== null)
    return Object.fromEntries(Object.entries(body))
  }

  it('changes nothing across every new route', async () => {
    const was = snapshot(root)
    const routes = [
      '/api/rows?take=label/take-1&exhibit=stories.csv&gold=tune',
      '/api/rows?take=label/take-1&exhibit=stories.csv&lens=big&gold=unlabelled',
      '/api/rows?take=label/gold-1&exhibit=gold.csv&gold=holdout',
      '/api/rows?take=label/take-1&exhibit=stories.csv&gold=nope',
      '/api/rows?take=label/take-1&input=labels.csv',
      '/api/rows?take=label/take-1&input=../gold.yaml',
      '/api/input?take=label/take-1&input=prompt.json',
      '/api/input?take=label/take-1&input=../take.yaml',
    ]
    const statuses = await Promise.all(routes.map(async (r) => (await fetch(base + r)).status))
    assert.deepEqual(statuses, [200, 200, 200, 400, 200, 404, 200, 404])
    assert.deepEqual(snapshot(root), was)
  })

  it('counts every gold filter over every row, and marks each row with its label', async () => {
    const all = await rows('exhibit=stories.csv')
    assert.deepEqual(all['gold'], {
      tune: 2,
      holdout: 1,
      disagrees: 1,
      unlabelled: 1,
      compares: true,
      // A label with no answer beside it is in neither column.
      splits: { tune: { agree: 1, disagree: 0 }, holdout: { agree: 0, disagree: 1 } },
    })
    assert.deepEqual(all['marks'], [
      { split: 'tune', label: 'yes', also: [], reason: 'obvious', agrees: true },
      { split: 'holdout', label: 'no', also: [], reason: null, agrees: false },
      null,
      // No answer is not a disagreement.
      { split: 'tune', label: 'no', also: [], reason: 'quiet', agrees: null },
    ])
    const off = await rows('exhibit=stories.csv&gold=disagrees')
    assert.equal(off['matched'], 1)
    assert.deepEqual(off['rows'], [['food', '1', 'yes']])
  })

  it('applies the lens first, then the gold filter, and counts what passes both', async () => {
    const big = await rows('exhibit=stories.csv&lens=big')
    assert.deepEqual(big['gold'], {
      tune: 1,
      holdout: 0,
      disagrees: 0,
      unlabelled: 1,
      compares: true,
      splits: { tune: { agree: 1, disagree: 0 } },
    })
    const both = await rows('exhibit=stories.csv&lens=big&gold=tune')
    assert.equal(both['matched'], 1)
    assert.equal(both['total'], 4)
    assert.deepEqual(both['rows'], [['sleep', '5', 'yes']])
  })

  it("marks the gold take's own exhibit by split, with nothing to compare", async () => {
    const body: unknown = await (
      await fetch(`${base}/api/rows?take=label/gold-1&exhibit=gold.csv`)
    ).json()
    assert.ok(typeof body === 'object' && body !== null && 'gold' in body)
    assert.deepEqual(body.gold, {
      tune: 2,
      holdout: 1,
      disagrees: 0,
      unlabelled: 0,
      compares: false,
      splits: {},
    })
  })

  it('serves an input as a table when it is CSV, and as text otherwise', async () => {
    const table = await rows('input=labels.csv')
    assert.deepEqual(table['rows'], [['sleep', 'asked']])
    assert.equal(table['gold'], null)
    assert.equal(
      await (await fetch(`${base}/api/input?take=label/take-1&input=prompt.json`)).text(),
      '{"template": "{{story}}"}\n',
    )
  })
})

describe('fences', () => {
  const root = repoWith({
    ...EXPERIMENT,
    'mite/aim.md': 'Find the next story.\n\n```ts\nconst a = 1\n```\n',
    'mite/label/take-1/overview.yaml':
      'cards:\n  - kind: text\n    text: "How it works:\\n\\n```pseudo\\neach story in stories\\n  skip\\n```\\n"\n',
    'mite/label/take-1/guide.md': '# Guide\n\n```py\nx = 1\n```\n',
  })
  const dir = path.join(root, '.experiments/mite')
  const server = createServer({ dir, name: 'mite', pageDir: PAGE_DIST })
  let base = ''
  before(async () => {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const address: AddressInfo | string | null = server.address()
    base = `http://127.0.0.1:${typeof address === 'object' && address !== null ? address.port : 0}`
  })
  after(() => server.close())

  const fencesOf = async (url: string): Promise<Record<string, unknown>> => {
    const body: unknown = await (await fetch(base + url)).json()
    assert.ok(typeof body === 'object' && body !== null && 'fences' in body)
    const { fences } = body
    assert.ok(typeof fences === 'object' && fences !== null)
    return { ...fences }
  }

  it("colours the fences in the experiment's prose and its cards' text, keyed as the page looks them up", async () => {
    const fences = await fencesOf('/api/experiment')
    assert.deepEqual(Object.keys(fences).toSorted(), [
      'pseudo\neach story in stories\n  skip',
      'ts\nconst a = 1',
    ])
    // `each` is a keyword: the pseudo is coloured by the kit's tokenizer, not left plain.
    assert.ok(Array.isArray(fences['pseudo\neach story in stories\n  skip']))
    assert.notDeepEqual(fences['pseudo\neach story in stories\n  skip'], [[], []])
  })

  it("colours a markdown file's fences, and no other file's", async () => {
    assert.deepEqual(Object.keys(await fencesOf('/api/file?take=label/take-1&file=guide.md')), [
      'py\nx = 1',
    ])
    assert.deepEqual(await fencesOf('/api/file?take=label/take-1&file=code.py'), {})
  })
})

describe('open with no name', () => {
  const root = repoWith(EXPERIMENT)
  const server = createIndexServer({ dir: path.join(root, '.experiments'), pageDir: PAGE_DIST })
  let base = ''
  before(async () => {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const address: AddressInfo | string | null = server.address()
    base = `http://127.0.0.1:${typeof address === 'object' && address !== null ? address.port : 0}`
  })
  after(() => server.close())

  it('lists every experiment, and serves each under its name as it is served alone', async () => {
    const was = snapshot(root)
    const index = await (await fetch(`${base}/`)).text()
    assert.match(index, /<div id="root" data-view="index">/)
    assert.ok(index.includes(faviconLink(FAVICON)))
    const list: unknown = await (await fetch(`${base}/api/experiments`)).json()
    assert.ok(Array.isArray(list))
    assert.deepEqual(
      list.map((x: unknown) => (typeof x === 'object' && x !== null && 'name' in x ? x.name : x)),
      ['mite'],
    )
    const page = await (await fetch(`${base}/mite/`)).text()
    assert.match(page, /<div id="root" data-indexed="true">/)
    assert.ok(page.includes(faviconLink(FAVICON)))
    const x: unknown = await (await fetch(`${base}/mite/api/experiment`)).json()
    assert.ok(typeof x === 'object' && x !== null && 'title' in x)
    assert.equal(x.title, 'Reader interest')
    assert.equal(
      await (await fetch(`${base}/mite/api/output?take=label/take-1&run=1`)).text(),
      'label\n',
    )
    assert.deepEqual(snapshot(root), was)
  })

  it('sends an experiment without its slash to the address with one', async () => {
    const res = await fetch(`${base}/mite?x=1`, { redirect: 'manual' })
    assert.equal(res.status, 308)
    assert.equal(res.headers.get('location'), '/mite/?x=1')
  })

  it('refuses a name with no experiment, and a write', async () => {
    assert.equal((await fetch(`${base}/nope/`)).status, 404)
    assert.equal((await fetch(`${base}/mite/api/experiment`, { method: 'POST' })).status, 405)
  })
})
