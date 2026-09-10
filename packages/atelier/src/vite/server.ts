import type { ViteDevServer } from 'vite'
import { createViteConfig } from './config.ts'
import type { OnSaved, OpenWorktree } from './plugin.ts'

/**
 * Mutable on purpose. `atelier dev` cannot build its save hook until the server
 * has told it which port it got — the hook drives a browser at that URL — so the
 * plugin is handed this object rather than the function, and reads it per save.
 *
 * `onOpenWorktree` is here for the weaker version of the same reason: it is only
 * `dev` that can start another gallery, and an absent hook has to read as "not
 * available on this server" at request time rather than at boot.
 */
export type Hooks = { onSaved?: OnSaved | null; onOpenWorktree?: OpenWorktree | null }

/**
 * `port` has no default on purpose. The two answers are miles apart — `dev` wants
 * the port pinned to this checkout, `shot` and `read` want an ephemeral 0 that
 * cannot collide with it — and a default here would be one of them silently
 * standing in for the other.
 */
export type StartServerOptions = { dir: string; port: number; hooks?: Hooks }

export type Started = { server: ViteDevServer; port: number; url: string }

/**
 * The host's component server, as this server sees it — see `RemoteConfig`.
 *
 * `up` settles once something answers at the configured `url`; `stop` ends a
 * process this server started and nothing else. The route that forwards a
 * `RemoteComponent` render awaits `up`, which is the whole of what it knows.
 */
export type HostServer = { up: Promise<void>; stop: () => void }

/** Boots the harness against a host repo's .atelier directory. */
export async function startServer({ dir, port, hooks = {} }: StartServerOptions): Promise<Started> {
  const { createServer } = await import('vite')

  /*
   * Not started here yet. Probing `url`, running `command` when nothing answers
   * and stopping it on exit is one function returning this shape, being built
   * beside this piece; until it lands the person starts the host server by hand
   * and the route forwards at once — a down server still fails with its URL in
   * the message, from the forward rather than from the probe.
   */
  const host: HostServer = { up: Promise.resolve(), stop: () => {} }

  const config = createViteConfig({
    dir,
    port,
    onSaved: (payload) => hooks.onSaved?.(payload) ?? null,
    openWorktree: (root) => hooks.onOpenWorktree?.(root) ?? null,
    remoteUp: host.up,
  })

  const server = await createServer(config)
  await server.listen()

  const address = server.httpServer?.address()
  const resolvedPort = typeof address === 'object' && address !== null ? address.port : port

  return { server, port: resolvedPort, url: `http://localhost:${resolvedPort}` }
}
