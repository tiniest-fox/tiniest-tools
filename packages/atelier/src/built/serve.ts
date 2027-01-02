// # Serving a built gallery
//
// The dev server, with its module serving and its socket taken away and built files served
// in their place.
//
// The server stays a Vite dev server for everything else it does: every `/__atelier/*`
// route the atelier plugin mounts, saving, notes, pins, the host's forwarding, opening a
// sibling checkout, keeps working unchanged, and so does its watcher. What changes is what
// a page is made of. The chrome and every frame load files built ahead of time, named for
// their content and kept by the browser for good, so a page behind a slow proxy asks the
// server for a handful of files rather than a module graph per frame.

import fs from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'
import type { InlineConfig, Plugin } from 'vite'
import { faviconLink } from '@tiniestfox/kit/ui/favicon'
import { mimeOf } from '@tiniestfox/kit/data-url'
import { messageOf } from '@tiniestfox/kit/errors'
import { APP_ROOT, KIT_ROOT } from '../lib/paths.ts'
import { FAVICON } from '../lib/mark.ts'
import { readBody, sendJson } from '../vite/http.ts'
import { SETTLE_BUILT, type BuiltState, type Gallery } from './gallery.ts'
import { BUILT_URL, builtDir } from './shared.ts'
import { CATALOGUE_UNIT } from './unit.ts'

/** JSON that may sit inside a `<script>` without ending it. */
function inline(value: unknown): string {
  return JSON.stringify(value).replace(/<\//g, '<\\/')
}

/**
 * The chrome's document, with the gallery's state written into it.
 *
 * The state rides in the page rather than in a request after it, so the chrome draws the
 * library on its first render and its frames know their chunks before they ask. It is the
 * one file a page loads that is never cached, since the state is what changes.
 */
function chromeDocument(state: BuiltState, js: string, css: string | null): string {
  return [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8" />',
    '<meta name="viewport" content="width=device-width, initial-scale=1" />',
    '<title>ATELIER</title>',
    faviconLink(FAVICON),
    css === null ? '' : `<link rel="stylesheet" href="${css}" />`,
    `<script>window.__atelierBuilt = ${inline(state)}; window.__atelierFrameDoc = ${inline(state.frame)}</script>`,
    `<script type="module" src="${js}"></script>`,
    '</head>',
    '<body><div id="root"></div></body>',
    '</html>',
    '',
  ].join('\n')
}

/** What a build writes that the kit's table of embedded files does not name. */
const TYPES: Record<string, string> = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
}

/** A built file off disk, for as long as the browser cares to keep it. */
function sendBuilt(dir: string, url: string, res: ServerResponse): boolean {
  const root = builtDir(dir)
  const file = path.resolve(root, `.${decodeURIComponent(url.slice(BUILT_URL.length))}`)
  if (!file.startsWith(root + path.sep)) return false
  let size: number
  try {
    const stat = fs.statSync(file)
    if (!stat.isFile()) return false
    size = stat.size
  } catch {
    return false
  }
  const type = TYPES[path.extname(file)] ?? mimeOf(file)
  res.statusCode = 200
  res.setHeader('content-type', type.startsWith('text/') ? `${type}; charset=utf-8` : type)
  res.setHeader('content-length', size)
  // Every name here carries its content's hash, so a changed file is a new address.
  res.setHeader('cache-control', 'public, max-age=31536000, immutable')
  fs.createReadStream(file).pipe(res)
  return true
}

/** The page's answer when the shared build failed: nothing else can be drawn. */
function sendBroken(res: ServerResponse, err: unknown): void {
  res.statusCode = 500
  res.setHeader('content-type', 'text/plain; charset=utf-8')
  res.end(
    `atelier could not build the gallery: ${err instanceof Error ? err.message : String(err)}`,
  )
}

/**
 * The chrome's document, once the shared code it loads is built, and for an address in the
 * catalogue once that has been surveyed: there is nothing there to draw before.
 */
async function sendChrome(gallery: Gallery, search: string, res: ServerResponse): Promise<void> {
  try {
    await gallery.ready
    if (new URLSearchParams(search).has('cat')) await gallery.catalogued()
    const state = gallery.state()
    const shared = gallery.shared()
    if (state === null || shared === null) throw new Error('nothing was built')
    res.statusCode = 200
    res.setHeader('content-type', 'text/html; charset=utf-8')
    res.setHeader('cache-control', 'no-store')
    res.end(chromeDocument(state, shared.chrome.js, shared.chrome.css))
  } catch (err) {
    sendBroken(res, err)
  }
}

/** The state as JSON, for a frame opened with no chrome above it. */
async function sendState(gallery: Gallery, res: ServerResponse): Promise<void> {
  try {
    await gallery.ready
    res.setHeader('cache-control', 'no-store')
    sendJson(res, 200, gallery.state())
  } catch (err) {
    sendBroken(res, err)
  }
}

/**
 * The units a frame's address asks for, read as the frame reads it: designs by id, a
 * reader's declared ids, or a catalogue entry.
 */
function unitsAsked(state: BuiltState, search: string): string[] {
  const params = new URLSearchParams(search)
  if (params.has('cat')) return [CATALOGUE_UNIT]
  const ids = [...(params.get('declare')?.split(',') ?? []), params.get('d') ?? '']
  return [
    ...new Set(
      ids.flatMap((id) => {
        const design = state.designs[id]
        return design === undefined ? [] : [design.unit]
      }),
    ),
  ]
}

/**
 * The frame's built document, at the address the dev server's frame has.
 *
 * What `read`, `check`, Save's picture and every other command that opens one design
 * headless asks for is `/frame.html` with the design in its query; on this server that
 * would be Vite's frame, which a built gallery has turned the socket and the dependency
 * scan off under, and which so renders nothing. It answers with the document every
 * built frame loads, held until the rounds it names have a build: a command run as the
 * gallery boots waits for its round rather than drawing an empty frame.
 */
async function sendFrame(
  dir: string,
  gallery: Gallery,
  search: string,
  res: ServerResponse,
): Promise<void> {
  try {
    await gallery.ready
    const state = gallery.state()
    const shared = gallery.shared()
    if (state === null || shared === null) throw new Error('nothing was built')
    await gallery.settled(unitsAsked(state, search))
    const file = path.join(builtDir(dir), 'shared', path.basename(shared.frame))
    res.statusCode = 200
    res.setHeader('content-type', 'text/html; charset=utf-8')
    res.setHeader('cache-control', 'no-store')
    res.end(fs.readFileSync(file, 'utf8'))
  } catch (err) {
    sendBroken(res, err)
  }
}

/** The units a page is showing, to build first. */
async function lookRoute(gallery: Gallery, req: IncomingMessage, res: ServerResponse) {
  try {
    const units = (await readBody(req, 'look'))['units']
    gallery.look(
      Array.isArray(units) ? units.filter((unit): unit is string => typeof unit === 'string') : [],
    )
    sendJson(res, 200, { ok: true })
  } catch (err) {
    sendJson(res, 400, { ok: false, error: messageOf(err) })
  }
}

/** Whether a changed file is one a build could have read: not the tool's own output. */
function source(dir: string, file: string): boolean {
  const target = path.resolve(file)
  if ([APP_ROOT, KIT_ROOT].some((root) => !path.relative(root, target).startsWith('..'))) {
    return false
  }
  if (!target.startsWith(dir + path.sep)) return !target.split(path.sep).includes('node_modules')
  return !path
    .relative(dir, target)
    .split(path.sep)
    .some((segment) => segment === 'saved' || segment.startsWith('.'))
}

/**
 * The built gallery's routes, ahead of everything Vite serves, and its watcher.
 *
 * Mounted first, so the chrome's address answers with the built document and never with
 * Vite's. The routes are the page, the frame at the dev server's address, the built files,
 * the state as JSON for a frame opened without its chrome, the event stream, and the
 * rounds a page is showing.
 */
function builtPlugin(dir: string, gallery: Gallery): Plugin {
  return {
    name: 'atelier:built',
    enforce: 'pre',
    configureServer(server) {
      let burst = new Set<string>()
      let timer: NodeJS.Timeout | undefined
      const settle = (file: string): void => {
        if (!source(dir, file)) return
        burst.add(file)
        clearTimeout(timer)
        timer = setTimeout(() => {
          const files = [...burst]
          burst = new Set()
          gallery.changed(files)
        }, SETTLE_BUILT)
      }
      server.watcher.on('add', settle)
      server.watcher.on('change', settle)
      server.watcher.on('unlink', settle)
      server.httpServer?.once('close', () => clearTimeout(timer))

      server.middlewares.use((req: IncomingMessage, res: ServerResponse, next: () => void) => {
        const url = (req.url ?? '/').split('?')[0] ?? '/'
        if (req.method === 'GET' && (url === '/' || url === '/index.html')) {
          void sendChrome(gallery, (req.url ?? '').slice(url.length), res)
          return
        }
        if (req.method === 'GET' && url === '/frame.html') {
          void sendFrame(dir, gallery, (req.url ?? '').slice(url.length), res)
          return
        }
        if (req.method === 'GET' && url === `${BUILT_URL}/events`) {
          gallery.events.add(req, res)
          return
        }
        if (req.method === 'GET' && url === `${BUILT_URL}/state`) {
          void sendState(gallery, res)
          return
        }
        if (req.method === 'POST' && url === `${BUILT_URL}/look`) {
          void lookRoute(gallery, req, res)
          return
        }
        if (req.method === 'GET' && url.startsWith(`${BUILT_URL}/`) && sendBuilt(dir, url, res)) {
          return
        }
        next()
      })
    },
  }
}

/**
 * The dev server's config, turned into a built gallery's.
 *
 * No socket, since no page loads Vite's client; no warm-up and no dependency scan, since
 * no page asks Vite for a module; and the builds' own output left unwatched.
 */
export function builtConfig(config: InlineConfig, dir: string, gallery: Gallery): InlineConfig {
  const unwatched = config.server?.watch?.ignored ?? []
  return {
    ...config,
    plugins: [builtPlugin(dir, gallery), ...(config.plugins ?? [])],
    server: {
      ...config.server,
      ws: false,
      warmup: {},
      // What the builds write is output, never something to rebuild from.
      watch: { ignored: [unwatched, `${builtDir(dir)}/**`].flat() },
    },
    optimizeDeps: { noDiscovery: true, include: [] },
  }
}
