// # The archive, as one repository sees it
//
// Opening the place a repository archives to, storing a record there and finding the ones
// there are. The same whichever place it is and whichever tool the records belong to.

import { messageOf } from '../errors.ts'
import { git } from '../git.ts'
import { ownerName, repoName } from '../publish/naming.ts'
import { privateStore, wranglerLogin, type PrivateStore } from '../publish/private-store.ts'
import type { BucketPlace, Place } from './place.ts'
import {
  type ArchivingTool,
  type Built,
  type Dated,
  MANIFEST,
  type RecordKind,
  type Repository,
  repositoryPrefix,
} from './record.ts'
import { localStore, remoteStore } from './refs.ts'
import { remoteOf } from './remote.ts'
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

/** Makes the store for an R2 bucket. A test hands in its own. */
export type OpenStore = (config: BucketPlace) => PrivateStore

/** The real store: the bucket, through the person's own login. `setting` is where they name an account. */
const cloudflare =
  (setting: string): OpenStore =>
  ({ bucket, account }) =>
    privateStore(bucket, () => wranglerLogin(account, setting))

/** Where records would leave this machine for: the repository a push really reaches, or a bucket. */
export type Destined =
  | { in: 'refs'; repository: string }
  | { in: 'r2'; bucket: string; account: string | null }

/** What opening a place takes beyond the place. */
export type Opening = {
  tool: ArchivingTool
  /**
   * Why nothing may be sent there, or null once somebody has agreed to it. Asked of every
   * place that leaves this machine, so a tool that lets one through says so itself.
   */
  refusal: (to: Destined) => string | null
  /** Stands in for Cloudflare, in a test. */
  open?: OpenStore | undefined
  /** Where a person names a Cloudflare account, when that is not the tool's config file. */
  setting?: string | undefined
}

/**
 * Any one place, as the repository at `root` sees it. Contacts nothing; the store does that
 * when it is used.
 *
 * Where several repositories share a place, one with no remote is refused rather than filed
 * under its folder's name. That name differs between two people's clones, and it stops being
 * the address the day a remote is added, so its records would drop out of every list without
 * a word. A clone's own records are only ever its own, so they need no such name.
 */
export function openPlace(root: string, config: Place, opening: Opening): Shelf {
  const { tool, refusal } = opening
  const repository = { owner: ownerName(root, tool.name), name: repoName(root, tool.name) }
  if (config.in === 'local') {
    if (git(root, ['rev-parse', '--git-dir']) === null) {
      throw new Error(
        'a local archive is kept in the git repository, and this folder is not in one',
      )
    }
    return { store: localStore(root, tool), place: 'this clone', prefix: '', repository }
  }

  if (repository.owner === null) {
    throw new Error(
      'records are filed under the repository’s owner and name, and this one has no git remote called origin to read them from',
    )
  }
  const prefix = repositoryPrefix(repository.owner, repository.name)
  if (config.in === 'r2') {
    const open =
      opening.open ?? cloudflare(opening.setting ?? `"archive.account" in ${tool.config}`)
    const { bucket, account } = config
    const store = bucketStore(open(config), refusal({ in: 'r2', bucket, account }))
    return { store, place: config.bucket, prefix, repository }
  }
  const remote = remoteOf(root, config.remote, tool.config)
  const why = remote.astray ?? refusal({ in: 'refs', repository: remote.repository })
  const place = `refs on ${remote.repository}`
  return { store: remoteStore(root, remote, why, tool), place, prefix, repository }
}

/** Stores a record, whole or not at all as far as any list can tell. */
export async function storeRecord<R extends Dated>(
  { store, prefix }: Shelf,
  { addressOf }: RecordKind<R>,
  built: Built<R>,
): Promise<void> {
  const at = `${prefix}${addressOf(built.record)}`
  if ((await store.list(at)).length > 0) {
    throw new Error(`${at} is already in the archive, and a record is never written over`)
  }
  await store.add(at, built)
}

/** What the archive holds for this repository: its records, and any that cannot be read. */
export type Listing<R extends Dated> = {
  records: R[]
  unreadable: { at: string; why: string }[]
  /** Every object that was listed, so a caller can tell whether a record is still whole. */
  keys: string[]
}

/**
 * Every record of this repository, or of those filed `under` something in it, newest first.
 *
 * One bad manifest is reported beside the rest rather than hiding them. Being unable to
 * reach the archive at all still throws, because a short list would read as a true one.
 */
export async function listRecords<R extends Dated>(
  { store, prefix }: Shelf,
  { parse, addressOf }: RecordKind<R>,
  under = '',
): Promise<Listing<R>> {
  const keys = await store.list(`${prefix}${under}`)
  const listing: Listing<R> = { records: [], unreadable: [], keys }
  await eachOf(
    keys.filter((key) => key.endsWith(`/${MANIFEST}`)),
    async (key) => {
      const body = await store.get(key.slice(0, -MANIFEST.length), MANIFEST)
      // Removed by hand since the listing was made.
      if (body === null) return
      try {
        const record = parse(body.toString('utf8'))
        if (`${prefix}${addressOf(record)}${MANIFEST}` !== key)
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
export async function readPart<R extends Dated>(
  { store, prefix }: Shelf,
  { addressOf }: RecordKind<R>,
  record: R,
  at: string,
): Promise<Buffer> {
  const body = await store.get(`${prefix}${addressOf(record)}`, at)
  if (body === null) throw new Error(`${at} is no longer in the archive`)
  return body
}
