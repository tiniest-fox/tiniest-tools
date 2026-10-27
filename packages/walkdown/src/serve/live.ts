import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { messageOf } from '@tiniestfox/kit/errors'
import { listen } from '@tiniestfox/kit/listen'
import { channel, SETTLE, watchSettled } from '@tiniestfox/kit/live'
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
 * The watcher that settles a burst and the event stream are the kit's (`@tiniestfox/kit/live`);
 * what a burst means, one whole rebuild, is walkdown's.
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
  /** The last rebuild, or null before the first. */
  readonly state: () => Live | null
  /** The last good record, or null before one has passed. */
  readonly good: () => Embedded | null
  /** Answers `/` and `/events` relative to where the record is mounted; false for anything else. */
  readonly answer: (path: string, req: IncomingMessage, res: ServerResponse) => boolean
  /** Ends every open event stream. */
  readonly close: () => void
}

export function liveRecord({
  assets,
  rebuild,
}: Pick<LiveOptions, 'assets' | 'rebuild'>): LiveRecord {
  let good: Embedded | null = null
  const events = channel<Live>()

  const publish = (next: Rebuilt): void => {
    const now = Date.now()
    const state = events.last()
    // A run of failing saves keeps the time the record first stopped passing.
    const at = !next.ok && state !== null && !state.ok ? state.at : now
    if (next.ok) good = next.embedded
    events.publish({ ...next, at })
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
      events.add(req, res)
      return true
    }
    return false
  }

  return {
    update,
    state: () => events.last(),
    good: () => good,
    answer,
    publish,
    close: events.close,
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
  const live = liveRecord({ assets, rebuild })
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

  // Every burst is one rebuild of the whole record, whichever files it touched.
  const watcher = watchSettled({
    folder,
    settle,
    onBurst: () => live.update(),
    onError: (err) => live.publish(watchFailed(folder, err)),
  })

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
