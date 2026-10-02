import fs from 'node:fs'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { asString, parseArgs } from '@tiniestfox/kit/args'
import { UsageError } from '@tiniestfox/kit/errors'
import { formatReport, section, table } from '@tiniestfox/kit/report'
import { NAME } from '../experiment/format.ts'
import { loadExperiment } from '../experiment/load.ts'
import { experimentsDir, foldersIn, portOf, rootOf } from '../experiment/place.ts'
import { PAGE_DIST } from '../lib/paths.ts'
import { createServer } from '../serve/server.ts'

/*
 * `open <experiment>` serves the page in the foreground until it is stopped, on a port that is
 * the experiment's own so that a link to one of its takes stays good from one `open` to the
 * next. With no name it lists the experiments there are, which is all a screen listing them
 * would say.
 */

/** Ports tried past the experiment's own, so a second `open` beside the first still starts. */
const TRIES = 20

function list(root: string): void {
  const dir = experimentsDir(root)
  const names = foldersIn(dir)
  if (names.length === 0) {
    console.log(formatReport([`no experiments in ${dir}`]))
    return
  }
  const rows = names.map((n) => [n, loadExperiment(path.join(dir, n), n).view.title])
  console.log(
    formatReport([
      ...section('experiments', [dir], table(['name', 'title'], rows)).slice(1),
      '',
      'stillroom open <name> serves one',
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

export async function open(argv: string[], cwd: string): Promise<void> {
  const { flags, positional } = parseArgs(argv)
  const [name, ...extra] = positional
  if (extra.length > 0) throw new UsageError('open takes one <experiment>')
  const root = rootOf(cwd)
  if (name === undefined) {
    list(root)
    return
  }
  const dir = path.join(experimentsDir(root), name)
  if (!NAME.test(name) || !fs.existsSync(dir)) {
    throw new UsageError(`no experiment ${name} — \`stillroom open\` lists them`)
  }
  const portFlag = asString(flags['port'])
  const port = portFlag === undefined ? portOf(name) : Number(portFlag)
  if (!Number.isInteger(port) || port < 0 || port > 65535)
    throw new UsageError(`--port takes a port, not ${portFlag ?? ''}`)
  const server = createServer({ dir, name, pageDir: PAGE_DIST })
  const bound = await listen(server, port, portFlag === undefined ? TRIES : 0)
  console.log(
    formatReport([
      `${name}  http://127.0.0.1:${bound}/`,
      '',
      'reads the folder on every request: reload to see the latest run · ctrl-c stops it',
    ]),
  )
}
