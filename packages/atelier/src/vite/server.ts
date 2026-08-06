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

export type StartServerOptions = { dir: string; port?: number; hooks?: Hooks }

export type Started = { server: ViteDevServer; port: number; url: string }

/** Boots the harness against a host repo's .atelier directory. */
export async function startServer({
  dir,
  port = 4321,
  hooks = {},
}: StartServerOptions): Promise<Started> {
  const { createServer } = await import('vite')

  const config = createViteConfig({
    dir,
    port,
    onSaved: (payload) => hooks.onSaved?.(payload) ?? null,
    openWorktree: (root) => hooks.onOpenWorktree?.(root) ?? null,
  })

  const server = await createServer(config)
  await server.listen()

  const address = server.httpServer?.address()
  const resolvedPort = typeof address === 'object' && address !== null ? address.port : port

  return { server, port: resolvedPort, url: `http://localhost:${resolvedPort}` }
}
