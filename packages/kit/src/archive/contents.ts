// # A folder's files, by their contents
//
// Which files a record keeps, and how a folder is compared with one.

import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

/** Whether a file or folder of this name is left out of a record, wherever it is. */
export type LeftOut = (name: string) => boolean

/**
 * Every file under a folder, by its path inside it, with a hash of its contents.
 *
 * Hashed file by file rather than all at once, so part of the folder can be compared with a
 * record as well as the whole.
 */
export function hashFiles(root: string, leftOut: LeftOut): Record<string, string> {
  const files: Record<string, string> = {}
  for (const file of filesIn(root, '', leftOut).toSorted()) {
    files[file] = createHash('sha256')
      .update(fs.readFileSync(path.join(root, file)))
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
function filesIn(root: string, under: string, leftOut: LeftOut): string[] {
  return fs.readdirSync(path.join(root, under), { withFileTypes: true }).flatMap((entry) => {
    if (leftOut(entry.name)) return []
    const at = under === '' ? entry.name : `${under}/${entry.name}`
    if (entry.isDirectory()) return filesIn(root, at, leftOut)
    if (entry.isSymbolicLink() && !fs.statSync(path.join(root, at)).isFile()) {
      throw new Error(`${at} is a link to a folder, which a record cannot hold — copy it in`)
    }
    return entry.isFile() || entry.isSymbolicLink() ? [at] : []
  })
}
