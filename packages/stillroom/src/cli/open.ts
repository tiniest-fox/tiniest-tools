import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from '@tiniestfox/kit/args'
import { UsageError } from '@tiniestfox/kit/errors'
import { listen, portFlagOf } from '@tiniestfox/kit/listen'
import { formatReport, section, table } from '@tiniestfox/kit/report'
import { NAME } from '../experiment/format.ts'
import { loadExperiment } from '../experiment/load.ts'
import { experimentsDir, foldersIn, INDEX_PORT, portOf, rootOf } from '../experiment/place.ts'
import { PAGE_DIST } from '../lib/paths.ts'
import { archiveDesk } from '../serve/archive.ts'
import { createIndexServer, createServer } from '../serve/server.ts'

/*
 * `open <experiment>` serves the page in the foreground until it is stopped, on a port that is
 * the experiment's own so that a link to one of its takes stays good from one `open` to the
 * next. With no name it serves every experiment from one port instead, an index at `/` and each
 * experiment under `/<name>/`, so one long-running server shows whichever the person wants. The
 * index lists the repository's archived experiments too, and opens a past copy of one.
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

export async function open(argv: string[], cwd: string): Promise<void> {
  const { flags, positional } = parseArgs(argv)
  const [name, ...extra] = positional
  if (extra.length > 0) throw new UsageError('open takes one <experiment>')
  const root = rootOf(cwd)
  const asked = portFlagOf(flags)
  if (name === undefined) {
    const dir = experimentsDir(root)
    const server = createIndexServer({ dir, pageDir: PAGE_DIST, archive: archiveDesk(root) })
    const bound = await listen(server, asked ?? INDEX_PORT, asked === undefined ? TRIES : 0)
    list(dir, `http://127.0.0.1:${bound}/`)
    return
  }
  const dir = path.join(experimentsDir(root), name)
  if (!NAME.test(name) || !fs.existsSync(dir)) {
    throw new UsageError(
      `no experiment ${name} — \`stillroom open\` serves every one there is, and the archived ones`,
    )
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
