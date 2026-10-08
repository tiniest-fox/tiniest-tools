import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { asString, type Flags } from './args.ts'
import { UsageError } from './errors.ts'

/*
 * How a tool's local server takes a port: the one asked for, or past a taken default to the
 * next free one, so a second server beside the first still starts. Bound to 127.0.0.1 only:
 * every server here shows one person their own files.
 */

/**
 * Listens on `port`, or on the next of `tries` ports after it when one is taken, and resolves
 * to the port bound. `tries` of 0 takes `port` or fails: a port the person named is never
 * silently swapped for another.
 */
export function listen(server: Server, port: number, tries: number): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'EADDRINUSE' && tries > 0) resolve(listen(server, port + 1, tries - 1))
      else reject(err)
    })
    server.listen(port, '127.0.0.1', () => {
      const address: AddressInfo | string | null = server.address()
      resolve(typeof address === 'object' && address !== null ? address.port : port)
    })
  })
}

/** The port asked for with `--port`, or `undefined` when none was. */
export function portFlagOf(flags: Flags): number | undefined {
  const given = asString(flags['port'])
  if (given === undefined) return undefined
  const port = Number(given)
  if (!Number.isInteger(port) || port < 0 || port > 65535)
    throw new UsageError(`--port takes a port, not ${given}`)
  return port
}
