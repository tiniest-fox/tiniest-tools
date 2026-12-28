// # The archive, as one repository sees it
//
// Storing a record, finding the ones there are, and putting one back. Every caller goes
// through this: the commands, `pick`, and whatever the gallery shows.

import fs from 'node:fs'
import path from 'node:path'
import { messageOf } from '@tiniestfox/kit/errors'
import {
  privateStore,
  wranglerLogin,
  type PrivateStore,
} from '@tiniestfox/kit/publish/private-store'
import { type ArchiveConfig, CONFIG, readUserConfig } from '../lib/hostConfig.ts'
import { DIR, hostRoot } from '../lib/paths.ts'
import { ownerName, repoName } from '../publish/naming.ts'
import type { Built } from './build.ts'
import { unpack } from './contents.ts'
import {
  MANIFEST,
  parseRecord,
  recordPrefix,
  repositoryPrefix,
  stampOf,
  studyPrefix,
  type Repository,
  type StudyRecord,
} from './record.ts'

/** The archive this repository names, and what its records are filed under. */
export type Shelf = { store: PrivateStore; bucket: string; repository: Repository }

/** Makes the store a config names. A test hands in its own. */
export type OpenStore = (config: ArchiveConfig) => PrivateStore

/** The real store: the config's bucket, through the person's own login. */
const cloudflare: OpenStore = ({ bucket, account }) =>
  privateStore(bucket, () => wranglerLogin(account, `"archive.account" in ${DIR}/${CONFIG}`))

/**
 * The archive for this checkout. Contacts nothing; the store does that when it is used.
 *
 * A repository with no remote is refused rather than filed under its folder's name. That
 * name differs between two people's clones, and it stops being the address the day a remote
 * is added, so its records would drop out of every list without a word.
 */
export function openShelf(dir: string, open: OpenStore = cloudflare): Shelf {
  const config = readUserConfig(dir).archive
  if (config === null) {
    throw new Error(
      `this repository names no archive — add "archive": { "bucket": "<name>" } to ${DIR}/${CONFIG}`,
    )
  }
  const root = hostRoot(dir)
  const owner = ownerName(root)
  if (owner === null) {
    throw new Error(
      'records are filed under the repository’s owner and name, and this one has no git remote called origin to read them from',
    )
  }
  const repository = { owner, name: repoName(root) }
  return { store: open(config), bucket: config.bucket, repository }
}

/**
 * Stores a record, its manifest last.
 *
 * Nothing lists a record without a manifest, so an upload that stops partway leaves objects
 * nobody is shown rather than a record with a hole in it.
 */
export async function storeRecord({ store }: Shelf, built: Built): Promise<void> {
  const prefix = recordPrefix(built.record)
  if ((await store.list(prefix)).length > 0) {
    throw new Error(`${prefix} is already in the archive, and a record is never written over`)
  }
  await eachOf(built.parts, ({ at, body, type }) => store.put(`${prefix}${at}`, body, type))
  await store.put(`${prefix}${built.manifest.at}`, built.manifest.body, built.manifest.type)
}

/** What the archive holds for this repository: its records, and any that cannot be read. */
export type Listing = {
  records: StudyRecord[]
  unreadable: { at: string; why: string }[]
  /** Every object that was listed, so a caller can tell whether a record is still whole. */
  keys: string[]
}

/**
 * Every record of this repository, or of one study in it, newest first.
 *
 * One bad manifest is reported beside the rest rather than hiding them. Being unable to
 * reach the archive at all still throws, because a short list would read as a true one.
 */
export async function listRecords(
  { store, repository }: Shelf,
  study?: { month: string; slug: string },
): Promise<Listing> {
  const keys = await store.list(
    study === undefined ? repositoryPrefix(repository) : studyPrefix(repository, study),
  )
  const listing: Listing = { records: [], unreadable: [], keys }
  await eachOf(
    keys.filter((key) => key.endsWith(`/${MANIFEST}`)),
    async (key) => {
      const body = await store.get(key)
      // Removed by hand in Cloudflare since the listing was made.
      if (body === null) return
      try {
        const record = parseRecord(body.toString('utf8'))
        if (`${recordPrefix(record)}${MANIFEST}` !== key)
          throw new Error('filed under another name')
        listing.records.push(record)
      } catch (err) {
        listing.unreadable.push({ at: key, why: messageOf(err) })
      }
    },
  )
  listing.records.sort((a, b) => b.archived.localeCompare(a.archived))
  return listing
}

/** One of a record's own files. */
export async function readPart({ store }: Shelf, record: StudyRecord, at: string): Promise<Buffer> {
  const body = await store.get(`${recordPrefix(record)}${at}`)
  if (body === null) throw new Error(`${at} is no longer in the archive`)
  return body
}

/** How many requests run at once: enough that a list is quick, few enough to be polite. */
const AT_ONCE = 8

/** Works through a list a few at a time, stopping at the first failure. */
async function eachOf<T>(items: readonly T[], work: (item: T) => Promise<void>): Promise<void> {
  const waiting = [...items]
  const worker = async (): Promise<void> => {
    for (let item = waiting.shift(); item !== undefined; item = waiting.shift()) {
      // Each worker takes one at a time; the workers are what run together.
      // oxlint-disable-next-line eslint/no-await-in-loop
      await work(item)
    }
  }
  await Promise.all(Array.from({ length: AT_ONCE }, worker))
}

// ## Naming a record
//
// `checkout` is its newest record and `checkout@2026-12-27` the one from that day, with as
// much of the time as it takes to tell two apart.

/** The study's ref, as the rest of the command line writes one. */
export const studyRef = ({ study }: StudyRecord): string => `${study.month}/${study.slug}`

/** The ref that names exactly this record. */
export const recordRef = (record: StudyRecord): string =>
  `${studyRef(record)}@${stampOf(record.archived)}`

/** The record a ref names, and the round if it went that far. */
export function findRecord(
  records: StudyRecord[],
  ref: string,
): { record: StudyRecord; round: string | null; others: StudyRecord[] } {
  const parsed = /^(?:(\d{4}-\d{2})\/)?([^/@]+)(?:\/(v\d+|final))?(?:@(.+))?$/.exec(ref)
  if (parsed === null) {
    throw new Error(`"${ref}" does not name a record — it reads <study>[/<round>][@<date>]`)
  }
  const [, month, slug, round, when] = parsed

  const named = records.filter(
    ({ study }) => study.slug === slug && (month === undefined || study.month === month),
  )
  const [newest] = named
  if (newest === undefined) throw new Error(`no archived study matching "${ref}"`)
  // A slug used again in a later month means the later one, as it does everywhere else.
  const same = named.filter(({ study }) => study.month === newest.study.month)

  const wanted = when === undefined ? same.slice(0, 1) : takenAt(when === '' ? [] : named, when)
  const [record, second] = wanted
  if (record === undefined || second !== undefined) {
    const which = record === undefined ? 'no record' : 'more than one record'
    const choices = named.map((one) => `\n    ${recordRef(one)}`).join('')
    throw new Error(`${which} of ${slug ?? ref} matches "@${when ?? ''}" — there are:${choices}`)
  }
  if (round !== undefined && !record.rounds.some(({ name }) => name === round)) {
    const names = record.rounds.map(({ name }) => name).join(', ')
    throw new Error(`${recordRef(record)} has no ${round} — it has ${names}`)
  }
  const others = named.filter((one) => one !== record && one.study.month === record.study.month)
  return { record, round: round ?? null, others }
}

/** The records whose time starts as `when` does, however it is punctuated. */
function takenAt(records: StudyRecord[], when: string): StudyRecord[] {
  const start = when.replace(/[:.]/g, '')
  return records.filter(({ archived }) => stampOf(archived).startsWith(start))
}

// ## Putting one back

/**
 * Restores a record as a study here, and answers with its folder.
 *
 * It stops when the study is already here, whatever state that one is in: live work is never
 * written over. The files are unpacked and checked in the cache first and moved into place
 * whole, so a failure leaves nothing half-restored.
 */
export async function restoreRecord(
  dir: string,
  shelf: Shelf,
  record: StudyRecord,
): Promise<string> {
  const { month, slug } = record.study
  const home = path.join(dir, month, slug)
  const label = path.relative(hostRoot(dir), home)
  const refuse = (): never => {
    throw new Error(
      `${label} is already here, and restoring never writes over a study — move it aside or remove it first`,
    )
  }
  if (fs.existsSync(home)) refuse()

  const packed = await readPart(shelf, record, record.source)
  const cache = path.join(dir, '.cache')
  fs.mkdirSync(cache, { recursive: true })
  const scratch = fs.mkdtempSync(path.join(cache, 'restore-'))
  try {
    const file = path.join(scratch, 'source.tar.gz')
    fs.writeFileSync(file, packed)
    const unpacked = path.join(scratch, 'study')
    await unpack(file, unpacked, record.files)
    fs.mkdirSync(path.dirname(home), { recursive: true })
    // Asked again: the download is long enough for the study to have arrived meanwhile.
    if (fs.existsSync(home)) refuse()
    fs.renameSync(unpacked, home)
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true })
  }
  return home
}
