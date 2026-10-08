import fs from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { messageOf } from '@tiniestfox/kit/errors'
import { listen } from '@tiniestfox/kit/listen'
import { type PageAssets, renderLivePage } from '../html/page.ts'
import type { Embedded } from '../record/embed.ts'
import { LIVE_EVENTS, type Live, type Rebuilt } from '../record/live.ts'

/*
 * What `walkdown serve` runs over one record: a page at `/` and its events at `/events`,
 * over a record folder it watches. Every burst of writes to the folder is one rebuild of
 * the whole record, never one file's change applied alone: an editor that saves by
 * renaming over a file fires several events for one save, and a rebuild reads git again,
 * so a commit that moved `head` shows on the next save with nothing watching the repository.
 *
 * Nothing here writes a file. The page `/` serves is the last good record, so a reload
 * mid-failure still draws it, and each event carries the whole state after a rebuild.
 *
 * The index (`index.ts`) serves many of these, each under its own path, which is why one
 * record's state and answers are a `LiveRecord` apart from the server and watcher.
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

/** One record served live, wherever its server mounts it. */
export interface LiveRecord {
  /** Rebuilds the record now and sends the result to every open page. */
  readonly update: () => void
  /** Sends a state that no rebuild produced, such as the watcher failing, to every open page. */
  readonly publish: (next: Rebuilt) => void
  /** Rebuilds the record once the folder has been quiet for `settle`. */
  readonly touched: () => void
  /** The last rebuild, or null before the first. */
  readonly state: () => Live | null
  /** The last good record, or null before one has passed. */
  readonly good: () => Embedded | null
  /** Answers `/` and `/events` relative to where the record is mounted; false for anything else. */
  readonly answer: (path: string, req: IncomingMessage, res: ServerResponse) => boolean
  /** Ends every open event stream and any rebuild still waiting. */
  readonly close: () => void
}

/** One server-sent event: a `data:` line, which JSON without indentation always fits on. */
const event = (live: Live): string => `data: ${JSON.stringify(live)}\n\n`

/** Long enough for an editor's write-then-rename to land as one save, short enough not to be felt. */
export const SETTLE = 150

export function liveRecord({
  assets,
  rebuild,
  settle = SETTLE,
}: Pick<LiveOptions, 'assets' | 'rebuild' | 'settle'>): LiveRecord {
  let good: Embedded | null = null
  let state: Live | null = null
  let timer: NodeJS.Timeout | undefined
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
    clearTimeout(timer)
    let next: Rebuilt
    try {
      next = rebuild()
    } catch (err) {
      // A bad `--repo` or a ref git cannot resolve: the record fails, the server stays up.
      next = { ok: false, diagnostics: [{ level: 'error', where: null, message: messageOf(err) }] }
    }
    publish(next)
  }

  const answer = (path: string, req: IncomingMessage, res: ServerResponse): boolean => {
    if (path === '/') {
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
      })
      res.end(renderLivePage(good, assets))
      return true
    }
    if (path === LIVE_EVENTS) {
      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-store',
        connection: 'keep-alive',
      })
      // The state as it stands, so a page opened mid-failure draws the strip at once.
      if (state !== null) res.write(event(state))
      streams.add(res)
      req.on('close', () => streams.delete(res))
      return true
    }
    return false
  }

  return {
    update,
    touched: () => {
      clearTimeout(timer)
      timer = setTimeout(update, settle)
    },
    state: () => state,
    good: () => good,
    answer,
    publish,
    close: () => {
      clearTimeout(timer)
      // An open stream would hold the server's `close` until the browser hung up.
      for (const s of streams) s.end()
      streams.clear()
    },
  }
}

/** A watcher that stops being one says so on every page it was keeping current. */
export const watchFailed = (folder: string, err: unknown): Rebuilt => ({
  ok: false,
  diagnostics: [
    { level: 'error', where: null, message: `stopped watching ${folder}: ${messageOf(err)}` },
  ],
})

export async function serveLive({
  folder,
  assets,
  rebuild,
  port,
  tries,
  settle = SETTLE,
}: LiveOptions): Promise<LiveServer> {
  const live = liveRecord({ assets, rebuild, settle })
  live.update()

  const server = createServer((req, res) => {
    const { pathname } = new URL(req.url ?? '/', 'http://localhost')
    if (req.method !== 'GET') {
      res.writeHead(405, { allow: 'GET' }).end()
      return
    }
    if (live.answer(pathname, req, res)) return
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('not found')
  })

  const watcher = fs.watch(folder, { recursive: true }, () => live.touched())
  watcher.on('error', (err) => live.publish(watchFailed(folder, err)))

  return served(server, port, tries, () => {
    watcher.close()
    live.close()
  })
}

/** The server listening, and how to stop it: `release` closes what it serves from. */
export async function served(
  server: ReturnType<typeof createServer>,
  port: number,
  tries: number,
  release: () => void,
): Promise<LiveServer> {
  let bound: number
  try {
    bound = await listen(server, port, tries)
  } catch (err) {
    release()
    throw err
  }
  const stop = (): Promise<void> => {
    release()
    return new Promise((resolve) => {
      server.close(() => resolve())
      server.closeAllConnections()
    })
  }
  return { port: bound, stop }
}
