// # Where records are kept
//
// What any place has to do for the archive, and the R2 bucket's way of doing it. A place
// takes a record whole, because git stores one at a stroke and a bucket cannot.

import { type PrivateStore, StoreError } from '../publish/private-store.ts'
import type { Built } from './record.ts'

/** Records by address. An address ends in a slash, and a part is a path inside the record. */
export type RecordStore = {
  /** Settles whatever could refuse a new record, so that is known before any slow work. */
  prepare: () => Promise<void>
  /**
   * Address and part, joined, of what is stored under a prefix. A record's manifest and
   * core part are always among them when they are there; whether the rest is depends on the place.
   */
  list: (prefix: string) => Promise<string[]>
  /** A part's bytes, or null when it is not there. */
  get: (at: string, part: string) => Promise<Buffer | null>
  /**
   * Stores a record so that nothing lists it until all of it is there. The caller has looked
   * at that address already: it is free, or holds part of this same record, which is completed.
   */
  add: (at: string, built: Built) => Promise<void>
}

/** An address that holds another record already. */
export class TakenError extends Error {
  override readonly name = 'TakenError'

  constructor() {
    super('that record is already in the archive, and a record is never written over')
  }
}

/**
 * Records in a bucket, an object to each part.
 *
 * The manifest goes last. Nothing lists a record without one, so an upload that stops partway
 * leaves objects nobody is shown rather than a record with a hole in it. `refusal` is why
 * nothing may be sent there yet, or null; reading asks nobody.
 */
export function bucketStore(store: PrivateStore, refusal: string | null): RecordStore {
  const prepare = async (): Promise<void> => {
    // Before the bucket is asked for anything, since asking can create it.
    if (refusal !== null) throw new StoreError('refused', refusal)
    await store.prepare()
  }
  return {
    prepare,
    list: store.list,
    get: (at, part) => store.get(`${at}${part}`),
    async add(at, { parts, manifest }) {
      await prepare()
      await eachOf(parts, (part) => store.put(`${at}${part.at}`, part.body, part.type))
      await store.put(`${at}${manifest.at}`, manifest.body, manifest.type)
    },
  }
}

/** How many requests run at once: enough that a list is quick, few enough to be polite. */
const AT_ONCE = 8

/** Works through a list a few at a time, stopping at the first failure. */
export async function eachOf<T>(
  items: readonly T[],
  work: (item: T) => Promise<void>,
): Promise<void> {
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
