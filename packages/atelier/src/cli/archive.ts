// # `atelier archive`
//
// Puts a whole study in the archive the repository names, as a dated record that is never
// changed. `atelier pick` does the same through `archiveStudy`. Two flags act on the archive
// as a whole instead: one agrees to a remote, and one brings records from another place.

import { type Copied, copyRecords, interrupted } from '@tiniestfox/kit/archive/copy'
import { addressProblem } from '@tiniestfox/kit/archive/git-address'
import { isBucketName } from '@tiniestfox/kit/archive/place'
import type { OpenStore } from '@tiniestfox/kit/archive/shelf'
import { asBoolean, asString, type Flags, parseArgs } from '@tiniestfox/kit/args'
import { UsageError } from '@tiniestfox/kit/errors'
import { git } from '@tiniestfox/kit/git'
import { buildRecord, type Render } from '../archive/build.ts'
import type { StudyRecord } from '../archive/record.ts'
import {
  openPlace,
  openShelf,
  recordRef,
  storeRecord,
  remoteOf,
  STUDIES,
} from '../archive/shelf.ts'
import { type ArchiveConfig, CONFIG, readUserConfig, rememberConfirmed } from '../lib/hostConfig.ts'
import { DIR, discover, hostRoot, requireAtelierDir, resolveRef, type Study } from '../lib/paths.ts'
import { renderStudy } from './render.ts'

/** What a test stands in for: Cloudflare, and the browser. */
export type Outside = { open?: OpenStore; render?: Render }

const USAGE = `usage: atelier archive <study>
       atelier archive --confirm
       atelier archive --copy-from local
       atelier archive --copy-from refs [--remote <git URL>]
       atelier archive --copy-from r2 --bucket <name> [--account <id>]`

/** Archives the study named, settled or not, or does what a flag asks of the whole archive. */
export async function archive(argv: string[], cwd: string, outside: Outside = {}): Promise<void> {
  const { flags, positional } = parseArgs(argv, { booleans: ['confirm'] })
  const ref = positional[0]
  const confirming = asBoolean(flags['confirm'])
  const copying = flags['copy-from'] !== undefined
  // One thing at a time, so a flag that would be ignored is never taken for one that worked.
  const asked = [ref !== undefined, confirming, copying].filter(Boolean).length
  const loose = ['remote', 'bucket', 'account'].some((key) => flags[key] !== undefined)
  if (asked !== 1 || (loose && !copying)) throw new UsageError(USAGE)

  const dir = requireAtelierDir(cwd)
  console.log()
  if (confirming) confirm(dir)
  else if (copying) await copyFrom(dir, sourceFrom(flags), outside)
  else await archiveStudy(dir, studyFrom(discover(dir), ref ?? ''), outside)
  console.log()
}

// ## Agreeing to a remote

/** Says who will be able to read the studies, and writes down that somebody agreed to it. */
function confirm(dir: string): void {
  const { archive: config } = readUserConfig(dir)
  if (config?.in !== 'refs') {
    throw new Error('only an archive on pushed refs ({ "in": "refs" }) needs confirming')
  }
  const { repository, astray } = remoteOf(hostRoot(dir), config.remote)
  if (astray !== null) throw new Error(astray)
  say(`Studies archived here are pushed to ${repository}.`)
  say('Anyone who can read that repository can read every study archived there: every round,')
  say('its notes and its source. They are on hidden refs, which hides them from branches and')
  say('pull requests and from nobody who looks. A push is hard to take back.')
  console.log()
  if (config.confirmed === repository) {
    say('Confirmed already.')
    return
  }
  rememberConfirmed(dir, repository)
  say(`Confirmed in ${DIR}/${CONFIG}. Commit it, and every checkout with it can archive.`)
  const note = ignoredConfig(dir)
  if (note !== null) say(note)
}

// ## Bringing records from another place

/** The place `--copy-from` names, with the flags that say which one. */
function sourceFrom(flags: Flags): ArchiveConfig {
  const from = asString(flags['copy-from'])
  const [remote, bucket, account] = ['remote', 'bucket', 'account'].map((key) => {
    const value = asString(flags[key])
    if (flags[key] !== undefined && (value === undefined || value === '')) {
      throw new UsageError(`--${key} needs a value\n${USAGE}`)
    }
    return value ?? null
  })
  const isBare = bucket === null && account === null
  if (from === 'local' && isBare && remote === null) return { in: 'local' }
  if (from === 'refs' && isBare) {
    const problem = typeof remote === 'string' ? addressProblem(remote) : null
    if (problem !== null) throw new UsageError(`--remote ${problem}`)
    return { in: 'refs', remote: remote ?? null, confirmed: null }
  }
  if (from === 'r2' && remote === null && typeof bucket === 'string') {
    if (!isBucketName(bucket)) throw new UsageError(`"${bucket}" is not a bucket name`)
    return { in: 'r2', bucket, account: account ?? null }
  }
  throw new UsageError(USAGE)
}

/** Copies the repository's records from another place into the one it names now. */
async function copyFrom(dir: string, source: ArchiveConfig, { open }: Outside): Promise<void> {
  const to = openShelf(dir, open)
  const from = openPlace(dir, source, open, '--account')
  if (from.place === to.place && from.prefix === to.prefix) {
    throw new Error(
      `${to.place} is where this repository archives now, so there is nothing to copy`,
    )
  }
  say(`copying records from ${from.place} to ${to.place}`)
  // Before anything else, so a remote nobody confirmed is refused as that.
  await to.store.prepare()
  let done: Copied
  try {
    done = await copyRecords(from, to, STUDIES, say)
  } catch (err) {
    throw interrupted(err)
  }
  const { copied, skipped, failed } = done
  say(`${copied.length} copied, ${skipped.length} already there; the originals are untouched`)
  if (failed.length > 0) {
    const each = failed.map(({ ref, why }) => `\n    ${ref} — ${why}`).join('')
    throw new Error(`${failed.length} could not be copied:${each}`)
  }
}

// ## Archiving a study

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
 * Whatever the place could refuse is settled before anything is drawn, so a login that has
 * expired costs a message rather than a minute of rendering.
 */
export async function archiveStudy(
  dir: string,
  study: Study,
  { open, render }: Outside,
): Promise<void> {
  const shelf = openShelf(dir, open)
  await shelf.store.prepare()

  say(`archiving ${study.id} to ${shelf.place}`)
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
 * The file is how a teammate's checkout finds the archive, so a file git never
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
