import assert from 'node:assert/strict'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, describe, it } from 'node:test'
import { listen } from '@tiniestfox/kit/listen'
import type { Review, Submission } from '../src/record/model.ts'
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
    review,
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
