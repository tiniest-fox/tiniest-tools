import type { IncomingMessage, ServerResponse } from 'node:http'
import { isRecord } from '../lib/json.ts'

/** The whole request body as a JSON object. An empty body is an empty object. */
export async function readBody(
  req: IncomingMessage,
  what: string,
): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    if (typeof chunk === 'string') chunks.push(Buffer.from(chunk, 'utf8'))
    else if (Buffer.isBuffer(chunk)) chunks.push(chunk)
  }

  const text = Buffer.concat(chunks).toString('utf8')
  const body: unknown = JSON.parse(text === '' ? '{}' : text)
  if (!isRecord(body)) throw new Error(`${what} body must be an object`)
  return body
}

export function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status
  res.setHeader('content-type', 'application/json')
  res.end(JSON.stringify(body))
}

/**
 * Why this request is not the gallery's own, or null when it is.
 *
 * Any page open in the browser can POST to a dev server on localhost, and a
 * `text/plain` body is a simple request the browser sends with no preflight —
 * so a route that starts a build, or publishes a round, cannot take the body on
 * trust. The browser says where a request came from in two headers it will not
 * let a page forge: `Origin` on every cross-origin POST, and `Sec-Fetch-Site` on
 * everything. Either one naming somewhere other than this server is a refusal.
 * A request carrying neither — `curl`, a script — is a person at their own
 * machine, and passes.
 */
export function foreign(req: IncomingMessage): string | null {
  const site = req.headers['sec-fetch-site']
  if (site !== undefined && site !== 'same-origin') return `sec-fetch-site is ${site}`

  const origin = req.headers['origin']
  if (origin === undefined) return null
  let host: string
  try {
    host = new URL(origin).host
  } catch {
    return `origin ${origin} is not a URL`
  }
  return host === req.headers['host'] ? null : `origin ${origin} is not this gallery`
}

/**
 * Refuses a request from another origin with a 403, and says whether it did —
 * the one line a POST route runs before it reads its body.
 */
export function refuseForeign(req: IncomingMessage, res: ServerResponse): boolean {
  const why = foreign(req)
  if (why === null) return false
  sendJson(res, 403, { ok: false, error: `refused: ${why} — only the gallery may ask for this` })
  return true
}
