import assert from 'node:assert/strict'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, describe, it } from 'node:test'
import { isObject } from '@tiniestfox/kit/json'
import { faviconLink } from '@tiniestfox/kit/ui/favicon'
import { listen } from '@tiniestfox/kit/listen'
import { FAVICON } from '../src/page/config.ts'
import type { Progress, Review, Submission } from '../src/record/model.ts'
import { Opening } from '../src/serve/opening.ts'
import { createServer, TOKEN_HEADER } from '../src/serve/server.ts'
import { REVIEW, tmpDir } from './support.ts'

const TOKEN = 'the-token-for-this-run'

interface Answer {
  readonly status: number
  readonly body: string
}

function request(
  port: number,
  o: { method: string; path: string; headers?: Record<string, string>; body?: string },
): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        method: o.method,
        path: o.path,
        headers: { host: `127.0.0.1:${port}`, ...o.headers },
      },
      (res) => {
        const chunks: Buffer[] = []
        res.on('data', (c: Buffer) => chunks.push(c))
        res.on('end', () =>
          resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') }),
        )
      },
    )
    req.on('error', reject)
    req.end(o.body)
  })
}

async function serving(
  review: Review,
): Promise<{ port: number; posted: Submission[]; close: () => void }> {
  const posted: Submission[] = []
  const server = createServer({
    pr: review.pr.number,
    review: Promise.resolve(review),
    progress: () => ({ pr: review.pr.number, steps: [], ready: true, failed: null }),
    pageDir: tmpDir('page'),
    token: TOKEN,
    submit: (s) => {
      posted.push(s)
      return Promise.resolve('https://github.com/o/r/pull/7#pullrequestreview-1')
    },
  })
  await listen(server, 0, 0)
  const address = server.address()
  const port =
    typeof address === 'object' && address !== null ? (address satisfies AddressInfo).port : 0
  return { port, posted, close: () => server.close() }
}

const SUBMIT = JSON.stringify({
  drafts: [{ path: 'src/app.ts', line: 5, side: 'RIGHT', body: 'yes' }],
  summary: '',
  verdict: 'comment',
})

describe('server', async () => {
  const s = await serving(REVIEW)
  after(() => s.close())
  const origin = `http://127.0.0.1:${s.port}`
  const post = (headers: Record<string, string>): Promise<Answer> =>
    request(s.port, {
      method: 'POST',
      path: '/submit',
      headers: { 'content-type': 'application/json', ...headers },
      body: SUBMIT,
    })

  it("embeds this run's token in the page", async () => {
    const page = await request(s.port, { method: 'GET', path: '/' })
    assert.equal(page.status, 200)
    assert.match(page.body, new RegExp(`<meta name="margin-token" content="${TOKEN}">`))
  })

  it('carries margin’s favicon in the page head', async () => {
    const page = await request(s.port, { method: 'GET', path: '/' })
    assert.ok(page.body.includes(faviconLink(FAVICON)))
  })

  it('serves the review the page draws', async () => {
    const got = await request(s.port, { method: 'GET', path: '/review.json' })
    assert.deepEqual(JSON.parse(got.body), REVIEW)
  })

  it('refuses a submit without the token, or with the wrong one', async () => {
    assert.equal((await post({ origin })).status, 403)
    assert.equal((await post({ origin, [TOKEN_HEADER]: 'guessed' })).status, 403)
    assert.equal(s.posted.length, 0)
  })

  it('refuses a submit from another origin, token or not', async () => {
    const got = await post({ origin: 'https://evil.example', [TOKEN_HEADER]: TOKEN })
    assert.equal(got.status, 403)
    assert.equal(s.posted.length, 0)
  })

  it('refuses any request that names another host, so a rebound name reads nothing', async () => {
    const got = await request(s.port, {
      method: 'GET',
      path: '/review.json',
      headers: { host: `evil.example:${s.port}` },
    })
    assert.equal(got.status, 421)
  })

  it("takes a submit from its own page, with this run's token", async () => {
    const got = await post({ origin, [TOKEN_HEADER]: TOKEN })
    assert.equal(got.status, 200)
    assert.deepEqual(JSON.parse(got.body), {
      url: 'https://github.com/o/r/pull/7#pullrequestreview-1',
    })
    assert.equal(s.posted.length, 1)
  })

  it('refuses a submit on a stale record', async () => {
    const stale = await serving({ ...REVIEW, freshness: { fresh: false, reasons: [] } })
    try {
      const got = await request(stale.port, {
        method: 'POST',
        path: '/submit',
        headers: {
          'content-type': 'application/json',
          origin: `http://127.0.0.1:${stale.port}`,
          [TOKEN_HEADER]: TOKEN,
        },
        body: SUBMIT,
      })
      assert.equal(got.status, 409)
      assert.equal(stale.posted.length, 0)
    } finally {
      stale.close()
    }
  })
})

const isProgress = (v: unknown): v is Progress =>
  isObject(v) && Array.isArray(v['steps']) && typeof v['ready'] === 'boolean'

async function progressAt(port: number): Promise<Progress> {
  const got: unknown = JSON.parse(
    (await request(port, { method: 'GET', path: '/progress.json' })).body,
  )
  assert.ok(isProgress(got), 'progress.json sends progress')
  return got
}

describe('server, before the review is built', () => {
  it('serves the page and the steps at once, and the review once it is built', async () => {
    const opening = new Opening(7)
    const building = Promise.withResolvers<Review>()
    const server = createServer({
      pr: 7,
      review: building.promise,
      progress: () => opening.progress(),
      pageDir: tmpDir('page'),
      token: TOKEN,
      submit: () => Promise.reject(new Error('not here')),
    })
    const port = await listen(server, 0, 0)
    try {
      opening.start('read', 'c0ffee1')
      assert.equal((await request(port, { method: 'GET', path: '/' })).status, 200)
      const progress = await progressAt(port)
      assert.deepEqual(
        progress.steps.map((s) => `${s.name} ${s.state}`),
        ['fetch done', 'read now', 'check next', 'draw next'],
      )
      assert.equal(progress.ready, false)
      const review = request(port, { method: 'GET', path: '/review.json' })
      opening.finish()
      building.resolve(REVIEW)
      assert.deepEqual(JSON.parse((await review).body), REVIEW)
    } finally {
      server.close()
    }
  })

  it('names the step that failed, and the review route says why', async () => {
    const opening = new Opening(7)
    const failed = Promise.reject(new Error('no record for #7'))
    // Handled here, as `review` handles it, so it is not an unhandled rejection before a route asks.
    failed.catch(() => undefined)
    const server = createServer({
      pr: 7,
      review: failed,
      progress: () => opening.progress(),
      pageDir: tmpDir('page'),
      token: TOKEN,
      submit: () => Promise.reject(new Error('not here')),
    })
    const port = await listen(server, 0, 0)
    try {
      opening.start('fetch', 'refs/margin/7')
      opening.fail('no record for #7')
      const progress = await progressAt(port)
      assert.equal(progress.failed, 'no record for #7')
      assert.equal(progress.steps[0]?.state, 'failed')
      await opening.failureShown
      const got = await request(port, { method: 'GET', path: '/review.json' })
      assert.equal(got.status, 500)
      assert.match(got.body, /no record for #7/)
    } finally {
      server.close()
    }
  })
})
