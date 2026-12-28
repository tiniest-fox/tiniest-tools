// # The archive, as one repository sees it
//
// Storing a record, finding the ones there are, and putting one back. Every caller goes
// through this: the commands, `pick`, and whatever the gallery shows.

import fs from 'node:fs'
import path from 'node:path'
import { messageOf } from '@tiniestfox/kit/errors'
import { git } from '@tiniestfox/kit/git'
import {
  privateStore,
  wranglerLogin,
  type PrivateStore,
} from '@tiniestfox/kit/publish/private-store'
import { repositoryAt } from '../lib/gitAddress.ts'
import { type ArchiveConfig, type BucketConfig, CONFIG, readUserConfig } from '../lib/hostConfig.ts'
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
import { localStore, remoteStore, type Remote } from './refs.ts'
import { bucketStore, eachOf, type RecordStore } from './store.ts'

/** One place records are kept, and which of the records there are this repository's. */
export type Shelf = {
  store: RecordStore
  /** The place, as a person would say it. */
  place: string
  /** What this repository's addresses start with there. */
  prefix: string
  repository: Repository
}

/**
 * Makes the store for an R2 bucket. A test hands in its own. `setting` is where a person says
 * which Cloudflare account it is in.
 */
export type OpenStore = (config: BucketConfig, setting?: string) => PrivateStore

/** The real store: the bucket, through the person's own login. */
const cloudflare: OpenStore = (
  { bucket, account },
  setting = `"archive.account" in ${DIR}/${CONFIG}`,
) => privateStore(bucket, () => wranglerLogin(account, setting))

/** The archive for this checkout. Contacts nothing; the store does that when it is used. */
export function openShelf(dir: string, open?: OpenStore): Shelf {
  const config = readUserConfig(dir).archive
  if (config === null) {
    throw new Error(
      `this repository names no archive — add one to ${DIR}/${CONFIG}: "archive": { "in": "local" }, { "in": "refs" } or { "bucket": "<name>" }`,
    )
  }
  return openPlace(dir, config, open)
}

/**
 * Any one place, as this repository sees it.
 *
 * Where several repositories share a place, one with no remote is refused rather than filed
 * under its folder's name. That name differs between two people's clones, and it stops being
 * the address the day a remote is added, so its records would drop out of every list without
 * a word. A clone's own records are only ever its own, so they need no such name.
 */
export function openPlace(
  dir: string,
  config: ArchiveConfig,
  open: OpenStore = cloudflare,
  setting?: string,
): Shelf {
  const root = hostRoot(dir)
  const repository = { owner: ownerName(root), name: repoName(root) }
  if (config.in === 'local') {
    if (git(root, ['rev-parse', '--git-dir']) === null) {
      throw new Error(
        'a local archive is kept in the git repository, and this folder is not in one',
      )
    }
    return { store: localStore(root), place: 'this clone', prefix: '', repository }
  }

  if (repository.owner === null) {
    throw new Error(
      'records are filed under the repository’s owner and name, and this one has no git remote called origin to read them from',
    )
  }
  const prefix = repositoryPrefix(repository.owner, repository.name)
  if (config.in === 'r2') {
    const store = bucketStore(open(config, setting))
    return { store, place: config.bucket, prefix, repository }
  }
  const remote = remoteOf(root, config.remote)
  const refusal = config.confirmed === remote.repository ? null : unconfirmed(remote.repository)
  const place = `refs on ${remote.repository}`
  return { store: remoteStore(root, remote, refusal), place, prefix, repository }
}

/**
 * The remote that pushed refs go to: the one named, else the repository's own `origin`.
 *
 * `origin` can push over another address than it fetches from. That one is used only when it
 * is the same repository, since what somebody agreed to is a repository.
 */
export function remoteOf(root: string, named: string | null): Remote {
  if (named !== null) return { fetch: named, push: named, repository: repositoryAt(named, root) }
  const fetch = git(root, ['remote', 'get-url', 'origin'])
  if (fetch === null || fetch === '') {
    throw new Error(
      `this repository has no git remote called origin to push refs to — name one with "archive.remote" in ${DIR}/${CONFIG}`,
    )
  }
  const repository = repositoryAt(fetch, root)
  const push = git(root, ['remote', 'get-url', '--push', 'origin']) ?? fetch
  return { fetch, push: repositoryAt(push, root) === repository ? push : fetch, repository }
}

/** What archiving to a remote nobody has agreed to is refused with. */
const unconfirmed = (repository: string): string =>
  `nothing was sent, because nobody has confirmed ${repository} as the place for these studies. ` +
  'Anyone who can read that repository could read every study archived there. ' +
  'If that is wanted, run:  atelier archive --confirm'

/** Stores a record, whole or not at all as far as any list can tell. */
export async function storeRecord({ store, prefix }: Shelf, built: Built): Promise<void> {
  const at = recordPrefix(prefix, built.record)
  if ((await store.list(at)).length > 0) {
    throw new Error(`${at} is already in the archive, and a record is never written over`)
  }
  await store.add(at, built)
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
  { store, prefix }: Shelf,
  study?: { month: string; slug: string },
): Promise<Listing> {
  const keys = await store.list(study === undefined ? prefix : studyPrefix(prefix, study))
  const listing: Listing = { records: [], unreadable: [], keys }
  await eachOf(
    keys.filter((key) => key.endsWith(`/${MANIFEST}`)),
    async (key) => {
      const body = await store.get(key.slice(0, -MANIFEST.length), MANIFEST)
      // Removed by hand since the listing was made.
      if (body === null) return
      try {
        const record = parseRecord(body.toString('utf8'))
        if (`${recordPrefix(prefix, record)}${MANIFEST}` !== key)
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
export async function readPart(
  { store, prefix }: Shelf,
  record: StudyRecord,
  at: string,
): Promise<Buffer> {
  const body = await store.get(recordPrefix(prefix, record), at)
  if (body === null) throw new Error(`${at} is no longer in the archive`)
  return body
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
