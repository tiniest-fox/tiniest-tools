// # The archive, for the index
//
// What the index asks about archived experiments: which there are, and a copy of one to read.
// Being unable to reach the archive is an answer rather than a failure, since the index has a
// line for each reason.

import path from 'node:path'
import type { Listing, OpenStore, Shelf } from '@tiniestfox/kit/archive/shelf'
import { stampOf } from '@tiniestfox/kit/archive/record'
import { messageOf } from '@tiniestfox/kit/errors'
import { StoreError } from '@tiniestfox/kit/publish/private-store'
import { fingerprintHere } from '../archive/build.ts'
import { readConfig } from '../archive/config.ts'
import { type ExperimentRecord, recordRef } from '../archive/record.ts'
import { listRecords, openShelf, pastCopy } from '../archive/shelf.ts'
import type { ArchiveView, PastCopy, StoredRecord } from '../experiment/model.ts'
import { experimentsDir, foldersIn } from '../experiment/place.ts'

/** The first part of a past copy's address. No experiment's name starts with `~`. */
export const PAST = '~archive'

/** Whether text is a record's time as an address writes it. */
export const isStamp = (text: string): boolean => /^\d{4}-\d{2}-\d{2}T\d{9}Z$/.test(text)

/** What the index is told where no archive is named. */
export const NO_ARCHIVE: ArchiveView = {
  state: 'not-set-up',
  onGit: false,
  why: null,
  records: [],
  unreadable: 0,
  kept: {},
}

/** A copy of a record to read, and which record it is. */
export type Past = { dir: string; past: PastCopy }

/** What the index server asks of the archive. */
export type ArchiveDesk = {
  view: () => Promise<ArchiveView>
  /** One record's copy, fetched once, or null when the archive holds no such record. */
  past: (name: string, stamp: string) => Promise<Past | null>
}

/** The line over a past copy. */
const pastOf = (record: ExperimentRecord): PastCopy => ({
  ref: recordRef(record),
  archived: record.archived,
  by: record.by,
})

/** One record as the index lists it. */
const told = (record: ExperimentRecord): StoredRecord => ({
  ...pastOf(record),
  name: record.experiment.name,
  title: record.experiment.title,
  stages: record.stages,
  href: `${PAST}/${record.experiment.name}/${stampOf(record.archived)}/`,
})

/** The archive of the repository at `root`, for as long as one server runs. */
export function archiveDesk(root: string, open?: OpenStore): ArchiveDesk {
  let held: { config: string; shelf: Shelf } | null = null
  const copies = new Map<string, Promise<Past | null>>()

  /** Works with the shelf, kept so a bucket's login is asked for once, until something fails. */
  const using = async <T>(work: (shelf: Shelf) => Promise<T>): Promise<T> => {
    const config = JSON.stringify(readConfig(root))
    const shelf = held?.config === config ? held.shelf : openShelf(root, { open })
    held = { config, shelf }
    try {
      return await work(shelf)
    } catch (err) {
      held = null
      throw err
    }
  }

  const fetchCopy = (name: string, stamp: string): Promise<Past | null> =>
    using(async (shelf) => {
      const { records } = await listRecords(shelf, name)
      const record = records.find(({ archived }) => stampOf(archived) === stamp)
      if (record === undefined) return null
      return { dir: await pastCopy(root, shelf, record), past: pastOf(record) }
    })

  return {
    async view() {
      let onGit = false
      try {
        const { place } = readConfig(root)
        if (place === null) return NO_ARCHIVE
        onGit = place.in !== 'r2'
        const { records, unreadable } = await using((shelf) => listRecords(shelf))
        return {
          state: 'ready',
          onGit,
          why: null,
          records: records.map(told),
          unreadable: unreadable.length,
          kept: keptHere(root, records),
        }
      } catch (err) {
        const state = err instanceof StoreError ? err.reason : 'refused'
        return { ...NO_ARCHIVE, state, onGit, why: messageOf(err) }
      }
    },

    past(name, stamp) {
      const key = `${name}@${stamp}`
      const known = copies.get(key)
      if (known !== undefined) return known
      // A page asks for several things at once, and they share one fetch. Only a copy that
      // came is kept: a failure, or a record not there yet, is asked about again.
      const coming = fetchCopy(name, stamp).then(
        (found) => {
          if (found === null) copies.delete(key)
          return found
        },
        (err: unknown) => {
          copies.delete(key)
          throw err
        },
      )
      copies.set(key, coming)
      return coming
    },
  }
}

/**
 * The experiments here that have records, and whether one of those holds it as it is now.
 *
 * Any record counts, not only the newest: an older one put back is still kept.
 */
function keptHere(
  root: string,
  records: Listing<ExperimentRecord>['records'],
): Record<string, boolean> {
  const dir = experimentsDir(root)
  return Object.fromEntries(
    foldersIn(dir).flatMap((name) => {
      const stored = records.filter(({ experiment }) => experiment.name === name)
      if (stored.length === 0) return []
      const now = fingerprintOr(path.join(dir, name))
      return [[name, stored.some((one) => one.fingerprint === now)]]
    }),
  )
}

/** An experiment's fingerprint, or null for one no record could hold as it stands. */
function fingerprintOr(dir: string): string | null {
  try {
    return fingerprintHere(dir)
  } catch {
    return null
  }
}
