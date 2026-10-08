import fs from 'node:fs'
import path from 'node:path'
import { asString, parseArgs } from '@tiniestfox/kit/args'
import { UsageError } from '@tiniestfox/kit/errors'
import { portFlagOf } from '@tiniestfox/kit/listen'
import { formatReport } from '@tiniestfox/kit/report'
import { PAGE_ASSETS, readAssets } from '../html/page.ts'
import type { Rebuilt } from '../record/live.ts'
import { toDiagnostic } from '../record/problems.ts'
import { serveLive } from '../serve/live.ts'
import { prepareRecord } from './build.ts'

/*
 * `serve <record>` serves the record's page in the foreground until it is stopped, and
 * draws it again on every save. It prints its address and opens nothing: the person opens
 * the page, and starts or stops the server themselves.
 */

const USAGE = 'walkdown serve <record> --repo <dir> [--port <n>]'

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

export async function serve(argv: string[]): Promise<void> {
  const { flags, positional } = parseArgs(argv)
  const record = positional[0]
  const repo = asString(flags['repo'])
  if (record === undefined || repo === undefined || positional.length > 1)
    throw new UsageError(USAGE)
  const folder = path.resolve(record)
  if (fs.statSync(folder, { throwIfNoEntry: false })?.isDirectory() !== true)
    throw new UsageError(`${record} is not a record folder`)
  const asked = portFlagOf(flags)
  // Read once: `serve` follows the record, not the renderer, so a new bundle takes a restart.
  const assets = readAssets(PAGE_ASSETS)
  const served = await serveLive({
    folder,
    assets,
    rebuild: rebuildOf(record, repo),
    port: asked ?? PORT,
    tries: asked === undefined ? TRIES : 0,
  })
  console.log(
    formatReport([
      `${record}  http://127.0.0.1:${served.port}/`,
      '',
      'draws the record again on every save to it · ctrl-c stops it',
    ]),
  )
  const stop = (): void => void served.stop()
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
}
