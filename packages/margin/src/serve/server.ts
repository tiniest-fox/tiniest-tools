import { randomBytes, timingSafeEqual } from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { messageOf } from '@tiniestfox/kit/errors'
import { faviconLink } from '@tiniestfox/kit/ui/favicon'
import { FAVICON } from '../page/config.ts'
import type { Progress, Review, Submission } from '../record/model.ts'
import { SubmissionSchema } from './submit.ts'

/*
 * What `review` serves, on loopback only: the page, the review it draws, and one write —
 * `POST /submit`, which posts a GitHub review as the person. Any website the person visits
 * can send a request to localhost, so the write is guarded three ways. The request must
 * carry the token minted for this run, which only the served page holds; a page on another
 * origin cannot read it, and the custom header it travels in forces a preflight this server
 * never answers. A request naming another origin is refused. And every request must name
 * this server by its loopback address, so a hostile name rebound to 127.0.0.1 reads nothing.
 *
 * The server starts before the review is built, so the browser can open at once: the page
 * polls `/progress.json` for the steps, and `/review.json` waits for the review.
 */

export interface ServeOptions {
  /** The pull request's number, which the page's title carries before the review is built. */
  readonly pr: number
  /** The review once built; a rejection is the reason it could not be. */
  readonly review: Promise<Review>
  /** How far the build has got. */
  readonly progress: () => Progress
  /** Where the bundled `page.js` and `page.css` are, once the page is built. */
  readonly pageDir: string
  /** The token the page must send with a submit; minted per run by `mintToken`. */
  readonly token: string
  /** Posts the review; resolves to its address on GitHub, or throws with gh's complaint. */
  readonly submit: (s: Submission) => Promise<string>
}

/** The header a submit carries its token in. */
export const TOKEN_HEADER = 'x-margin-token'

/** The largest submit body taken: drafts are text, and a megabyte of them is no review. */
const MAX_BODY = 1 << 20

export const mintToken = (): string => randomBytes(32).toString('base64url')

class Refused extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

function shell(o: ServeOptions): string {
  const title = `#${o.pr}`
  const built = fs.existsSync(path.join(o.pageDir, 'page.js'))
  const body = built
    ? '<div id="root"></div>\n<script src="/page.js"></script>'
    : '<p>margin’s page is not built yet. <code>margin review --json</code> prints the review it would draw.</p>'
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="margin-token" content="${o.token}">
<title>${title} · margin</title>
${faviconLink(FAVICON)}
${built ? '<link rel="stylesheet" href="/page.css">' : ''}
</head>
<body class="tf-root">
${body}
</body>
</html>
`
}

/** The addresses this server answers to, once it is listening. */
function selfOf(server: http.Server): { hosts: string[]; origins: string[] } {
  const address = server.address()
  const port = typeof address === 'object' && address !== null ? address.port : 0
  const hosts = [`127.0.0.1:${port}`, `localhost:${port}`]
  return { hosts, origins: hosts.map((h) => `http://${h}`) }
}

function same(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (c: Buffer) => {
      size += c.length
      if (size > MAX_BODY) reject(new Refused(413, 'the submit is too large'))
      else chunks.push(c)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

/** The checks a submit passes before anything is posted. */
async function guard(
  req: http.IncomingMessage,
  o: ServeOptions,
  self: { origins: string[] },
): Promise<void> {
  const origin = req.headers.origin
  if (origin !== undefined && !self.origins.includes(origin))
    throw new Refused(
      403,
      `a submit from ${origin} is refused: only margin's own page posts a review`,
    )
  const token = req.headers[TOKEN_HEADER]
  if (typeof token !== 'string' || !same(token, o.token))
    throw new Refused(403, "a submit without this run's token is refused")
  if (!(req.headers['content-type'] ?? '').startsWith('application/json'))
    throw new Refused(415, 'a submit is JSON')
  if (!(await o.review).freshness.fresh)
    throw new Refused(409, 'the record is stale: ask the author to regenerate it before reviewing')
}

async function submitted(
  req: http.IncomingMessage,
  o: ServeOptions,
  self: { origins: string[] },
): Promise<unknown> {
  await guard(req, o, self)
  let raw: unknown
  try {
    raw = JSON.parse(await readBody(req))
  } catch (err) {
    if (err instanceof Refused) throw err
    throw new Refused(400, 'a submit is JSON')
  }
  const parsed = SubmissionSchema.safeParse(raw)
  if (!parsed.success) throw new Refused(400, parsed.error.issues[0]?.message ?? 'not a submit')
  try {
    return { url: await o.submit(parsed.data) }
  } catch (err) {
    throw new Refused(502, messageOf(err))
  }
}

function send(res: http.ServerResponse, status: number, type: string, body: string | Buffer): void {
  res.writeHead(status, {
    'content-type': type,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  })
  res.end(body)
}

const json = (res: http.ServerResponse, status: number, value: unknown): void =>
  send(res, status, 'application/json; charset=utf-8', JSON.stringify(value))

function asset(o: ServeOptions, name: 'page.js' | 'page.css'): Buffer {
  const file = path.join(o.pageDir, name)
  if (!fs.existsSync(file)) throw new Refused(404, `${name} is not built`)
  return fs.readFileSync(file)
}

async function answer(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  o: ServeOptions,
  server: http.Server,
): Promise<void> {
  const self = selfOf(server)
  if (!self.hosts.includes(req.headers.host ?? ''))
    throw new Refused(421, 'margin answers only at its loopback address')
  const route = new URL(req.url ?? '/', 'http://localhost').pathname
  if (route === '/submit') {
    if (req.method !== 'POST') throw new Refused(405, 'submit takes a POST')
    json(res, 200, await submitted(req, o, self))
    return
  }
  if (req.method !== 'GET' && req.method !== 'HEAD')
    throw new Refused(405, 'only GET, and POST /submit')
  if (route === '/') send(res, 200, 'text/html; charset=utf-8', shell(o))
  else if (route === '/progress.json') json(res, 200, o.progress())
  else if (route === '/review.json') json(res, 200, await o.review)
  else if (route === '/page.js')
    send(res, 200, 'text/javascript; charset=utf-8', asset(o, 'page.js'))
  else if (route === '/page.css') send(res, 200, 'text/css; charset=utf-8', asset(o, 'page.css'))
  else throw new Refused(404, `no ${route}`)
}

export function createServer(o: ServeOptions): http.Server {
  const server = http.createServer((req, res) => {
    answer(req, res, o, server).catch((err: unknown) => {
      const status = err instanceof Refused ? err.status : 500
      if (!res.headersSent) json(res, status, { error: messageOf(err) })
      else res.end()
    })
  })
  return server
}
