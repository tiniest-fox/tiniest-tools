// # The archive, for experiments
//
// The kit's archive, told what an experiment's record is and who has agreed to what. Every
// caller goes through this: the commands, and the index `open` serves.

import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { Place } from '@tiniestfox/kit/archive/place'
import { type ArchivingTool, type Built, stampOf, takenAt } from '@tiniestfox/kit/archive/record'
import { remoteOf } from '@tiniestfox/kit/archive/remote'
import {
  type Destined,
  listRecords as listAny,
  type Listing,
  openPlace,
  type OpenStore,
  readPart,
  type Shelf,
  storeRecord as storeAny,
} from '@tiniestfox/kit/archive/shelf'
import { eachOf } from '@tiniestfox/kit/archive/store'
import { FILES } from '../experiment/format.ts'
import { latestRun, readArchiveState, writeArchiveState } from '../experiment/leftout.ts'
import { ensureIgnored, experimentsDir } from '../experiment/place.ts'
import { type ArchiveConfig, CONFIG_PATH, readConfig } from './config.ts'
import {
  type ExperimentRecord,
  experimentPrefix,
  EXPERIMENTS,
  partFor,
  recordRef,
} from './record.ts'

/** What stillroom's archive is called. The name is in every ref it has written. */
const STILLROOM: ArchivingTool = {
  name: 'stillroom',
  config: CONFIG_PATH,
  core: partFor(FILES.experiment),
}

// ## Agreeing
//
// An experiment can hold production rows, so a person agrees to each one, and to the place it
// goes. What they agreed to is kept in the experiment's folder by both names.

/** A destination, as it is agreed to and said. */
const nameOf = (to: Destined): string =>
  to.in === 'refs'
    ? `refs on ${to.repository}`
    : `the R2 bucket ${to.bucket} in Cloudflare account ${to.account ?? '(unnamed)'}`

/** Where an experiment's records would go from here, or null for a place that never leaves it. */
export function destinationOf(root: string, place: Place): string | null {
  if (place.in === 'local') return null
  if (place.in === 'r2') return nameOf(place)
  const { repository, astray } = remoteOf(root, place.remote, STILLROOM.config)
  if (astray !== null) throw new Error(astray)
  return nameOf({ in: 'refs', repository })
}

/** Who will be able to read a record there, in a sentence. */
export const readersOf = (place: Place, destination: string): string =>
  place.in === 'r2'
    ? `Anyone with access to that Cloudflare account can read every file of it.`
    : `Anyone who can read ${destination.replace(/^refs on /, '')} can read every file of it, and if that is public, anyone at all.`

/** Whether a person has agreed to this experiment, by this name, going to this destination. */
export function isAgreed(dir: string, name: string, destination: string): boolean {
  const { agreed } = readArchiveState(dir)
  return agreed?.experiment === name && agreed.destination === destination
}

/** Writes down that somebody agreed. */
export function agree(dir: string, name: string, destination: string, by: string): void {
  const agreed = { experiment: name, destination, at: new Date().toISOString(), by }
  writeArchiveState(dir, { ...readArchiveState(dir), agreed })
}

/** What archiving something nobody has agreed to is refused with. */
export const unconfirmed = (name: string, destination: string): string =>
  `nothing was sent, because nobody has agreed to ${name} going to ${destination}. ` +
  `If a person wants that, they run:  stillroom archive ${name} --confirm`

// ## Opening it

/** The repository's archive setting, refused when it names no place. */
export function placeOf(root: string): { place: Place; limit: number } {
  const { place, limit }: ArchiveConfig = readConfig(root)
  if (place === null) {
    throw new Error(
      `this repository names no archive — add one to ${CONFIG_PATH}: { "archive": { "in": "refs" } } to push to its own remote, { "in": "local" } to keep records in this clone, or { "bucket": "<name>", "account": "<id>" } for a private R2 bucket`,
    )
  }
  return { place, limit }
}

/**
 * The archive for this checkout. Contacts nothing; the store does that when it is used.
 *
 * `storing` is the experiment a record is about to be made of. Without it the shelf can be
 * read and nothing can be sent.
 */
export function openShelf(
  root: string,
  { open, storing }: { open?: OpenStore | undefined; storing?: { dir: string; name: string } } = {},
): Shelf {
  return openPlace(root, placeOf(root).place, {
    tool: STILLROOM,
    refusal: (to) => {
      const destination = nameOf(to)
      if (storing === undefined) return 'this archive was opened to be read'
      return isAgreed(storing.dir, storing.name, destination)
        ? null
        : unconfirmed(storing.name, destination)
    },
    open,
  })
}

// ## Storing and finding

/** Stores a record, whole or not at all as far as any list can tell. */
export const storeRecord = (shelf: Shelf, built: Built<ExperimentRecord>): Promise<void> =>
  storeAny(shelf, EXPERIMENTS, built)

/** Every record of this repository, or of one experiment in it, newest first. */
export const listRecords = (shelf: Shelf, name?: string): Promise<Listing<ExperimentRecord>> =>
  listAny(shelf, EXPERIMENTS, name === undefined ? '' : experimentPrefix(name))

/**
 * The record a ref names, and the experiment's others. `mite` is its newest record and
 * `mite@2026-12-27` the one from that day, with as much of the time as tells two apart.
 */
export function findRecord(
  records: ExperimentRecord[],
  ref: string,
): { record: ExperimentRecord; others: ExperimentRecord[] } {
  const [, name, when] = /^([^@/]+)(?:@(.+))?$/.exec(ref) ?? []
  if (name === undefined) {
    throw new Error(`"${ref}" does not name a record — it reads <experiment>[@<date>]`)
  }
  const named = records.filter(({ experiment }) => experiment.name === name)
  if (named.length === 0) throw new Error(`no archived experiment called ${name}`)
  const [record, second] = when === undefined ? named.slice(0, 1) : takenAt(named, when)
  if (record === undefined || second !== undefined) {
    const which = record === undefined ? 'no record' : 'more than one record'
    const choices = named.map((one) => `\n    ${recordRef(one)}`).join('')
    throw new Error(`${which} of ${name} matches "@${when ?? ''}" — there are:${choices}`)
  }
  return { record, others: named.filter((one) => one !== record) }
}

// ## Bringing one here

/** Where stillroom keeps what it can fetch again: hidden, so never among the experiments. */
const cacheDir = (root: string): string => path.join(experimentsDir(root), '.cache')

/**
 * Fetches a record into a new folder and moves it into place whole, so a failure leaves nothing
 * half there. `refuse` throws when something is at `home` already.
 */
async function bring(
  root: string,
  shelf: Shelf,
  record: ExperimentRecord,
  home: string,
  refuse: () => void,
): Promise<void> {
  ensureIgnored(root)
  fs.mkdirSync(cacheDir(root), { recursive: true })
  const scratch = fs.mkdtempSync(path.join(cacheDir(root), 'fetch-'))
  try {
    const into = path.join(scratch, 'experiment')
    fs.mkdirSync(into)
    await fill(shelf, record, into)
    fs.mkdirSync(path.dirname(home), { recursive: true })
    // Asked again: the download is long enough for something to have arrived meanwhile.
    refuse()
    fs.renameSync(into, home)
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true })
  }
}

/** Writes a record's files into an empty folder, each checked against the manifest. */
async function fill(shelf: Shelf, record: ExperimentRecord, into: string): Promise<void> {
  // One time for all of them, or `check` would read the order they arrived in as edits.
  const when = new Date(record.archived)
  await eachOf(record.files, async (file) => {
    const body = await readPart(shelf, EXPERIMENTS, record, partFor(file.path))
    if (createHash('sha256').update(body).digest('hex') !== file.hash) {
      throw new Error(`${file.path} does not match the record’s manifest, so nothing was kept`)
    }
    const full = path.join(into, file.path)
    fs.mkdirSync(path.dirname(full), { recursive: true })
    // Never over another: two names can be one file on a disk that ignores case.
    fs.writeFileSync(full, body, { flag: 'wx', mode: file.executable ? 0o755 : 0o644 })
    fs.utimesSync(full, when, when)
  })
  if (record.leftOut.length === 0) return
  writeArchiveState(into, {
    agreed: null,
    held: [],
    leftOut: record.leftOut.map((one) => {
      const [stage = '', take = ''] = one.path.split('/')
      return { ...one, absent: { run: latestRun(path.join(into, stage, take)) } }
    }),
  })
}

/** Restores a record as an experiment here, and answers with its folder. */
export async function restoreRecord(
  root: string,
  shelf: Shelf,
  record: ExperimentRecord,
): Promise<string> {
  const { name } = record.experiment
  const home = path.join(experimentsDir(root), name)
  const refuse = (): void => {
    if (!fs.existsSync(home)) return
    throw new Error(
      `${path.relative(root, home)} is already here, and restoring never writes over an experiment — move it aside first, or read the past one from stillroom open`,
    )
  }
  refuse()
  await bring(root, shelf, record, home, refuse)
  return home
}

/** The folder a record is read from without restoring it, fetched once and kept in the cache. */
export async function pastCopy(
  root: string,
  shelf: Shelf,
  record: ExperimentRecord,
): Promise<string> {
  // By everything the manifest says, so one name in two archives is never one copy.
  const key = createHash('sha256').update(JSON.stringify(record)).digest('hex').slice(0, 32)
  const { name } = record.experiment
  const home = path.join(cacheDir(root), 'records', `${name}-${stampOf(record.archived)}-${key}`)
  if (fs.existsSync(home)) return home
  try {
    await bring(root, shelf, record, home, () => undefined)
  } catch (err) {
    // Another `open` brought the same record first, and a folder is never renamed onto one.
    if (!fs.existsSync(home)) throw err
  }
  return home
}
