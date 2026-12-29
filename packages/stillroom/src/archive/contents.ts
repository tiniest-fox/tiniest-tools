// # What goes in a record
//
// Every file of the experiment but the skipped ones and those somebody chose to leave out, and
// whether that is too much.

import fs from 'node:fs'
import path from 'node:path'
import { isInside } from '@tiniestfox/kit/archive/manifest'
import type { Place } from '@tiniestfox/kit/archive/place'
import { formatOf, isText } from '../exhibit/files.ts'
import { FILES } from '../experiment/format.ts'
import { hashFile } from '../experiment/hash.ts'
import {
  type ArchiveState,
  isAbsent,
  readArchiveState,
  writeArchiveState,
} from '../experiment/leftout.ts'
import { isRecordable, isSkipped } from './record.ts'

// ## Looking

/** One file of the experiment as it was found. */
export type Found = {
  /** Its path in the experiment. */
  path: string
  size: number
  modified: number
  executable: boolean
}

/** Every file and link that is not skipped, by path. */
function entriesIn(dir: string, under = ''): { at: string; isLink: boolean }[] {
  const entries = fs.readdirSync(path.join(dir, under), { withFileTypes: true })
  return entries
    .filter((entry) => !isSkipped(entry.name))
    .toSorted((a, b) => (a.name < b.name ? -1 : 1))
    .flatMap((entry) => {
      const at = under === '' ? entry.name : `${under}/${entry.name}`
      if (entry.isDirectory()) return entriesIn(dir, at)
      const isLink = entry.isSymbolicLink()
      return isLink || entry.isFile() ? [{ at, isLink }] : []
    })
}

/**
 * Every file a record could hold, by path.
 *
 * A link is refused rather than followed or skipped: following one could send a file from
 * outside the experiment that nobody was shown, and skipping one would lose it without a word.
 */
export const survey = (dir: string): Found[] =>
  entriesIn(dir).map(({ at, isLink }) => {
    if (isLink) {
      throw new Error(
        `${at} is a link, which a record cannot hold — copy the file in, or remove it`,
      )
    }
    if (!isRecordable(at)) throw new Error(`${at} has a name a record cannot hold — rename it`)
    const { size, mtimeMs, mode } = fs.statSync(path.join(dir, at))
    return { path: at, size, modified: mtimeMs, executable: (mode & 0o100) !== 0 }
  })

/** What a record made now would hold, and what it would go without. */
export type Contents = { files: Found[]; leftOut: { path: string; size: number }[] }

/**
 * The experiment's files, parted by what somebody chose to leave out: the files they named, and
 * any other holding the same contents, since a take is copied forward and files are renamed.
 */
export function contentsOf(dir: string): Contents {
  const found = survey(dir)
  const { leftOut, held } = readArchiveState(dir)
  const named = new Set(leftOut.map((one) => one.path))
  const lost = leftOut.find(
    (one) =>
      one.hash === undefined &&
      one.absent === undefined &&
      !found.some((file) => file.path === one.path),
  )
  if (lost !== undefined) {
    throw new Error(
      `${lost.path} was left out and is gone, and nothing says what it held, so another file could be sent holding the same — put it back where it was, or drop it with --put-back ${lost.path}`,
    )
  }
  // As they are now, too: a file may have changed since anything was remembered.
  const now = found.filter((one) => named.has(one.path)).map((one) => contentsAt(dir, one.path))
  const same = found.filter((one) => !named.has(one.path) && isHeld(dir, one, [...held, ...now]))
  const stuck = same.flatMap((one) => {
    const needed = neededBecause(dir, one.path)
    return needed === null ? [] : [`${one.path}, which cannot be left out: ${needed}`]
  })
  if (stuck.length > 0) {
    throw new Error(
      `nothing was archived, because what was left out is also in:\n    ${stuck.join('\n    ')}\n  Take it out of there, or let those contents go with --put-back <path>`,
    )
  }
  return {
    files: found.filter((one) => !named.has(one.path) && !same.includes(one)),
    leftOut: [
      ...leftOut.flatMap((one) => {
        const here = found.find((file) => file.path === one.path)
        if (here !== undefined) return [{ path: one.path, size: here.size }]
        // Still said of a copy that came without it, or its next record would read as broken.
        return isAbsent(dir, one) ? [{ path: one.path, size: one.size }] : []
      }),
      ...same.map(({ path: file, size }) => ({ path: file, size })),
    ],
  }
}

/** How many bytes some files come to. */
export const totalOf = (files: readonly { size: number }[]): number =>
  files.reduce((sum, { size }) => sum + size, 0)

// ## Leaving a file out

/** Files stillroom reads by name, at the experiment's root, in a stage and in a take. */
const READ_BY_NAME: readonly ReadonlySet<string>[] = [
  new Set([FILES.experiment, FILES.aim, FILES.glossary, FILES.results]),
  new Set([FILES.stage]),
  new Set([
    FILES.take,
    FILES.pipeline,
    FILES.notes,
    FILES.lenses,
    FILES.files,
    FILES.gold,
    FILES.overview,
  ]),
]

/** Why a file has to be in every record, or null when one can go without it. */
export function neededBecause(dir: string, file: string): string | null {
  const parts = file.split('/')
  const name = parts.at(-1) ?? ''
  if (READ_BY_NAME[parts.length - 1]?.has(name) === true) return 'the page is drawn from it'
  const [, , folder] = parts
  if (parts.length <= 2 || folder === FILES.exhibits || folder === FILES.inputs) return null
  if (folder === FILES.runs && parts.length === 5) {
    return name === FILES.stdout || name === FILES.stderr ? null : 'it says how a run went'
  }
  // Code is small, and a take without its code cannot be checked. A table or a binary file
  // kept beside the code is data.
  return formatOf(file) === null && isText(path.join(dir, file)) ? 'it is the take’s code' : null
}

/** What a file holds, or null when there is no file of its own there. */
function contentsAt(dir: string, file: string): { hash: string; size: number } | null {
  const full = path.join(dir, file)
  const stat = fs.lstatSync(full, { throwIfNoEntry: false })
  return stat?.isFile() === true ? { hash: hashFile(full), size: stat.size } : null
}

/**
 * Whether a file holds one of these contents. Only one of the same size is read. An empty file
 * never does: every empty log would match it, and there is nothing in one to keep here.
 */
function isHeld(
  dir: string,
  { path: file, size }: { path: string; size: number },
  held: readonly ({ hash: string; size: number } | null)[],
): boolean {
  const alike = held.filter((one) => one?.size === size && size > 0)
  if (alike.length === 0) return false
  const here = contentsAt(dir, file)
  return alike.some((one) => one?.hash === here?.hash)
}

/**
 * Remembers what each left-out file holds now, `also` as left out beside them, and by its own
 * path every other file holding the same that can be left out.
 *
 * Asked before and after stillroom changes or copies anything, and before archiving can refuse:
 * a file is known by its contents only until it is edited, and by its path from here on. So it
 * throws over nothing it finds; a link or a file that has to be sent is archiving's to refuse.
 */
export function rememberLeftOut(dir: string, also: readonly string[] = []): void {
  const state = readArchiveState(dir)
  const known = new Map(state.leftOut.map((one) => [one.path, one]))
  for (const file of also) if (!known.has(file)) known.set(file, { path: file, size: 0 })
  if (known.size + state.held.length === 0) return
  const held = [...state.held]
  for (const [file, one] of known) {
    const here = contentsAt(dir, file)
    if (here === null) continue
    if (here.size > 0 && !held.some(({ hash }) => hash === here.hash)) held.push(here)
    known.set(file, Object.assign({}, one, here))
  }
  for (const { at, isLink } of entriesIn(dir)) {
    if (isLink || known.has(at)) continue
    const { size } = fs.statSync(path.join(dir, at))
    if (!isHeld(dir, { path: at, size }, held) || neededBecause(dir, at) !== null) continue
    known.set(at, { path: at, size, hash: hashFile(path.join(dir, at)) })
  }
  const now: ArchiveState = { ...state, leftOut: [...known.values()], held }
  if (JSON.stringify(now) !== JSON.stringify(state)) writeArchiveState(dir, now)
}

/** Remembers files to leave out of every record from now on. */
export function leaveOut(dir: string, files: readonly string[]): void {
  const found = new Set(survey(dir).map((one) => one.path))
  const { leftOut } = readArchiveState(dir)
  for (const file of files) {
    if (leftOut.some((one) => one.path === file)) continue
    if (!found.has(file)) {
      throw new Error(`there is no ${file} to leave out — name it from the experiment's folder`)
    }
    const needed = neededBecause(dir, file)
    if (needed !== null) throw new Error(`${file} cannot be left out: ${needed}`)
  }
  rememberLeftOut(dir, files)
}

/**
 * Stops leaving files out, and every other file holding the same: one left behind would hold
 * those contents here still. Whoever agreed was told they stay, so their agreement lapses.
 */
export function putBack(dir: string, files: readonly string[]): void {
  rememberLeftOut(dir)
  const { leftOut, held } = readArchiveState(dir)
  const freed = new Set<string>()
  for (const file of files) {
    const known = leftOut.find((one) => one.path === file)
    // A file that is gone is let go by what it last held, which may be somewhere else now.
    const hash = (isInside(file) ? contentsAt(dir, file)?.hash : undefined) ?? known?.hash
    const isOne = held.some((one) => one.hash === hash)
    if (known === undefined && !isOne) throw new Error(`${file} is not left out`)
    if (hash !== undefined && isOne) freed.add(hash)
  }
  writeArchiveState(dir, {
    agreed: null,
    leftOut: leftOut.filter(
      (one) => !files.includes(one.path) && (one.hash === undefined || !freed.has(one.hash)),
    ),
    held: held.filter((one) => !freed.has(one.hash)),
  })
}

// ## Too much

/** The largest file GitHub takes in a push. */
const PUSHED_MOST = 100 * (1 << 20)

/** Why the record is too large, with the files to choose from, largest first. */
export type TooMuch = { why: string; files: Found[]; stuck: Found[] }

/** Megabytes to one place, as a person compares them with a limit. */
const mb = (bytes: number): string => `${(bytes / (1 << 20)).toFixed(1)} MB`

/** What has to be left out before this can be archived, or null when it fits. */
export function tooMuch(
  dir: string,
  { files }: Contents,
  { place, limit }: { place: Place; limit: number },
): TooMuch | null {
  const largest = files.toSorted((a, b) => b.size - a.size)
  const part = (some: Found[]): Pick<TooMuch, 'files' | 'stuck'> => ({
    files: some.filter((one) => neededBecause(dir, one.path) === null),
    stuck: some.filter((one) => neededBecause(dir, one.path) !== null),
  })
  const huge = largest.filter(({ size }) => place.in === 'refs' && size > PUSHED_MOST)
  if (huge.length > 0) {
    return { why: `a pushed file can be ${mb(PUSHED_MOST)} at most`, ...part(huge) }
  }
  const total = totalOf(files)
  if (total <= limit) return null
  const { files: choices } = part(largest)
  return {
    why: `this record would hold ${mb(total)}, and the limit is ${mb(limit)}`,
    files: choices.slice(0, 10),
    stuck: [],
  }
}
