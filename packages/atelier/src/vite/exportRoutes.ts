/**
 * The chrome's way to `atelier export`, in four routes.
 *
 * `export` is the command itself, run through the `runExport` hook — see
 * `exporter.ts` for why it is a child process and `Hooks` for why only `dev`
 * fills it. The other three exist so the chrome can ask before it commits:
 * `unsaved` says which designs would go out at values other than the ones on
 * screen, `publish` says whether R2 is reachable and where the file would land,
 * and `download` hands the finished file to the browser.
 *
 * Every answer is `{ ok, … }` or `{ ok: false, error }`, like `save` and `open`,
 * and each handler answers its own failure. The three POSTs take nothing from
 * another origin — see `foreign` — because two of them start a process and one
 * of those can publish.
 */
import fs from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'
import type { Connect, ViteDevServer } from 'vite'
import { parseValues, type Values } from '../lib/encode.ts'
import { messageOf } from '@tiniestfox/kit/errors'
import type { ExportRequest } from '../lib/exporter.ts'
import { isObject } from '@tiniestfox/kit/json'
import {
  discover,
  EXPORTS,
  exportTarget,
  findDesign,
  hostRoot,
  type Located,
} from '../lib/paths.ts'
import { savedValues } from '../lib/saved.ts'
import { keyFor, repoName } from '../publish/naming.ts'
import { r2 } from '@tiniestfox/kit/publish/r2'
import { archiveClash, knownBucket } from '../publish/remember.ts'
import { readBody, refuseForeign, sendJson } from './http.ts'
import type { RunExport } from './plugin.ts'

/** Where a finished file is fetched from. The name is the only thing the caller supplies. */
const DOWNLOAD = '/__atelier/download'

function exportRequestFrom(body: Record<string, unknown>): ExportRequest {
  const ref = body['ref']
  // Required, where the CLI defaults to the newest round: the chrome always
  // knows what it is looking at, and a route that built "whatever is newest"
  // on an empty body is a capability nobody asked for.
  if (typeof ref !== 'string' || ref === '') throw new Error('export body needs a ref')
  return {
    ref,
    tweakable: body['tweakable'] === true,
    password: body['password'] === true,
    r2: body['r2'] === true,
  }
}

/**
 * The export itself. One answer when it ends, however long that is — the
 * request stays open across the build, and there are no stages to stream.
 *
 * `download` and `url` are exclusive: a publish gives the link and no download,
 * because the file went somewhere rather than coming back. `file` is where the
 * copy on disk is, relative to the host root, in either case.
 */
async function exportRoute(
  dir: string,
  runExport: RunExport,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  try {
    const request = exportRequestFrom(await readBody(req, 'export'))
    const pending = runExport(request)
    if (pending === null) {
      throw new Error('this gallery cannot export — run `atelier dev` in this checkout')
    }
    const done = await pending
    if (!done.ok) {
      sendJson(res, 500, { ok: false, error: done.error })
      return
    }
    const name = path.basename(done.file)
    sendJson(res, 200, {
      ok: true,
      file: path.relative(hostRoot(dir), done.file),
      download: done.url === null ? `${DOWNLOAD}?f=${encodeURIComponent(name)}` : null,
      url: done.url,
      password: done.password,
      kb: done.kb,
      fixed: done.fixed,
    })
  } catch (err) {
    sendJson(res, 500, { ok: false, error: messageOf(err) })
  }
}

/**
 * One string per set of values, the same for any key order. Two levels, because
 * that is how deep `Values` goes — see `encode.ts`.
 */
function canonical(values: Values): string {
  const sorted: Record<string, unknown> = {}
  for (const key of Object.keys(values).toSorted()) {
    const value = values[key]
    if (value === undefined) continue
    if (typeof value === 'object') {
      const scope: Record<string, unknown> = {}
      for (const name of Object.keys(value).toSorted()) scope[name] = value[name]
      sorted[key] = scope
    } else {
      sorted[key] = value
    }
  }
  return JSON.stringify(sorted)
}

/** Whether the file would open this design at values other than `shown`. */
function differs({ round, design }: Located, shown: Values): boolean {
  const saved = savedValues(round, design.name)
  if (saved === null) return Object.keys(shown).length > 0
  return canonical(shown) !== canonical(parseValues(saved))
}

/**
 * Which of these designs would export at values other than the ones sent.
 *
 * The file carries `saved/<design>.json` and nothing else, so what is on screen
 * is not what goes out unless it has been saved. The chrome sends the values it
 * holds for each design it has moved — never one it has not, because saving a
 * design that was never touched writes its defaults over a decision — and this
 * says which of them differ from disk. A design with nothing saved and values on
 * screen differs, since the file would open it at its defaults.
 */
async function unsavedRoute(dir: string, req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    const sent = (await readBody(req, 'unsaved'))['values']
    if (!isObject(sent)) throw new Error('unsaved body needs a `values` object keyed by design id')

    const studies = discover(dir)
    const differ: string[] = []
    for (const [designId, raw] of Object.entries(sent)) {
      const found = findDesign(studies, designId)
      if (found === null) throw new Error(`unknown design: ${designId}`)
      if (differs(found, parseValues(raw))) differ.push(designId)
    }
    sendJson(res, 200, { ok: true, differ })
  } catch (err) {
    sendJson(res, 500, { ok: false, error: messageOf(err) })
  }
}

/**
 * What a publish would do, before one is confirmed: why it cannot run, the
 * bucket, and the key.
 *
 * `blocked` is the target's own sentence — wrangler missing, not logged in, R2
 * not switched on — or the reason no bucket can be named without `--bucket`,
 * which the chrome does not offer. `bucket` is null when a publish would invent
 * one: the confirmation has to say so, and the inventing is left to the command,
 * which writes the name down and announces it. The key is the same one the
 * command uses, from the same code.
 */
async function publishRoute(dir: string, req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    const ref = (await readBody(req, 'publish'))['ref']
    if (typeof ref !== 'string' || ref === '') throw new Error('publish body needs a ref')
    const { study, round, design } = exportTarget(discover(dir), ref)

    const root = hostRoot(dir)
    const key = keyFor(repoName(root), study, round, design?.name)

    let bucket: string | null = null
    let blocked: string | null = null
    try {
      bucket = knownBucket(root, dir)
      if (bucket !== null) blocked = archiveClash(dir, bucket)
    } catch (err) {
      blocked = messageOf(err)
    }
    // The expensive question last, and only when the cheap one did not settle it.
    blocked ??= await r2.blocked()

    sendJson(res, 200, { ok: true, blocked, bucket, key })
  } catch (err) {
    sendJson(res, 500, { ok: false, error: messageOf(err) })
  }
}

/**
 * The finished file, as an attachment.
 *
 * Its own route rather than Vite's `/@fs/`, which passes an `.html` file through
 * `transformIndexHtml` on the way out and rewrites what the export took care to
 * inline. And **only a name, only under `.exports/`**: any page on this machine
 * can GET a dev server on localhost, and a route that took a path would hand out
 * the checkout. One segment, ending `.html`, found where exports land — anything
 * else is a 404, because from the caller's side there is nothing there.
 */
function downloadRoute(dir: string): Connect.NextHandleFunction {
  return (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next()
      return
    }

    const name = new URL(req.url ?? '', 'http://localhost').searchParams.get('f') ?? ''
    const file = path.join(dir, EXPORTS, name)
    const stat =
      name === '' || name !== path.basename(name) || !name.endsWith('.html')
        ? undefined
        : fs.statSync(file, { throwIfNoEntry: false })
    if (stat === undefined || !stat.isFile()) {
      res.statusCode = 404
      res.setHeader('content-type', 'text/plain')
      res.end('no such export')
      return
    }

    res.statusCode = 200
    res.setHeader('content-type', 'text/html; charset=utf-8')
    res.setHeader('content-length', stat.size)
    res.setHeader('content-disposition', `attachment; filename="${name}"`)
    // Rewritten in place by every export of the same round, under the same name.
    res.setHeader('cache-control', 'no-store')
    if (req.method === 'HEAD') {
      res.end()
      return
    }
    fs.createReadStream(file).pipe(res)
  }
}

export function mountExportRoutes(server: ViteDevServer, dir: string, runExport: RunExport): void {
  server.middlewares.use('/__atelier/export', (req, res, next) => {
    if (req.method !== 'POST') {
      next()
      return
    }
    if (refuseForeign(req, res)) return
    void exportRoute(dir, runExport, req, res)
  })
  server.middlewares.use('/__atelier/unsaved', (req, res, next) => {
    if (req.method !== 'POST') {
      next()
      return
    }
    if (refuseForeign(req, res)) return
    void unsavedRoute(dir, req, res)
  })
  server.middlewares.use('/__atelier/publish', (req, res, next) => {
    if (req.method !== 'POST') {
      next()
      return
    }
    if (refuseForeign(req, res)) return
    void publishRoute(dir, req, res)
  })
  server.middlewares.use(DOWNLOAD, downloadRoute(dir))
}
