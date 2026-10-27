// # `longhand serve`
//
// `serve` runs the browser in the foreground until it is stopped. One port by default, so a
// bookmark stays good from one run to the next; past it when it is taken, so a second
// checkout's browser still starts beside the first.

import path from 'node:path'
import { asString, parseArgs } from '@tiniestfox/kit/args'
import { UsageError } from '@tiniestfox/kit/errors'
import { listen, portFlagOf } from '@tiniestfox/kit/listen'
import { fields, formatReport } from '@tiniestfox/kit/report'
import { PAGE_DIST } from '../paths.ts'
import { baseOf, rootOf } from '../serve/checkout.ts'
import { createShell } from '../serve/server.ts'

/** The port tried first. */
const PORT = 4720
/** Ports tried past the default, so a second `serve` beside the first still starts. */
const TRIES = 20

/** The command: the browser started over the checkout, and where it is listening. */
export async function serve(argv: string[], cwd: string): Promise<void> {
  const { flags, positional } = parseArgs(argv)
  const [dir, ...extra] = positional
  if (extra.length > 0) throw new UsageError('serve takes one <dir>')
  const root = rootOf(path.resolve(cwd, dir ?? '.'))
  if (root === null) throw new UsageError(`${dir ?? cwd} is not inside a git checkout`)
  const ref = asString(flags['base']) ?? 'main'
  const asked = portFlagOf(flags)
  const { server } = createShell({ root, ref, pageDir: PAGE_DIST })
  const bound = await listen(server, asked ?? PORT, asked === undefined ? TRIES : 0)
  const base = baseOf(root, ref)
  console.log(
    formatReport([
      `longhand  http://127.0.0.1:${bound}/`,
      '',
      ...fields([
        ['checkout', root],
        [
          'diff',
          base === null
            ? `none: HEAD shares no history with ${ref}`
            : `against ${ref} @ ${base.sha.slice(0, 7)}, the merge base`,
        ],
      ]),
      '',
      'redraws the open file as it is saved · ctrl-c stops it',
    ]),
  )
}
