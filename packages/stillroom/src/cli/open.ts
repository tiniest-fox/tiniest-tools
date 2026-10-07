import fs from 'node:fs'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { asString, parseArgs, type Flags } from '@tiniestfox/kit/args'
import { UsageError } from '@tiniestfox/kit/errors'
import { formatReport, section, table } from '@tiniestfox/kit/report'
import { NAME } from '../experiment/format.ts'
import { loadExperiment } from '../experiment/load.ts'
import { experimentsDir, foldersIn, INDEX_PORT, portOf, rootOf } from '../experiment/place.ts'
import { PAGE_DIST } from '../lib/paths.ts'
import { createIndexServer, createServer } from '../serve/server.ts'

/*
 * `open <experiment>` serves the page in the foreground until it is stopped, on a port that is
 * the experiment's own so that a link to one of its takes stays good from one `open` to the
 * next. With no name it serves every experiment from one port instead, an index at `/` and each
 * experiment under `/<name>/`, so one long-running server shows whichever the person wants.
 */

/** Ports tried past the experiment's own, so a second `open` beside the first still starts. */
const TRIES = 20

/** What the index is serving, each experiment with its address under it. */
function list(dir: string, base: string): void {
  const names = foldersIn(dir)
  const rows = names.map((n) => [
    n,
    loadExperiment(path.join(dir, n), n).view.title,
    `${base}${n}/`,
  ])
  console.log(
    formatReport([
      `experiments  ${base}`,
      ...(names.length === 0
        ? ['', `no experiments in ${dir} yet: reload once there is one`]
        : section('experiments', [dir], table(['name', 'title', 'page'], rows)).slice(1)),
      '',
      'reads the folders on every request: reload to see the latest run · ctrl-c stops it',
    ]),
  )
}

function listen(
  server: ReturnType<typeof createServer>,
  port: number,
  tries: number,
): Promise<number> {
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
function portFlagOf(flags: Flags): number | undefined {
  const given = asString(flags['port'])
  if (given === undefined) return undefined
  const port = Number(given)
  if (!Number.isInteger(port) || port < 0 || port > 65535)
    throw new UsageError(`--port takes a port, not ${given}`)
  return port
}

export async function open(argv: string[], cwd: string): Promise<void> {
  const { flags, positional } = parseArgs(argv)
  const [name, ...extra] = positional
  if (extra.length > 0) throw new UsageError('open takes one <experiment>')
  const root = rootOf(cwd)
  const asked = portFlagOf(flags)
  if (name === undefined) {
    const dir = experimentsDir(root)
    const server = createIndexServer({ dir, pageDir: PAGE_DIST })
    const bound = await listen(server, asked ?? INDEX_PORT, asked === undefined ? TRIES : 0)
    list(dir, `http://127.0.0.1:${bound}/`)
    return
  }
  const dir = path.join(experimentsDir(root), name)
  if (!NAME.test(name) || !fs.existsSync(dir)) {
    throw new UsageError(`no experiment ${name} — \`stillroom open\` serves every one there is`)
  }
  const server = createServer({ dir, name, pageDir: PAGE_DIST })
  const bound = await listen(server, asked ?? portOf(name), asked === undefined ? TRIES : 0)
  console.log(
    formatReport([
      `${name}  http://127.0.0.1:${bound}/`,
      '',
      'reads the folder on every request: reload to see the latest run · ctrl-c stops it',
    ]),
  )
}
