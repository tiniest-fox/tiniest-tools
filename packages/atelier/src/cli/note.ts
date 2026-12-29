import { UsageError } from '@tiniestfox/kit/errors'
import { setHome } from '../lib/inspiration.ts'
import { addNotes, type NotesHome, oneLine } from '../lib/notes.ts'
import { parseArgs } from '@tiniestfox/kit/args'
import {
  discover,
  INSPIRATION,
  requireAtelierDir,
  resolveRef,
  type Study,
  studyNamed,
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

  const named = rest.length > 0 ? homeFor(studies, first) : null
  const home = named ?? homeOf(newest)
  const text = (named === null ? [first, ...rest] : rest).join(' ')
  if (text.trim() === '') throw new Error('nothing to note — give the text as one argument')

  addNotes(home, [{ text }])
  console.log(`\n  noted on ${home.id}\n    ${oneLine(text)}\n`)
}

/** Somewhere a note can go, by the name it is given back under. */
type Home = NotesHome & { id: string }

/** A study's own place for notes: the latest round, or its references while it has no round. */
const homeOf = (study: Study): Home =>
  study.latest ?? { id: `${study.id}/${INSPIRATION}`, ...setHome(study) }

/**
 * What a ref names, or null when it names nothing, which makes it the note's first word.
 *
 * `checkout/inspiration` is that study's references and `checkout/inspiration/3` is one of them,
 * so what the person says about one in chat lands beside what they pinned on it.
 */
function homeFor(studies: Study[], ref: string): Home | null {
  const found = resolveRef(studies, ref)
  if (found !== null && found.missing === null) return found.round ?? homeOf(found.study)

  const [, name, number] = new RegExp(`^(.+)/${INSPIRATION}(?:/(\\d+))?$`).exec(ref) ?? []
  const study = name === undefined ? null : studyNamed(studies, name)
  if (study === null || study.references.length === 0) return null
  const id = `${study.id}/${INSPIRATION}`
  if (number === undefined) return { id, ...setHome(study) }
  const one = study.references.find(({ n }) => n === Number(number))
  if (one === undefined) throw new Error(`${study.id} has no reference ${number}`)
  return { id: `${id}/${number}`, dir: one.dir }
}
