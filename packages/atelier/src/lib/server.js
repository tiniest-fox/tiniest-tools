import { createViteConfig } from '../vite/config.js'

/**
 * Boots the harness against a host repo's .atelier directory.
 * `onSaved` is a mutable hook so `atelier dev` can wire in screenshot capture
 * after the server knows its own URL.
 */
export async function startServer({ dir, port = 4321, hooks = {} }) {
  const { createServer } = await import('vite')

  const config = createViteConfig({
    dir,
    port,
    onSaved: (payload) => hooks.onSaved?.(payload) ?? null,
  })

  const server = await createServer(config)
  await server.listen()

  const address = server.httpServer?.address()
  const resolvedPort = typeof address === 'object' && address ? address.port : port

  return { server, port: resolvedPort, url: `http://localhost:${resolvedPort}` }
}
