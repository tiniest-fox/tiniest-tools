import { UsageError } from '@tiniestfox/kit/errors'
import { parseAddress } from '../experiment/format.ts'
import { rootOf, takeUrl } from '../experiment/place.ts'
import { runTake } from '../experiment/run.ts'
import { hrefOf } from '../page/route.ts'

export async function run(argv: string[], cwd: string): Promise<void> {
  if (argv.includes('--')) {
    throw new UsageError(
      'run takes no command: it runs the steps in the take’s pipeline.yaml, which the skill describes',
    )
  }
  const [address, ...extra] = argv
  if (address === undefined || extra.length > 0) {
    throw new UsageError('run wants <experiment>/<phase>/<take>')
  }
  const at = parseAddress(address)
  if (at === null) throw new UsageError(`not <experiment>/<phase>/<take>: ${address}`)
  const result = await runTake({
    root: rootOf(cwd),
    at,
    stdout: process.stdout,
    stderr: process.stderr,
  })
  const { exit, signal } = result.record
  console.error(
    `\n  stillroom: run ${result.n} of ${address} ${signal === null || signal === undefined ? (exit === 0 ? 'done' : 'failed') : `ended by ${signal}`}`,
  )
  console.error(
    `  ${takeUrl(at.experiment, hrefOf({ screen: 'bench', take: `${at.phase}/${at.take}`, phase: null }))}  once \`stillroom open ${at.experiment}\` serves it`,
  )
  process.exitCode = exit ?? 1
}
