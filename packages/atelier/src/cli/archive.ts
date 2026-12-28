// # `atelier archive`
//
// Puts a whole study in the repository's private archive, as a dated record that is never
// changed. `atelier pick` does the same through `archiveStudy` when the repository names one.

import { UsageError } from '@tiniestfox/kit/errors'
import { git } from '@tiniestfox/kit/git'
import { parseArgs } from '@tiniestfox/kit/args'
import { buildRecord, type Render } from '../archive/build.ts'
import type { StudyRecord } from '../archive/record.ts'
import { openShelf, recordRef, storeRecord, type OpenStore } from '../archive/shelf.ts'
import { CONFIG } from '../lib/hostConfig.ts'
import { DIR, discover, hostRoot, requireAtelierDir, resolveRef, type Study } from '../lib/paths.ts'
import { renderStudy } from './render.ts'

/** What a test stands in for: Cloudflare, and the browser. */
export type Outside = { open?: OpenStore; render?: Render }

/** Archives the study named, settled or not. */
export async function archive(argv: string[], cwd: string, outside: Outside = {}): Promise<void> {
  const { positional } = parseArgs(argv, {})
  const ref = positional[0]
  if (ref === undefined) throw new UsageError('usage: atelier archive <study>')

  const dir = requireAtelierDir(cwd)
  console.log()
  await archiveStudy(dir, studyFrom(discover(dir), ref), outside)
  console.log()
}

/** The study a ref names. One naming a round is refused, since a record is never part of one. */
function studyFrom(studies: Study[], ref: string): Study {
  const found = resolveRef(studies, ref)
  if (found === null) throw new Error(`no study matching "${ref}"`)
  if (ref.replace(`${found.study.month}/`, '') !== found.study.slug) {
    throw new Error(
      `"${ref}" names part of a study, and a record holds all of it — atelier archive ${found.study.id}`,
    )
  }
  return found.study
}

/**
 * Archives one study and says what was stored.
 *
 * The login and the bucket are settled before anything is drawn, so a login that has expired
 * costs a message rather than a minute of rendering.
 */
export async function archiveStudy(
  dir: string,
  study: Study,
  { open, render }: Outside,
): Promise<void> {
  const shelf = openShelf(dir, open)
  await shelf.store.prepare()

  say(`archiving ${study.id} to ${shelf.bucket}`)
  const built = await buildRecord(
    dir,
    study,
    shelf.repository,
    render ?? ((of) => renderStudy(dir, of, say)),
  )
  await storeRecord(shelf, built)

  say(`archived  ${recordRef(built.record)}${built.record.settled ? '' : '  not settled'}`)
  for (const line of missingFrom(built.record)) say(`! ${line}`)
  const note = ignoredConfig(dir)
  if (note !== null) say(note)
}

/** What the record had to leave out, a line each. */
export function missingFrom(record: StudyRecord): string[] {
  return record.rounds.flatMap((round) => [
    ...(round.missing === null
      ? []
      : [`${round.name} has no page, only its source and notes — ${firstLine(round.missing)}`]),
    ...round.designs
      .filter(({ problem }) => problem !== null)
      .map(({ name, problem }) => `${round.name}/${name} has no picture — ${firstLine(problem)}`),
  ])
}

/** One line of progress. */
const say = (line: string): void => console.log(`  ${line}`)

/** The part of a failure worth a line; the rest is in the manifest. */
const firstLine = (text: string | null): string => text?.split('\n')[0] ?? ''

/**
 * A line for a repository whose `.gitignore` hides the config file, or null.
 *
 * The bucket's name is how a teammate's checkout finds the archive, so a file git never
 * carries leaves this one person archiving where nobody else will look.
 */
function ignoredConfig(dir: string): string | null {
  const file = `${DIR}/${CONFIG}`
  // Asked twice, because `-v` also answers for the line that lets a file back in.
  if (git(hostRoot(dir), ['check-ignore', '--', file]) === null) return null
  const said = git(hostRoot(dir), ['check-ignore', '-v', '--', file]) ?? ''
  // `<file>:<line>:<pattern>`, a tab, then the path asked about.
  const [, where, pattern] = /^(.*:\d+):(.*)\t/.exec(said) ?? []
  return (
    `git ignores ${file}, so teammates will not get the archive setting — ` +
    `in ${where ?? '.gitignore'}, replace "${pattern ?? DIR}" with "${DIR}/*" and "!${file}"`
  )
}
