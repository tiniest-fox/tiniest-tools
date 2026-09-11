import type { ViteDevServer } from 'vite'
import { hostServer, type HostServer } from '../lib/hostServer.ts'
import { createViteConfig } from './config.ts'
import type { OnExport } from '../lib/exporter.ts'
import type { OnSaved, OpenWorktree } from './plugin.ts'

/**
 * Mutable on purpose. `atelier dev` cannot build its save hook until the server
 * has told it which port it got — the hook drives a browser at that URL — so the
 * plugin is handed this object rather than the function, and reads it per save.
 *
 * `onOpenWorktree` is here for the weaker version of the same reason: it is only
 * `dev` that can start another gallery, and an absent hook has to read as "not
 * available on this server" at request time rather than at boot.
 *
 * `onExport` for the same reason as that one: only `dev` may start a build, and
 * a server booted by `shot`, `brief` or an export's own capture pass answers
 * "cannot" rather than exporting from inside an export.
 */
export type Hooks = {
  onSaved?: OnSaved | null
  onOpenWorktree?: OpenWorktree | null
  onExport?: OnExport | null
}

/**
 * `port` has no default on purpose. The two answers are miles apart — `dev` wants
 * the port pinned to this checkout, `shot` and `read` want an ephemeral 0 that
 * cannot collide with it — and a default here would be one of them silently
 * standing in for the other.
 */
export type StartServerOptions = { dir: string; port: number; hooks?: Hooks }

export type Started = {
  server: ViteDevServer
  port: number
  url: string
  /**
   * The host repo's own rendering server, when the config names one. Brought up
   * alongside this server and stopped when this one closes. A command that is
   * about to open a page waits on `host.up` first; `dev` does not, because the
   * gallery is usable while a Rails app boots behind it.
   */
  host: HostServer
}

/** Boots the harness against a host repo's .atelier directory. */
export async function startServer({ dir, port, hooks = {} }: StartServerOptions): Promise<Started> {
  const { createServer } = await import('vite')

  // Before Vite, so the host's boot overlaps with ours rather than following it.
  const host = hostServer(dir)

  const config = createViteConfig({
    dir,
    port,
    onSaved: (payload) => hooks.onSaved?.(payload) ?? null,
    openWorktree: (root) => hooks.onOpenWorktree?.(root) ?? null,
    runExport: (request) => hooks.onExport?.(request) ?? null,
    remoteUp: host.up,
  })

  let server: ViteDevServer
  try {
    server = await createServer(config)
    await server.listen()
  } catch (err) {
    host.stop()
    throw err
  }
  // `server.close()` is what every caller ends with, and closing the socket is
  // the last thing it does. Nothing here restarts a server — there is no config
  // file for Vite to watch — so the first close is the only one.
  server.httpServer?.once('close', () => host.stop())

  const address = server.httpServer?.address()
  const resolvedPort = typeof address === 'object' && address !== null ? address.port : port

  return { server, port: resolvedPort, url: `http://localhost:${resolvedPort}`, host }
}
