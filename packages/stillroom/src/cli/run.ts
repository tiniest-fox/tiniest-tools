import { parseArgs } from '@tiniestfox/kit/args'
import { UsageError } from '@tiniestfox/kit/errors'
import path from 'node:path'
import { rememberLeftOut } from '../archive/contents.ts'
import { parseAddress } from '../experiment/format.ts'
import { experimentsDir, rootOf, takeUrl } from '../experiment/place.ts'
import { runTake } from '../experiment/run.ts'
import { hrefOf } from '../page/route.ts'

export async function run(argv: string[], cwd: string): Promise<void> {
  if (argv.includes('--')) {
    throw new UsageError(
      'run takes no command: it runs the steps in the take’s pipeline.yaml, which the skill describes',
    )
  }
  const { flags, positional } = parseArgs(argv, {
    booleans: ['trial', 'labelled'],
  })
  const [address, ...extra] = positional
  const unknown = Object.keys(flags).filter((f) => f !== 'trial' && f !== 'labelled')
  if (address === undefined || extra.length > 0 || unknown.length > 0) {
    throw new UsageError('run wants <experiment>/<stage>/<take> [--trial | --labelled]')
  }
  if (flags['trial'] !== undefined && flags['labelled'] !== undefined) {
    throw new UsageError('a run is a trial or labelled, not both; full takes neither')
  }
  const kind =
    flags['trial'] !== undefined ? 'trial' : flags['labelled'] !== undefined ? 'labelled' : 'full'
  const at = parseAddress(address)
  if (at === null) throw new UsageError(`not <experiment>/<stage>/<take>: ${address}`)
  const root = rootOf(cwd)
  const result = await rememberingLeftOut(path.join(experimentsDir(root), at.experiment), () =>
    runTake({ root, at, kind, stdout: process.stdout, stderr: process.stderr }),
  )
  const { exit, signal } = result.record
  console.error(
    `\n  stillroom: ${kind} run ${result.n} of ${address} ${signal === null || signal === undefined ? (exit === 0 ? 'done' : 'failed') : `ended by ${signal}`}`,
  )
  console.error(
    `  ${takeUrl(at.experiment, hrefOf({ screen: 'bench', take: `${at.stage}/${at.take}`, stage: null }))}  once \`stillroom open ${at.experiment}\` serves it`,
  )
  process.exitCode = exit ?? 1
}

/**
 * Notes what is left out of the archive on both sides of a run, even one that throws: a step may
 * change or move such a file, and a run writes its tables again.
 */
async function rememberingLeftOut<T>(dir: string, work: () => Promise<T>): Promise<T> {
  rememberLeftOut(dir)
  try {
    return await work()
  } finally {
    rememberLeftOut(dir)
  }
}
