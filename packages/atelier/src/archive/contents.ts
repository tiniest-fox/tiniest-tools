// # A study's files, as a record keeps them
//
// Which files count, how they are compared, and packing them into one archive and back.

import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import { messageOf } from '@tiniestfox/kit/errors'

const run = promisify(execFile)

/** What is left out: pictures `atelier shot` takes again on demand, and the desktop's litter. */
export const LEFT_OUT = new Set(['.shots', '.DS_Store'])

/**
 * Every file of a study, by its path inside it, with a hash of its contents.
 *
 * Hashed file by file rather than all at once, so a round or a single design can be compared
 * with a record as well as the whole study.
 */
export function hashFiles(studyDir: string): Record<string, string> {
  const files: Record<string, string> = {}
  for (const file of filesIn(studyDir, '').toSorted()) {
    files[file] = createHash('sha256')
      .update(fs.readFileSync(path.join(studyDir, file)))
      .digest('hex')
  }
  return files
}

/** One hash for a set of files: the same for the same paths holding the same bytes. */
export function fingerprintOf(files: Record<string, string>): string {
  const lines = Object.keys(files)
    .toSorted()
    .map((file) => JSON.stringify([file, files[file]]))
  return createHash('sha256').update(lines.join('\n')).digest('hex')
}

/**
 * Paths under a folder, with `/` between their parts on every platform.
 *
 * A link to a file is followed. A link to a folder stops the walk: it could lead anywhere,
 * itself included, and leaving it out would lose something without a word.
 */
function filesIn(root: string, under: string): string[] {
  return fs.readdirSync(path.join(root, under), { withFileTypes: true }).flatMap((entry) => {
    if (LEFT_OUT.has(entry.name)) return []
    const at = under === '' ? entry.name : `${under}/${entry.name}`
    if (entry.isDirectory()) return filesIn(root, at)
    if (entry.isSymbolicLink() && !fs.statSync(path.join(root, at)).isFile()) {
      throw new Error(`${at} is a link to a folder, which a record cannot hold — copy it in`)
    }
    return entry.isFile() || entry.isSymbolicLink() ? [at] : []
  })
}

// ## Packing
//
// A plain `.tar.gz`, made by the system's own `tar`, so a record can be opened by hand long
// after atelier has stopped being able to.

/** Runs `tar`, saying so when it is the thing that failed. */
async function tar(args: string[]): Promise<void> {
  try {
    // Without the variable, macOS adds a `._` file beside every one that has attributes.
    await run('tar', args, { env: { ...process.env, COPYFILE_DISABLE: '1' } })
  } catch (err) {
    throw new Error(`tar failed — ${messageOf(err)}`, { cause: err })
  }
}

/** Packs the named files of a study into `out`. `scratch` is a folder to work in. */
export async function pack(
  studyDir: string,
  files: string[],
  out: string,
  scratch: string,
): Promise<void> {
  // Listed in a file, since a study can hold more names than a command line takes. Each
  // starts with `./`, so none can be read as an option.
  const names = path.join(scratch, 'names')
  fs.writeFileSync(names, files.map((file) => `./${file}\0`).join(''))
  await tar(['-czhf', out, '-C', studyDir, '--null', '-T', names])
}

/**
 * Unpacks a record's source into `into`, and checks it holds exactly the files the manifest
 * lists. Anything else is refused: a download cut short, or an archive somebody altered.
 */
export async function unpack(
  packed: string,
  into: string,
  files: Record<string, string>,
): Promise<void> {
  fs.mkdirSync(into, { recursive: true })
  await tar(['-xzf', packed, '-C', into])
  // Records are packed with links followed, so one in here was not put there by atelier.
  const links = fs
    .readdirSync(into, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isSymbolicLink())
  if (links.length > 0 || fingerprintOf(hashFiles(into)) !== fingerprintOf(files)) {
    throw new Error('its source does not match its manifest, so nothing was restored')
  }
}
