import type { IncomingMessage, ServerResponse } from 'node:http'
import { isObject } from '@tiniestfox/kit/json'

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
  if (!isObject(body)) throw new Error(`${what} body must be an object`)
  return body
}

export function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status
  res.setHeader('content-type', 'application/json')
  res.end(JSON.stringify(body))
}

/**
 * A sentence, for a route the browser navigates to rather than fetches from.
 *
 * JSON is right when a script is going to read the answer; it is wrong when a
 * person is, in a tab that has nothing else to show — `{"ok":false,"error":…}`
 * is the sentence wearing brackets.
 */
export function sendText(res: ServerResponse, status: number, text: string): void {
  res.statusCode = status
  res.setHeader('content-type', 'text/plain; charset=utf-8')
  res.end(text)
}

/**
 * Why this request is not the gallery's own, or null when it is.
 *
 * Any page open in the browser can POST to a dev server on localhost, and a
 * `text/plain` body is a simple request the browser sends with no preflight —
 * so a route that starts a build, or publishes a round, cannot take the body on
 * trust. A GET that starts a process — the checkout switcher's link — has the
 * same exposure by a different door: an image tag or a pasted address reaches
 * it as easily as a fetch does. The browser says where a request came from in a
 * header it will not let a page forge: `Sec-Fetch-Site`, on everything it sends
 * to an https or localhost address.
 *
 * **That header settles it when it is there, and `Origin` is not compared with
 * `Host` as well.** The browser compares the address the person opened with the
 * one it is asking, and that is the question. Behind a proxy `Host` is whatever
 * the proxy wrote, usually `localhost`, so comparing it refuses the gallery its
 * own requests.
 *
 * `Origin` against `Host` is what is left for a browser that sends no
 * `Sec-Fetch-Site`: an old one, or any at a plain-http address other than
 * localhost. There a proxy that rewrites `Host` is still refused, since nothing
 * then tells the gallery from another site. A request carrying neither header
 * passes, as `curl` or a script. A POST from another site always carries one, but
 * a GET that such a browser sends carries neither, so there the switcher's link
 * is open to an image tag on any page that knows a checkout's path.
 *
 * `Sec-Fetch-Site: none` is refused too, and on purpose: it is what the browser
 * sends for an address typed, pasted, bookmarked or restored — a navigation no
 * page asked for. The switcher's link is reached by clicking it in the gallery,
 * which the browser marks `same-origin`.
 */
export function foreign(req: IncomingMessage): string | null {
  const site = req.headers['sec-fetch-site']
  if (site === 'same-origin') return null
  if (site !== undefined) return `sec-fetch-site is ${site}`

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
 * the one line a route with side effects runs before it reads anything.
 */
export function refuseForeign(req: IncomingMessage, res: ServerResponse): boolean {
  const why = foreign(req)
  if (why === null) return false
  const error = `refused: ${why} — only the gallery may ask for this`
  // A navigation — the switcher's address pasted into a tab — is read by a
  // person, and a sentence in brackets is not the sentence. Everything else that
  // reaches here is a script, which wants the JSON.
  if (req.headers['sec-fetch-dest'] === 'document') sendText(res, 403, error)
  else sendJson(res, 403, { ok: false, error })
  return true
}
