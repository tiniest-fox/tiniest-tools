import { UsageError } from '@tiniestfox/kit/errors'
import { parseAddress } from '../experiment/format.ts'
import { rootOf } from '../experiment/place.ts'
import { runTake } from '../experiment/run.ts'

export async function run(argv: string[], cwd: string): Promise<void> {
  const split = argv.indexOf('--')
  const [address, ...extra] = split === -1 ? argv : argv.slice(0, split)
  if (address === undefined || extra.length > 0 || split === -1) {
    throw new UsageError('run wants <experiment>/<phase>/<take> -- <command…>')
  }
  const at = parseAddress(address)
  if (at === null) throw new UsageError(`not <experiment>/<phase>/<take>: ${address}`)
  const result = await runTake({
    root: rootOf(cwd),
    at,
    argv: argv.slice(split + 1),
    stdout: process.stdout,
    stderr: process.stderr,
  })
  const { exit, signal } = result.record
  console.error(
    `\n  stillroom: run ${result.n} of ${address} ${signal === null || signal === undefined ? `exited ${exit ?? '?'}` : `ended by ${signal}`}`,
  )
  // The command's own exit, so a script that runs it can tell a failed run.
  process.exitCode = exit ?? 1
}
