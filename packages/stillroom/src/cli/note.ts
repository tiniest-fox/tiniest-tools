import fs from 'node:fs'
import path from 'node:path'
import { UsageError } from '@tiniestfox/kit/errors'
import { parseAddress } from '../experiment/format.ts'
import { appendNote } from '../experiment/note.ts'
import { rootOf } from '../experiment/place.ts'

export function note(argv: string[], cwd: string): void {
  // Read as given rather than through the flag parser: a markdown note may well open with
  // `- `, which the parser would take for a flag and swallow.
  const [address, text, ...extra] = argv
  if (address === undefined || text === undefined || extra.length > 0) {
    throw new UsageError(
      'note wants one <experiment>/<phase>/<take> and its text, quoted, or - to read it from stdin',
    )
  }
  const at = parseAddress(address)
  if (at === null) throw new UsageError(`not <experiment>/<phase>/<take>: ${address}`)
  // `-` reads the note from stdin, for markdown longer than a shell argument is comfortable.
  const said = text === '-' ? fs.readFileSync(0, 'utf8') : text
  const noted = appendNote(rootOf(cwd), at, said)
  console.log(
    `${path.relative(cwd, noted.file) || '.'}  noted${noted.run === null ? '' : ` after run ${noted.run}`}`,
  )
}
