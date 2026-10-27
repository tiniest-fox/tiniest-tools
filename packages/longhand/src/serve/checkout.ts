// # The checkout
//
// The checkout, read fresh on every call: its files, the base diff mode measures from, what
// changed since it, and a file's text on either side. Nothing is kept between calls, so a
// commit, a checkout or a new file shows on the next request with nothing to invalidate.

import fs from 'node:fs'
import path from 'node:path'
import { changedFiles, fileAt, mergeBase, resolveCommit } from '@tiniestfox/kit/diff'
import { git } from '@tiniestfox/kit/git'
import type { Base, Changed, Tree } from './wire.ts'

/** The largest file drawn: a bigger one is a lockfile or a fixture nobody reads as a document. */
const MAX_BYTES = 2 * 1024 * 1024

/** A file the server will not draw, and why, with the status the page is answered with. */
export class Unreadable extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/** The top of the work tree holding `dir`, or null outside one. */
export function rootOf(dir: string): string | null {
  return git(dir, ['rev-parse', '--show-toplevel'])
}

/**
 * Every file in the working tree that git does not ignore: tracked ones still on disk, and
 * untracked ones. A tracked file deleted on disk is a change, not a file.
 */
export function filesIn(root: string): string[] {
  const listed = git(root, [
    '-c',
    'core.quotepath=false',
    'ls-files',
    '-z',
    '--cached',
    '--others',
    '--exclude-standard',
    '--deduplicate',
  ])
  if (listed === null) return []
  const files = listed.split('\0').filter((f) => f !== '' && isFile(root, f))
  return [...new Set(files)].toSorted()
}

/** Whether `file` is a regular file under `root`; a path that cannot be read is not one. */
const isFile = (root: string, file: string): boolean => {
  try {
    return fs.statSync(path.join(root, file)).isFile()
  } catch {
    return false
  }
}

/** The merge base of `HEAD` with `ref`, or null when they share none or `ref` is not a commit. */
export function baseOf(root: string, ref: string): Base | null {
  try {
    return { ref, sha: mergeBase(root, resolveCommit(root, ref), 'HEAD') }
  } catch {
    return null
  }
}

/** The checkout as the page lists it: its files, its base, and what changed since that base. */
export function treeOf(root: string, ref: string): Tree {
  const base = baseOf(root, ref)
  const changed: Changed[] = base === null ? [] : changedFiles(root, base.sha)
  return { name: path.basename(root), files: filesIn(root), base, changed }
}

/** A file's text in the working tree, or null when it is not there. */
export function workingText(root: string, file: string): string | null {
  const full = path.join(root, file)
  if (!isFile(root, file)) return null
  if (fs.statSync(full).size > MAX_BYTES)
    throw new Unreadable(413, `${file} is over ${MAX_BYTES / 1024 / 1024} MB, too large to draw`)
  const bytes = fs.readFileSync(full)
  if (bytes.includes(0)) throw new Unreadable(415, `${file} is not text`)
  return bytes.toString('utf8')
}

/** A file's text at the base, or null when the base has no text file there. */
export function baseText(root: string, base: Base, file: string): string | null {
  const text = fileAt(root, base.sha, file)
  if (text !== null && text.length > MAX_BYTES)
    throw new Unreadable(413, `${file} was too large to draw at ${base.ref}`)
  return text
}
