import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { after, before, describe, it } from 'node:test'
import { PAGE_DIST } from '../src/lib/paths.ts'
import { createServer } from '../src/serve/server.ts'
import { EXPERIMENT, repoWith, snapshot } from './support.ts'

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
      offset: 0,
      matched: 3,
      total: 3,
      skipped: 0,
    })
    const big = await json('/api/rows?take=label/take-1&exhibit=stories.csv&lens=big')
    assert.ok(typeof big === 'object' && big !== null && 'rows' in big && 'matched' in big)
    assert.equal(big.matched, 2)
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
