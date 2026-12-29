// # Packing a folder into one file
//
// A plain `.tar.gz`, made by the system's own `tar`, so a record can be opened by hand long
// after the tool that wrote it has stopped being able to.

import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import { messageOf } from '../errors.ts'
import { fingerprintOf, hashFiles, type LeftOut } from './contents.ts'

const run = promisify(execFile)

/** Runs `tar`, saying so when it is the thing that failed. */
async function tar(args: string[]): Promise<void> {
  try {
    // Without the variable, macOS adds a `._` file beside every one that has attributes.
    await run('tar', args, { env: { ...process.env, COPYFILE_DISABLE: '1' } })
  } catch (err) {
    throw new Error(`tar failed — ${messageOf(err)}`, { cause: err })
  }
}

/** Packs the named files of a folder into `out`. `scratch` is a folder to work in. */
export async function pack(
  root: string,
  files: string[],
  out: string,
  scratch: string,
): Promise<void> {
  // Listed in a file, since a folder can hold more names than a command line takes. Each
  // starts with `./`, so none can be read as an option.
  const names = path.join(scratch, 'names')
  fs.writeFileSync(names, files.map((file) => `./${file}\0`).join(''))
  await tar(['-czhf', out, '-C', root, '--null', '-T', names])
}

/**
 * Unpacks a record's source into `into`, and checks it holds exactly the files the manifest
 * lists. Anything else is refused: a download cut short, or an archive somebody altered.
 */
export async function unpack(
  packed: string,
  into: string,
  files: Record<string, string>,
  leftOut: LeftOut,
): Promise<void> {
  fs.mkdirSync(into, { recursive: true })
  await tar(['-xzf', packed, '-C', into])
  // Records are packed with links followed, so one in here was not put there by `pack`.
  const links = fs
    .readdirSync(into, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isSymbolicLink())
  if (links.length > 0 || fingerprintOf(hashFiles(into, leftOut)) !== fingerprintOf(files)) {
    throw new Error('its source does not match its manifest, so nothing was restored')
  }
}
