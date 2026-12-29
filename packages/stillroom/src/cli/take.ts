import { asString, parseArgs } from '@tiniestfox/kit/args'
import { UsageError } from '@tiniestfox/kit/errors'
import path from 'node:path'
import { rememberLeftOut } from '../archive/contents.ts'
import { parseAddress } from '../experiment/format.ts'
import { readArchiveState } from '../experiment/leftout.ts'
import { experimentsDir, rootOf } from '../experiment/place.ts'
import { scaffoldTake } from '../experiment/take.ts'

export function take(argv: string[], cwd: string): void {
  const { flags, positional } = parseArgs(argv, { booleans: ['trial'] })
  const [address, ...extra] = positional
  if (address === undefined || extra.length > 0)
    throw new UsageError('take wants one <experiment>/<stage>/<take>')
  const at = parseAddress(address)
  if (at === null) throw new UsageError(`not <experiment>/<stage>/<take>: ${address}`)
  // Kept as a boolean so `--trial <address>` is refused rather than read as its value.
  if (flags['trial'] !== undefined) {
    throw new UsageError('--trial is chosen each time a take runs: `stillroom run <take> --trial`')
  }
  const root = rootOf(cwd)
  const home = path.join(experimentsDir(root), at.experiment)
  // First, so a source that was itself renamed or copied is known by the path it is copied from.
  rememberLeftOut(home)
  const made = scaffoldTake(root, at, { from: asString(flags['from']) })
  const { leftOut } = readArchiveState(home)
  // By path as well as by contents, since the agent's next move is to edit the copy.
  rememberLeftOut(
    home,
    made.copied
      .filter((file) => leftOut.some((one) => one.path === `${made.from ?? ''}/${file}`))
      .map((file) => `${at.stage}/${at.take}/${file}`),
  )
  const rel = path.relative(cwd, made.dir) || '.'
  console.log(
    `${rel}  created${made.from === null ? '' : ` from ${made.from}, ${made.copied.length} files copied`}`,
  )
}
