import fs from 'node:fs'
import { parseArgs } from '../lib/args.ts'
import { currentDay, discover, requireAtelierDir, resolveRef, type Version } from '../lib/paths.ts'
import { notesFile } from './brief.ts'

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
  const projects = discover(dir)

  const newest = projects[0]
  if (newest === undefined) throw new Error('no projects yet — run `atelier new <project>`')

  // `atelier note "text"` means the round you are working in; a ref only has to
  // be given when it is some other one.
  const [first, ...rest] = positional
  if (first === undefined) throw new Error('usage: atelier note [ref] "what was decided"')

  let version: Version
  let text: string
  const resolved = rest.length > 0 ? resolveRef(projects, first) : null

  if (resolved !== null && resolved.missing === null) {
    version = resolved.version
    text = rest.join(' ')
  } else {
    version = newest.latest
    text = [first, ...rest].join(' ')
  }

  if (text.trim() === '') throw new Error('nothing to note — give the text as one argument')

  const file = notesFile(version)
  fs.appendFileSync(file, `- ${currentDay()}  ${text.trim()}\n`)
  console.log(`\n  noted on ${version.id}\n    ${text.trim()}\n`)
}
