// # What is kept somewhere else
//
// Which of a study's files would be gone for good if they were deleted here. `atelier prune`
// asks before it removes anything. Every doubt counts as not kept: a refusal costs somebody a
// flag, and a wrong yes costs them the work.

import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { OpenStore } from '@tiniestfox/kit/archive/shelf'
import { messageOf } from '@tiniestfox/kit/errors'
import { git } from '@tiniestfox/kit/git'
import { readUserConfig } from '../lib/hostConfig.ts'
import { hostRoot, type Study, TEMPLATES } from '../lib/paths.ts'
import { isLeftOut } from './contents.ts'
import { recordPrefix, type StudyRecord } from './record.ts'
import { listRecords, openShelf } from './shelf.ts'

/** Files that exist only here, and what the archive said about them. */
export type OnlyHere = {
  /** Relative to the repository's root. Empty when everything is kept elsewhere. */
  files: string[]
  /** Whether there was an archive to ask, and why it could not be read when it could not. */
  archive: 'none' | 'read' | { unread: string }
}

/**
 * The files under `targets` whose contents are in neither git nor the archive.
 *
 * Git is asked first, and the archive only about what git lacks, so a repository that commits
 * its studies never waits on the network. An archive that cannot be read holds nothing as far
 * as this is concerned.
 */
export async function onlyHere(
  dir: string,
  study: Study,
  targets: string[],
  open?: OpenStore,
): Promise<OnlyHere> {
  const root = hostRoot(dir)
  const loose = (): string[] => {
    const inGit = committed(root, targets)
    return targets
      .flatMap(filesUnder)
      .filter((file) => isWork(study, file) && !isShipped(dir, file))
      .filter((file) => !inGit.has(slashed(path.relative(root, file))))
  }
  const named = (files: string[]): string[] => files.map((file) => path.relative(root, file))

  if (loose().length === 0) return { files: [], archive: 'none' }

  let records: StudyRecord[] | null
  try {
    records = await wholeRecords(dir, study, open)
  } catch (err) {
    return { files: named(loose()), archive: { unread: messageOf(err) } }
  }
  if (records === null) return { files: named(loose()), archive: 'none' }

  // Read again, since the network takes long enough for somebody to save a design meanwhile.
  const archived = new Set(
    records.flatMap(({ files }) => Object.entries(files).map(([at, hash]) => `${hash} ${at}`)),
  )
  const files = loose().filter(
    (file) => !archived.has(`${hashOf(file)} ${slashed(path.relative(study.dir, file))}`),
  )
  return { files: named(files), archive: 'read' }
}

/** Every file at or under a path. A link is one file, since deleting it follows nothing. */
function filesUnder(target: string): string[] {
  if (!fs.lstatSync(target).isDirectory()) return [target]
  return fs.readdirSync(target).flatMap((name) => filesUnder(path.join(target, name)))
}

/** Whether a file is somebody's work, and not a picture that can be taken again. */
const isWork = (study: Study, file: string): boolean =>
  !path.relative(study.dir, file).split(path.sep).some(isLeftOut)

/** A path as git and a record write one, on every platform. */
const slashed = (file: string): string => file.split(path.sep).join('/')

/** A file's contents as a record hashes them, or null for one a record could not hold. */
function hashOf(file: string): string | null {
  if (fs.statSync(file, { throwIfNoEntry: false })?.isFile() !== true) return null
  return createHash('sha256').update(fs.readFileSync(file)).digest('hex')
}

/**
 * The files under `targets` whose contents are in the last commit, relative to `root`.
 *
 * Asked as "which are committed" rather than "which have changed": `git status` leaves out
 * ignored files, so a study git never held looked as safe there as one it did.
 */
function committed(root: string, targets: string[]): Set<string> {
  // Literal, so a `[` in a name is not a pattern.
  const ask = (args: string[]): string[] | null => {
    const said = git(root, ['--literal-pathspecs', ...args, '--', ...targets])
    return said === null ? null : said.split('\0').filter((entry) => entry !== '')
  }
  const tracked = ask(['ls-files', '-v', '-z'])
  // Fails before the first commit, when nothing is in git yet.
  const changed = ask(['diff', '--name-only', '--relative', '--no-ext-diff', '-z', 'HEAD'])
  if (tracked === null || changed === null) return new Set()

  // `H` is an ordinary tracked file. Any other letter includes the ones git was told to stop
  // checking for changes, whose edits `git diff` would not mention.
  const edited = new Set(changed)
  const held = tracked.filter((entry) => entry.startsWith('H ')).map((entry) => entry.slice(2))
  return new Set(held.filter((file) => !edited.has(file)))
}

/** Whether this is a shipped example as shipped, which the next command writes again. */
function isShipped(dir: string, file: string): boolean {
  const original = path.join(TEMPLATES, 'examples', path.relative(dir, file))
  const hash = hashOf(original)
  return hash !== null && hash === hashOf(file)
}

/**
 * This study's records whose source is still there, or null when no archive is named.
 *
 * The manifest alone proves nothing can be restored: somebody may have removed the rest of a
 * record by hand, and the source is the part that brings the files back.
 */
async function wholeRecords(
  dir: string,
  study: Study,
  open?: OpenStore,
): Promise<StudyRecord[] | null> {
  if (readUserConfig(dir).archive === null) return null
  const shelf = openShelf(dir, open)
  const { records, keys } = await listRecords(shelf, study)
  const present = new Set(keys)
  return records.filter((record) =>
    present.has(`${recordPrefix(shelf.prefix, record)}${record.source}`),
  )
}
