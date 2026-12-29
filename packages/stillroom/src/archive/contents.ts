// # What goes in a record
//
// Every file of the experiment but the skipped ones and those somebody chose to leave out, and
// whether that is too much.

import fs from 'node:fs'
import path from 'node:path'
import type { Place } from '@tiniestfox/kit/archive/place'
import { formatOf, isText } from '../exhibit/files.ts'
import { FILES } from '../experiment/format.ts'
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

/**
 * Every file a record could hold, by path.
 *
 * A link is refused rather than followed or skipped: following one could send a file from
 * outside the experiment that nobody was shown, and skipping one would lose it without a word.
 */
export function survey(dir: string, under = ''): Found[] {
  const entries = fs.readdirSync(path.join(dir, under), { withFileTypes: true })
  return entries
    .filter((entry) => !isSkipped(entry.name))
    .toSorted((a, b) => (a.name < b.name ? -1 : 1))
    .flatMap((entry) => {
      const at = under === '' ? entry.name : `${under}/${entry.name}`
      if (entry.isSymbolicLink()) {
        throw new Error(
          `${at} is a link, which a record cannot hold — copy the file in, or remove it`,
        )
      }
      if (entry.isDirectory()) return survey(dir, at)
      if (!entry.isFile()) return []
      if (!isRecordable(at)) throw new Error(`${at} has a name a record cannot hold — rename it`)
      const { size, mtimeMs, mode } = fs.statSync(path.join(dir, at))
      return [{ path: at, size, modified: mtimeMs, executable: (mode & 0o100) !== 0 }]
    })
}

/** What a record made now would hold, and what it would go without. */
export type Contents = { files: Found[]; leftOut: { path: string; size: number }[] }

/** The experiment's files, parted by what somebody chose to leave out. */
export function contentsOf(dir: string): Contents {
  const found = survey(dir)
  const { leftOut } = readArchiveState(dir)
  const named = new Set(leftOut.map((one) => one.path))
  return {
    files: found.filter((one) => !named.has(one.path)),
    leftOut: leftOut.flatMap((one) => {
      const here = found.find((file) => file.path === one.path)
      if (here !== undefined) return [{ path: one.path, size: here.size }]
      // Still said of a copy that came without it, or its next record would read as broken.
      return isAbsent(dir, one) ? [{ path: one.path, size: one.size }] : []
    }),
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

/** Remembers files to leave out of every record from now on. */
export function leaveOut(dir: string, files: readonly string[]): void {
  const found = new Map(survey(dir).map((one) => [one.path, one]))
  const state = readArchiveState(dir)
  const leftOut = [...state.leftOut]
  for (const file of files) {
    if (leftOut.some((one) => one.path === file)) continue
    const here = found.get(file)
    if (here === undefined) {
      throw new Error(`there is no ${file} to leave out — name it from the experiment's folder`)
    }
    const needed = neededBecause(dir, file)
    if (needed !== null) throw new Error(`${file} cannot be left out: ${needed}`)
    leftOut.push({ path: file, size: here.size })
  }
  writeArchiveState(dir, { ...state, leftOut })
}

/**
 * Stops leaving files out. Whoever agreed was told these stay here, so their agreement lapses.
 */
export function putBack(dir: string, files: readonly string[]): void {
  const state: ArchiveState = readArchiveState(dir)
  const stray = files.find((file) => !state.leftOut.some((one) => one.path === file))
  if (stray !== undefined) throw new Error(`${stray} is not left out`)
  writeArchiveState(dir, {
    agreed: null,
    leftOut: state.leftOut.filter((one) => !files.includes(one.path)),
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
