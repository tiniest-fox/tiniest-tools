import fs from 'node:fs'
import path from 'node:path'
import { asString, parseArgs } from '@tiniestfox/kit/args'
import { UsageError } from '@tiniestfox/kit/errors'
import { git } from '@tiniestfox/kit/git'
import { portFlagOf } from '@tiniestfox/kit/listen'
import { formatReport } from '@tiniestfox/kit/report'
import { PAGE_ASSETS, readAssets } from '../html/page.ts'
import type { Rebuilt } from '../record/live.ts'
import { toDiagnostic } from '../record/problems.ts'
import { serveIndex } from '../serve/index.ts'
import { type LiveServer, serveLive } from '../serve/live.ts'
import { prepareRecord } from './build.ts'

/*
 * `serve <record>` serves the record's page in the foreground until it is stopped, and
 * draws it again on every save. Given a folder that is not a record, it serves an index of
 * every record beneath it, each live under its own path; given nothing, the repository's
 * `.walkdowns/`. It prints its address and opens nothing: the person opens the page, and
 * starts or stops the server themselves.
 *
 * `--repo` defaults to the repository the command is run in, because a record names its
 * commits and not where they are. One repository serves every record in an index.
 */

const USAGE = 'walkdown serve [<record> | <folder>] [--repo <dir>] [--port <n>]'

/** Where records live in a repository, which a bare `serve` lists. */
export const RECORDS_DIR = '.walkdowns'

/** walkdown's own port, so a bookmarked page finds the next `serve` where it left the last. */
const PORT = 4747
/** Ports tried past it, so a second `serve` beside the first still starts. */
const TRIES = 20

/** One rebuild as `serve` sends it: `build`'s own preparation, its problems as `check` prints them. */
export function rebuildOf(record: string, repo: string): () => Rebuilt {
  return () => {
    const readied = prepareRecord({ record, repo })
    const diagnostics = readied.problems.map(toDiagnostic)
    return readied.ok
      ? { ok: true, embedded: readied.embedded, diagnostics }
      : { ok: false, diagnostics }
  }
}

/** The repository a command run here is in, or the directory itself outside one. */
const rootOf = (cwd: string): string =>
  git(cwd, ['rev-parse', '--show-toplevel']) ?? path.resolve(cwd)

/** A server `serve` started: what it serves, as the person named it, and whether it is one record. */
export interface Started {
  readonly served: LiveServer
  readonly label: string
  readonly one: boolean
}

/** Starts what `serve` serves for these arguments, run in `cwd`; prints nothing. */
export async function startServe(argv: string[], cwd: string): Promise<Started> {
  const { flags, positional } = parseArgs(argv)
  if (positional.length > 1) throw new UsageError(USAGE)
  const root = rootOf(cwd)
  const named = positional[0]
  const repo = asString(flags['repo']) ?? root
  const folder = named === undefined ? path.join(root, RECORDS_DIR) : path.resolve(cwd, named)
  const label = named === undefined ? RECORDS_DIR : named.replace(/\/+$/, '') || '.'
  if (fs.statSync(folder, { throwIfNoEntry: false })?.isDirectory() !== true)
    throw new UsageError(
      `${named ?? folder} is not a record folder or a folder of records\n${USAGE}`,
    )
  const asked = portFlagOf(flags)
  // Read once: `serve` follows the records, not the renderer, so a new bundle takes a restart.
  const assets = readAssets(PAGE_ASSETS)
  const at = { port: asked ?? PORT, tries: asked === undefined ? TRIES : 0 }
  const one = fs.existsSync(path.join(folder, 'index.md'))
  const served = one
    ? await serveLive({ folder, assets, rebuild: rebuildOf(folder, repo), ...at })
    : await serveIndex({
        folder,
        label,
        assets,
        rebuildOf: (record) => rebuildOf(record, repo),
        ...at,
      })
  return { served, label, one }
}

export async function serve(argv: string[]): Promise<void> {
  const { served, label, one } = await startServe(argv, process.cwd())
  console.log(
    formatReport([
      `${label}  http://127.0.0.1:${served.port}/`,
      '',
      one
        ? 'draws the record again on every save to it · ctrl-c stops it'
        : 'lists every record beneath it, each drawn again on every save to it · ctrl-c stops it',
    ]),
  )
  const stop = (): void => void served.stop()
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
}
