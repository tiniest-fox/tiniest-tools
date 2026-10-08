import fs from 'node:fs'
import { createServer, type ServerResponse } from 'node:http'
import { messageOf } from '@tiniestfox/kit/errors'
import { listen } from '@tiniestfox/kit/listen'
import { type PageAssets, renderLivePage } from '../html/page.ts'
import type { Embedded } from '../record/embed.ts'
import { LIVE_EVENTS, type Live, type Rebuilt } from '../record/live.ts'

/*
 * What `walkdown serve` runs: a page at `/` and its events at `/events`, over a record
 * folder it watches. Every burst of writes to the folder is one rebuild of the whole
 * record, never one file's change applied alone: an editor that saves by renaming over a
 * file fires several events for one save, and a rebuild reads git again, so a commit that
 * moved `head` shows on the next save with nothing watching the repository.
 *
 * Nothing here writes a file. The page `/` serves is the last good record, so a reload
 * mid-failure still draws it, and each event carries the whole state after a rebuild.
 */

export interface LiveOptions {
  /** The record folder, watched with everything under it. */
  readonly folder: string
  readonly assets: PageAssets
  /** One rebuild of the record. What it throws is drawn as one error, never thrown on. */
  readonly rebuild: () => Rebuilt
  readonly port: number
  /** Ports tried past `port` when it is taken. */
  readonly tries: number
  /** How long the folder must be quiet before a burst of writes is rebuilt, in ms. */
  readonly settle?: number
}

export interface LiveServer {
  readonly port: number
  /** Closes every open event stream, the watcher and the server. */
  readonly stop: () => Promise<void>
}

/** One server-sent event: a `data:` line, which JSON without indentation always fits on. */
const event = (live: Live): string => `data: ${JSON.stringify(live)}\n\n`

/** Long enough for an editor's write-then-rename to land as one save, short enough not to be felt. */
const SETTLE = 150

export async function serveLive({
  folder,
  assets,
  rebuild,
  port,
  tries,
  settle = SETTLE,
}: LiveOptions): Promise<LiveServer> {
  let good: Embedded | null = null
  let state: Live | null = null
  const streams = new Set<ServerResponse>()

  const publish = (next: Rebuilt): void => {
    const now = Date.now()
    // A run of failing saves keeps the time the record first stopped passing.
    const at = !next.ok && state !== null && !state.ok ? state.at : now
    state = { ...next, at }
    if (next.ok) good = next.embedded
    const data = event(state)
    for (const s of streams) s.write(data)
  }
  const update = (): void => {
    let next: Rebuilt
    try {
      next = rebuild()
    } catch (err) {
      // A bad `--repo` or a ref git cannot resolve: the record fails, the server stays up.
      next = { ok: false, diagnostics: [{ level: 'error', where: null, message: messageOf(err) }] }
    }
    publish(next)
  }
  update()

  const server = createServer((req, res) => {
    const { pathname } = new URL(req.url ?? '/', 'http://localhost')
    if (req.method !== 'GET') {
      res.writeHead(405, { allow: 'GET' }).end()
      return
    }
    if (pathname === '/') {
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
      })
      res.end(renderLivePage(good, assets))
      return
    }
    if (pathname === LIVE_EVENTS) {
      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-store',
        connection: 'keep-alive',
      })
      // The state as it stands, so a page opened mid-failure draws the strip at once.
      if (state !== null) res.write(event(state))
      streams.add(res)
      req.on('close', () => streams.delete(res))
      return
    }
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('not found')
  })

  let timer: NodeJS.Timeout | undefined
  const watcher = fs.watch(folder, { recursive: true }, () => {
    clearTimeout(timer)
    timer = setTimeout(update, settle)
  })
  watcher.on('error', (err) => {
    publish({
      ok: false,
      diagnostics: [
        { level: 'error', where: null, message: `stopped watching ${folder}: ${messageOf(err)}` },
      ],
    })
  })

  let bound: number
  try {
    bound = await listen(server, port, tries)
  } catch (err) {
    watcher.close()
    throw err
  }

  const stop = (): Promise<void> => {
    clearTimeout(timer)
    watcher.close()
    // An open stream would hold `close` until the browser hung up.
    for (const s of streams) s.end()
    streams.clear()
    return new Promise((resolve) => {
      server.close(() => resolve())
      server.closeAllConnections()
    })
  }
  return { port: bound, stop }
}
