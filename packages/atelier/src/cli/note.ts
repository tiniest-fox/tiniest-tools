import fs from 'node:fs'
import { UsageError } from '@tiniestfox/kit/errors'
import { oneLine } from '../lib/notes.ts'
import { parseArgs } from '@tiniestfox/kit/args'
import {
  currentDay,
  discover,
  notesFile,
  requireAtelierDir,
  resolveRef,
  type Round,
} from '../lib/paths.ts'

/**
 * Writes down what was said about a round.
 *
 * Compaction destroys the argument, not the code. The `.tsx` files survive a
 * context clear intact; what does not survive is which direction the user liked,
 * what they rejected and why, and what "make it quieter" turned out to mean. Any
 * of that is a line here, and `atelier brief` reads it back for about fifty
 * tokens.
 *
 * Deliberately append-only and deliberately plain text: a note is a record of
 * something that was true when it was written, and editing it later would make
 * it the same kind of unreliable as remembering it.
 */
export function note(argv: string[], cwd: string): void {
  const { positional } = parseArgs(argv, {})
  const dir = requireAtelierDir(cwd)
  const studies = discover(dir)

  const newest = studies[0]
  if (newest === undefined) throw new Error('no studies yet — run `atelier new <study>`')

  // `atelier note "text"` means the round you are working in; a ref only has to
  // be given when it is some other one.
  const [first, ...rest] = positional
  if (first === undefined) throw new UsageError('usage: atelier note [ref] "what was decided"')

  let round: Round
  let text: string
  const resolved = rest.length > 0 ? resolveRef(studies, first) : null

  if (resolved !== null && resolved.missing === null) {
    round = resolved.round
    text = rest.join(' ')
  } else {
    round = newest.latest
    text = [first, ...rest].join(' ')
  }

  if (text.trim() === '') throw new Error('nothing to note — give the text as one argument')

  const file = notesFile(round)
  fs.appendFileSync(file, `- ${currentDay()}  ${oneLine(text)}\n`)
  console.log(`\n  noted on ${round.id}\n    ${oneLine(text)}\n`)
}
