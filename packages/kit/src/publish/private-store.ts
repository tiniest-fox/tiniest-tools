// # A private store
//
// Objects in an R2 bucket that nobody can read without a Cloudflare login. The other half of
// `r2.ts`, which exists to make a page public: this one never turns public reading on, and
// will not write to a bucket where somebody else has.
//
// It speaks to Cloudflare's API rather than through `wrangler`'s commands because wrangler
// has none that lists a bucket's objects. The login is still wrangler's: its token is asked
// for once per store, held in memory and written nowhere.

import { messageOf } from '../errors.ts'
import { isObject } from '../json.ts'
import { gist, NOT_INSTALLED, NOT_LOGGED_IN, wrangler } from './wrangler.ts'

const API = 'https://api.cloudflare.com/client/v4'

/** Long enough for a few megabytes on a slow line. */
const PATIENCE = 120_000

// ## What goes wrong
//
// A caller has to tell these apart, since each asks something different of the person.

/**
 * Why a store cannot be used: log in, get back online, or change something. A wrangler that
 * is missing or too old is something to change, since logging in would not help.
 */
export type StoreFailure = 'logged-out' | 'offline' | 'refused'

/** A store that could not be used, with the reason as something to branch on. */
export class StoreError extends Error {
  override readonly name = 'StoreError'
  readonly reason: StoreFailure

  constructor(reason: StoreFailure, message: string, options?: ErrorOptions) {
    super(message, options)
    this.reason = reason
  }
}

// ## The login

/** Who is asking: the headers that say so, and the account the bucket is in. */
export type Login = { headers: Record<string, string>; account: string }

/** A failure to reach the network, in the words Node and wrangler use for one. */
const UNREACHED = /fetch failed|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNREFUSED|ENETUNREACH/

/**
 * The person's own wrangler login.
 *
 * `account` is the one the caller was told to use. Without it the environment's is taken, as
 * wrangler itself would, and then the login's only account. A login with several is refused
 * with their IDs rather than guessed at, because the wrong guess creates a bucket in it;
 * `setting` is where the caller lets a person name one, for that message to say.
 */
export async function wranglerLogin(account: string | null, setting: string): Promise<Login> {
  const asked = await wrangler(['auth', 'token', '--json'])
  if (asked.missing) throw new StoreError('refused', NOT_INSTALLED)
  const headers = headersFrom(jsonIn(asked.stdout))
  if (headers === null) throw noToken(asked.out)

  const named = account ?? process.env['CLOUDFLARE_ACCOUNT_ID'] ?? ''
  if (named !== '') return { headers, account: named }

  const who = await wrangler(['whoami', '--json'])
  const held = accountsIn(jsonIn(who.stdout))
  const [only] = held
  if (only === undefined) {
    if (UNREACHED.test(who.out)) throw noToken(who.out)
    throw new StoreError('refused', `wrangler named no Cloudflare account — ${gist(who.out)}`)
  }
  if (held.length > 1) {
    const choices = held.map(({ id, name }) => `\n    ${id}  ${name}`).join('')
    throw new StoreError(
      'refused',
      `this login has several Cloudflare accounts — name one by its ID in ${setting}:${choices}`,
    )
  }
  return { headers, account: only.id }
}

/** Why wrangler handed over no token, read off what it said. */
function noToken(out: string): StoreError {
  if (UNREACHED.test(out)) {
    return new StoreError('offline', `could not reach Cloudflare — ${gist(out)}`)
  }
  if (/unknown (argument|command)/i.test(out)) {
    return new StoreError(
      'refused',
      'this wrangler is too old to share its login — `npm i -g wrangler@latest`',
    )
  }
  return new StoreError('logged-out', NOT_LOGGED_IN)
}

/** The JSON in a command's output, past any banner printed before it. */
function jsonIn(out: string): unknown {
  const at = out.indexOf('{')
  if (at < 0) return null
  try {
    return JSON.parse(out.slice(at))
  } catch {
    return null
  }
}

/** The three kinds of login wrangler can hold, as the headers each is sent in. */
function headersFrom(raw: unknown): Record<string, string> | null {
  if (!isObject(raw)) return null
  const { token, key, email } = raw
  if (typeof token === 'string') return { authorization: `Bearer ${token}` }
  if (typeof key === 'string' && typeof email === 'string') {
    return { 'x-auth-key': key, 'x-auth-email': email }
  }
  return null
}

/** The accounts `wrangler whoami` lists. */
function accountsIn(raw: unknown): { id: string; name: string }[] {
  const accounts = isObject(raw) ? raw['accounts'] : null
  if (!Array.isArray(accounts)) return []
  return accounts.flatMap((entry: unknown) =>
    isObject(entry) && typeof entry['id'] === 'string'
      ? [{ id: entry['id'], name: text(entry['name'], 'unnamed') }]
      : [],
  )
}

// ## The store

/** Objects by key. Nothing here knows what they are. */
export type PrivateStore = {
  /**
   * Makes sure the bucket is there and private, creating it when it is missing. `put` waits
   * on the same check, so calling it first only moves a refusal ahead of slow work.
   */
  prepare: () => Promise<void>
  /** Every key under a prefix. A bucket that does not exist yet holds none. */
  list: (prefix: string) => Promise<string[]>
  /** An object's bytes, or `null` when there is none at that key. */
  get: (key: string) => Promise<Buffer | null>
  put: (key: string, body: Buffer, type: string) => Promise<void>
}

/** Cloudflare's codes for the two absences that are answers rather than failures. */
const NO_BUCKET = 10006
const NO_OBJECT = 10007

/** One answer from Cloudflare, with the refusal in it already read. */
type Answer = { ok: boolean; status: number; code: number | null; message: string; body: Buffer }

/** What a request here can carry, narrower than `fetch`'s own so its headers spread. */
type Request = {
  method?: string
  headers?: Record<string, string>
  body?: string | Uint8Array<ArrayBuffer>
}

/** One request to the account's buckets, as a refusal to be read or a store that is offline. */
function asker(
  login: () => Promise<Login>,
  send: typeof fetch,
): (path: string, init?: Request) => Promise<Answer> {
  let known: Promise<Login> | undefined
  return async (path, init = {}) => {
    const { headers, account } = await (known ??= login())
    const url = `${API}/accounts/${encodeURIComponent(account)}/r2/buckets${path}`
    let answer: Response
    let body: Buffer
    try {
      answer = await send(url, {
        ...init,
        headers: { ...headers, ...init.headers },
        signal: AbortSignal.timeout(PATIENCE),
      })
      body = Buffer.from(await answer.arrayBuffer())
    } catch (err) {
      throw new StoreError('offline', `could not reach Cloudflare — ${messageOf(err)}`, {
        cause: err,
      })
    }
    return {
      ok: answer.ok,
      status: answer.status,
      body,
      ...(answer.ok ? FINE : complaint(body)),
    }
  }
}

/**
 * The store in one bucket. Nothing is asked of Cloudflare until it is first used.
 *
 * `login` and `send` are arguments so a test can stand in for Cloudflare.
 */
export function privateStore(
  bucket: string,
  login: () => Promise<Login>,
  send: typeof fetch = fetch,
): PrivateStore {
  let ready: Promise<void> | undefined

  const ask = asker(login, send)
  const at = `/${encodeURIComponent(bucket)}`

  const refuse = ({ status, message }: Answer): StoreError => {
    const said = message === '' ? `it answered ${status}` : message
    return status === 401
      ? new StoreError('logged-out', `Cloudflare did not accept this login — ${said}`)
      : new StoreError('refused', `Cloudflare refused "${bucket}" — ${said}`)
  }

  const settled = async (path: string): Promise<unknown> => {
    const answer = await ask(path)
    if (!answer.ok) throw refuse(answer)
    return parsed(answer.body)['result']
  }

  const check = async (): Promise<void> => {
    const found = await ask(at)
    if (found.code === NO_BUCKET) {
      const made = await ask('', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: bucket }),
      })
      if (!made.ok) throw refuse(made)
    } else if (!found.ok) {
      throw refuse(found)
    }
    // Asked even of a bucket just made, so nothing is ever written on an assumption.
    const [managed, custom] = await Promise.all([
      settled(`${at}/domains/managed`),
      settled(`${at}/domains/custom`),
    ])
    const open = publicAddress(managed, custom)
    if (open !== null) {
      throw new StoreError(
        'refused',
        `"${bucket}" can be read by anyone at ${open}, so nothing private is written to it — name a private bucket, or turn its public access off`,
      )
    }
  }

  const prepare = (): Promise<void> => (ready ??= check())

  return {
    prepare,

    async list(prefix) {
      const keys: string[] = []
      let cursor: string | null = null
      do {
        const query = new URLSearchParams({ prefix, per_page: '1000' })
        if (cursor !== null) query.set('cursor', cursor)
        // Each page is named by the one before it.
        // oxlint-disable-next-line eslint/no-await-in-loop
        const answer: Answer = await ask(`${at}/objects?${query.toString()}`)
        if (answer.code === NO_BUCKET) return []
        if (!answer.ok) throw refuse(answer)
        const page = parsed(answer.body)
        keys.push(...keysIn(page['result']))
        cursor = nextCursor(page['result_info'])
      } while (cursor !== null)
      return keys
    },

    async get(key) {
      const answer = await ask(`${at}/objects/${encoded(key)}`)
      if (answer.code === NO_OBJECT || answer.code === NO_BUCKET) return null
      if (!answer.ok) throw refuse(answer)
      return answer.body
    },

    async put(key, body, type) {
      await prepare()
      const answer = await ask(`${at}/objects/${encoded(key)}`, {
        method: 'PUT',
        headers: { 'content-type': type },
        body: new Uint8Array(body),
      })
      if (!answer.ok) throw refuse(answer)
    },
  }
}

// ## Reading Cloudflare's answers

/** A string Cloudflare sent, or what to say when it is not one. */
const text = (raw: unknown, otherwise: string): string =>
  typeof raw === 'string' ? raw : otherwise

const FINE = { code: null, message: '' }

/** A key as a path: every part escaped, and its slashes kept. */
const encoded = (key: string): string => key.split('/').map(encodeURIComponent).join('/')

/** An answer's JSON, or an empty object when it is something else. */
function parsed(body: Buffer): Record<string, unknown> {
  try {
    const raw: unknown = JSON.parse(body.toString('utf8'))
    return isObject(raw) ? raw : {}
  } catch {
    return {}
  }
}

/** The first error in a refusal, which is the only one R2 sends. */
function complaint(body: Buffer): { code: number | null; message: string } {
  const errors = parsed(body)['errors']
  const first: unknown = Array.isArray(errors) ? errors[0] : null
  if (!isObject(first)) return FINE
  return {
    code: typeof first['code'] === 'number' ? first['code'] : null,
    message: typeof first['message'] === 'string' ? first['message'] : '',
  }
}

/** The keys on one page of a listing. */
function keysIn(result: unknown): string[] {
  if (!Array.isArray(result)) return []
  return result.flatMap((entry: unknown) =>
    isObject(entry) && typeof entry['key'] === 'string' ? [entry['key']] : [],
  )
}

/** Where the next page starts, or `null` on the last. */
function nextCursor(info: unknown): string | null {
  if (!isObject(info) || info['is_truncated'] !== true) return null
  return typeof info['cursor'] === 'string' && info['cursor'] !== '' ? info['cursor'] : null
}

/**
 * Where a bucket can be read without a login, or `null` when it cannot: R2's own
 * `r2.dev` address, or a domain somebody attached.
 *
 * An answer in a shape this does not know counts as public. The check exists to keep things
 * private, so not knowing has to read as no.
 */
function publicAddress(managed: unknown, custom: unknown): string | null {
  if (!isObject(managed) || typeof managed['enabled'] !== 'boolean') return 'an unknown address'
  if (managed['enabled']) return text(managed['domain'], 'its r2.dev address')

  const domains = isObject(custom) ? custom['domains'] : null
  if (!Array.isArray(domains)) return 'an unknown address'
  const open: unknown = domains.find(
    (entry: unknown) => !isObject(entry) || entry['enabled'] !== false,
  )
  if (open === undefined) return null
  return isObject(open) ? text(open['domain'], 'a custom domain') : 'an unknown address'
}
