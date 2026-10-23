import fs from 'node:fs'
import path from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'

/*
 * The two halves of a page kept current by a local server: a watcher that turns a burst of
 * writes into one call naming every path it touched, and a channel of server-sent events
 * that carries JSON to every open page. They are apart because what happens between them
 * is the tool's: walkdown rebuilds a whole record per burst, while a tool over a whole
 * checkout cannot, and needs the paths to know what to read again.
 */

/** Long enough for an editor's write-then-rename to land as one save, short enough not to be felt. */
export const SETTLE = 150

export interface WatchOptions {
  /** Watched with everything under it. */
  readonly folder: string
  /** How long the folder must be quiet before a burst ends, in ms. */
  readonly settle?: number
  /** True for a path, `/`-separated from `folder`, whose writes are not part of any burst. */
  readonly ignore?: (path: string) => boolean
  /**
   * Called once the folder has been quiet for `settle`, with every path written since the
   * last call, sorted. An event the platform names no file for still ends in a call, with
   * no path for it, so a caller that rereads everything never misses a write.
   */
  readonly onBurst: (paths: readonly string[]) => void
  /** The watcher stopped; no burst follows. */
  readonly onError: (err: unknown) => void
}

export interface Watch {
  /** Stops watching, and drops a burst still settling. */
  readonly close: () => void
}

/**
 * Watches a folder and reports settled bursts of changed paths. A burst, not each event:
 * an editor that saves by renaming over a file fires several events for one save, and
 * whatever a save starts — a rebuild, a reread — should run once for it. Throws as
 * `fs.watch` does when the folder cannot be watched at all.
 */
export function watchSettled({
  folder,
  settle = SETTLE,
  ignore,
  onBurst,
  onError,
}: WatchOptions): Watch {
  let pending: Set<string> | null = null
  let timer: NodeJS.Timeout | undefined
  const end = (): void => {
    const paths = [...(pending ?? [])].toSorted()
    pending = null
    onBurst(paths)
  }
  const watcher = fs.watch(folder, { recursive: true }, (_kind, file) => {
    const named = file === null ? null : file.split(path.sep).join('/')
    if (named !== null && ignore?.(named) === true) return
    pending ??= new Set()
    if (named !== null) pending.add(named)
    clearTimeout(timer)
    timer = setTimeout(end, settle)
  })
  watcher.on('error', onError)
  return {
    close: () => {
      clearTimeout(timer)
      pending = null
      watcher.close()
    },
  }
}

/** Server-sent events of `T`, each the whole state, so a page only ever needs the last. */
export interface Channel<T> {
  /** Answers a request as the stream, sending the last value at once if there is one. */
  readonly add: (req: IncomingMessage, res: ServerResponse) => void
  /** Sends a value to every open stream and keeps it for a page that opens later. */
  readonly publish: (value: T) => void
  /** The last value published, or null before the first. */
  readonly last: () => T | null
  /** Ends every open stream: one left open would hold a server's `close` until the browser hung up. */
  readonly close: () => void
}

/** One event: a `data:` line, which JSON without indentation always fits on. */
const event = (value: unknown): string => `data: ${JSON.stringify(value)}\n\n`

export function channel<T>(): Channel<T> {
  let last: T | null = null
  const streams = new Set<ServerResponse>()
  return {
    add: (req, res) => {
      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-store',
        connection: 'keep-alive',
      })
      // The state as it stands, so a page opened mid-failure draws it at once.
      if (last !== null) res.write(event(last))
      streams.add(res)
      req.on('close', () => streams.delete(res))
    },
    publish: (value) => {
      last = value
      const data = event(value)
      for (const s of streams) s.write(data)
    },
    last: () => last,
    close: () => {
      for (const s of streams) s.end()
      streams.clear()
    },
  }
}
