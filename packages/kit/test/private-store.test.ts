// # The private store, against a stand-in for Cloudflare
//
// What it holds to: public reading is never turned on, a bucket that has it is never written
// to, and a failure says which kind it is.

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, it } from 'node:test'
import {
  privateStore,
  StoreError,
  wranglerLogin,
  type PrivateStore,
} from '../src/publish/private-store.ts'
import { r2 } from '../src/publish/r2.ts'
import { scratchDir } from '../src/scratch.ts'

/** What a test sets up in the stand-in, and what was asked of it. */
type Cloud = {
  exists: boolean
  managed: unknown
  custom: unknown
  objects: Map<string, Buffer>
  asked: string[]
}

/** An empty private bucket, but for what a test changes. */
const cloud = (over: Partial<Cloud> = {}): Cloud => ({
  exists: true,
  managed: { enabled: false, domain: 'pub-x.r2.dev' },
  custom: { domains: [] },
  objects: new Map(),
  asked: [],
  ...over,
})

/** Cloudflare's answer to something it did. */
const ok = (result: unknown, info: unknown = {}): Response =>
  Response.json({ success: true, errors: [], result, result_info: info })
/** Cloudflare's answer to something it would not do. */
const no = (status: number, code: number, message: string): Response =>
  Response.json({ success: false, errors: [{ code, message }], result: null }, { status })

/** Two keys to a page, so a listing always has to follow its cursor. */
const PAGE = 2

/** One page of the keys under a prefix. */
function listing(held: Cloud, url: URL): Response {
  const prefix = url.searchParams.get('prefix') ?? ''
  const from = Number(url.searchParams.get('cursor') ?? '0')
  const keys = [...held.objects.keys()].filter((key) => key.startsWith(prefix)).toSorted()
  const next = from + PAGE
  return ok(
    keys.slice(from, next).map((key) => ({ key })),
    { is_truncated: next < keys.length, cursor: String(next) },
  )
}

/** A store whose Cloudflare is `held`. */
function storeOver(held: Cloud, bucket = 'archive'): PrivateStore {
  const send: typeof fetch = async (input, init) => {
    const request = new Request(input, init)
    const url = new URL(request.url)
    const at = url.pathname.replace('/client/v4/accounts/acct/r2/buckets', '')
    held.asked.push(`${request.method} ${at}`)
    if (request.method === 'POST' && at === '') {
      held.exists = true
      return ok({})
    }
    if (!held.exists) return no(404, 10006, 'The specified bucket does not exist.')
    if (at === `/${bucket}`) return ok({ name: bucket })
    if (at.endsWith('/domains/managed')) return ok(held.managed)
    if (at.endsWith('/domains/custom')) return ok(held.custom)
    if (at === `/${bucket}/objects`) return listing(held, url)
    const key = decodeURIComponent(at.slice(`/${bucket}/objects/`.length))
    if (request.method === 'PUT') {
      held.objects.set(key, Buffer.from(await request.arrayBuffer()))
      return ok({})
    }
    const found = held.objects.get(key)
    return found === undefined
      ? no(404, 10007, 'The specified key does not exist.')
      : new Response(new Uint8Array(found))
  }
  return privateStore(bucket, () => Promise.resolve({ headers: {}, account: 'acct' }), send)
}

/** A store whose every request is answered by `send`. */
const answering = (send: typeof fetch): PrivateStore =>
  privateStore('archive', () => Promise.resolve({ headers: {}, account: 'acct' }), send)

/** Matches a `StoreError` with this reason, saying this. */
const refusedAs = (reason: string, says: RegExp) => (err: unknown) =>
  err instanceof StoreError && err.reason === reason && says.test(err.message)

describe('a private store', () => {
  it('keeps bytes under a key, and lists every page of a prefix', async () => {
    const store = storeOver(cloud())
    for (const key of ['a/1', 'a/2', 'a/3 x', 'a/4', 'a/5', 'b/1']) {
      // oxlint-disable-next-line eslint/no-await-in-loop -- order does not matter; one is enough
      await store.put(key, Buffer.from(key), 'text/plain')
    }
    assert.deepEqual(await store.list('a/'), ['a/1', 'a/2', 'a/3 x', 'a/4', 'a/5'])
    assert.equal((await store.get('a/3 x'))?.toString(), 'a/3 x')
    assert.equal(await store.get('a/9'), null)
  })

  it('creates a missing bucket on the first write, and never touches its public access', async () => {
    const held = cloud({ exists: false })
    const store = storeOver(held)
    assert.deepEqual(await store.list(''), [])
    assert.equal(await store.get('a'), null)
    assert.ok(!held.asked.some((line) => line.startsWith('POST')), 'reading creates nothing')

    await store.put('a', Buffer.from('a'), 'text/plain')
    const writes = held.asked.filter((line) => !line.startsWith('GET'))
    assert.deepEqual(writes, ['POST ', 'PUT /archive/objects/a'])
  })

  it('will not write to a bucket anyone can read, however it is public', async () => {
    const open = [
      cloud({ managed: { enabled: true, domain: 'pub-x.r2.dev' } }),
      cloud({ custom: { domains: [{ domain: 'files.acme.com', enabled: true }] } }),
      // Not an answer this knows, which must not read as private.
      cloud({ managed: {} }),
      cloud({ custom: null }),
    ]
    for (const held of open) {
      const store = storeOver(held)
      // oxlint-disable-next-line eslint/no-await-in-loop -- each is its own case
      await assert.rejects(
        store.put('a', Buffer.from('a'), 'text/plain'),
        refusedAs('refused', /can be read by anyone at/),
      )
      assert.equal(held.objects.size, 0)
    }
  })

  it('tells being offline, logged out and refused apart', async () => {
    await assert.rejects(
      answering(() => Promise.reject(new TypeError('fetch failed'))).list(''),
      refusedAs('offline', /could not reach Cloudflare/),
    )
    await assert.rejects(
      answering(() => Promise.resolve(no(401, 10000, 'Authentication error'))).list(''),
      refusedAs('logged-out', /did not accept this login/),
    )
    await assert.rejects(
      answering(() => Promise.resolve(no(403, 10042, 'Please enable R2'))).list(''),
      refusedAs('refused', /Please enable R2/),
    )
  })
})

// ## Over a stand-in `wrangler`
//
// A script put first on PATH, answering each command from a table.

const PATH = process.env['PATH']
const ACCOUNT = process.env['CLOUDFLARE_ACCOUNT_ID']

/** Puts a `wrangler` on PATH that answers by its arguments' first match, and logs each call. */
function fakeWrangler(answers: [match: string, exit: number, says: string][]): () => string[] {
  const dir = scratchDir('kit-wrangler')
  const log = path.join(dir, 'log')
  const cases = answers
    .map(([match, exit, says]) => `*"${match}"*) printf '%s' '${says}'; exit ${exit};;`)
    .join('\n')
  const script = `#!/bin/sh\necho "$*" >> '${log}'\ncase "$*" in\n${cases}\nesac\nexit 1\n`
  fs.writeFileSync(path.join(dir, 'wrangler'), script, { mode: 0o755 })
  process.env['PATH'] = `${dir}${path.delimiter}${PATH ?? ''}`
  delete process.env['CLOUDFLARE_ACCOUNT_ID']
  return () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n') : [])
}

const TOKEN: [string, number, string] = ['auth token', 0, '{"type":"oauth","token":"t0k"}']

describe('over wrangler', () => {
  afterEach(() => {
    process.env['PATH'] = PATH
    if (ACCOUNT !== undefined) process.env['CLOUDFLARE_ACCOUNT_ID'] = ACCOUNT
  })

  it('takes the login and its only account, or the one it was told', async () => {
    fakeWrangler([TOKEN, ['whoami', 0, 'banner\n{"accounts":[{"id":"one","name":"Acme"}]}']])
    const headers = { authorization: 'Bearer t0k' }
    assert.deepEqual(await wranglerLogin(null, 'config'), { headers, account: 'one' })
    assert.deepEqual(await wranglerLogin('two', 'config'), { headers, account: 'two' })
  })

  it('names the accounts of a login with several, and says when there is no login', async () => {
    const two = '{"accounts":[{"id":"one","name":"Acme"},{"id":"two","name":"Other"}]}'
    fakeWrangler([TOKEN, ['whoami', 0, two]])
    await assert.rejects(
      wranglerLogin(null, 'archive.account'),
      refusedAs('refused', /archive\.account[\s\S]*one {2}Acme[\s\S]*two {2}Other/),
    )
    fakeWrangler([['auth token', 1, 'Not logged in.']])
    await assert.rejects(wranglerLogin(null, 'config'), refusedAs('logged-out', /wrangler login/))
  })

  it('publishing never opens a bucket that already exists and is private', async () => {
    const calls = fakeWrangler([
      ['bucket create', 1, 'already exists'],
      ['dev-url get', 0, 'Public access via the r2.dev URL is disabled.'],
    ])
    const page = { file: 'x', key: 'k', bucket: 'archive', type: 'text/html', note: () => {} }
    await assert.rejects(r2.send(page), /already exists and is private/)
    assert.ok(!calls().some((line) => /enable|object put/.test(line)), calls().join('\n'))
  })
})
