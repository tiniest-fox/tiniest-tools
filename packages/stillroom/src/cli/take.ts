import { asString, parseArgs } from '@tiniestfox/kit/args'
import { UsageError } from '@tiniestfox/kit/errors'
import path from 'node:path'
import { parseAddress } from '../experiment/format.ts'
import { rootOf } from '../experiment/place.ts'
import { scaffoldTake } from '../experiment/take.ts'

export function take(argv: string[], cwd: string): void {
  const { flags, positional } = parseArgs(argv, { booleans: ['trial'] })
  const [address, ...extra] = positional
  if (address === undefined || extra.length > 0)
    throw new UsageError('take wants one <experiment>/<phase>/<take>')
  const at = parseAddress(address)
  if (at === null) throw new UsageError(`not <experiment>/<phase>/<take>: ${address}`)
  // Kept as a boolean so `--trial <address>` is refused rather than read as its value.
  if (flags['trial'] !== undefined) {
    throw new UsageError(
      '--trial is gone: a sample step in the take’s pipeline.yaml makes it a trial',
    )
  }
  const root = rootOf(cwd)
  const made = scaffoldTake(root, at, { from: asString(flags['from']) })
  const rel = path.relative(cwd, made.dir) || '.'
  console.log(
    `${rel}  created${made.from === null ? '' : ` from ${made.from}, ${made.copied.length} files copied`}`,
  )
}
