// # Bringing records from another place
//
// A repository that changes where it archives leaves its old records where they are. This
// copies them across, each file as it stands, so the history follows the repository.

import { messageOf } from '../errors.ts'
import { type Built, type Dated, MANIFEST, type Part, type RecordKind } from './record.ts'
import { listRecords, type Shelf } from './shelf.ts'
import { eachOf, TakenError } from './store.ts'

/** A part a manifest names, by its path inside the record. */
export type NamedPart = { at: string; type: string }

/** Records that can be copied: which parts each has, and what to call it. */
export type CopiedKind<R extends Dated> = RecordKind<R> & {
  /** A record's name, for a person. */
  refOf: (record: R) => string
  /** The part a record is worth nothing without: the tool's own `core`. */
  coreOf: (record: R) => NamedPart
  /** Every other part. One that is gone is reported, and the rest still copied. */
  othersOf: (record: R) => NamedPart[]
}

/** What became of the records, each named by its ref. */
export type Copied = {
  copied: string[]
  /** Here already, manifest and core, from an earlier run or because the two places share it. */
  skipped: string[]
  /** Not copied, and why. */
  failed: { ref: string; why: string }[]
}

/**
 * Copies every record this repository has in one place into another. The originals stay.
 *
 * Oldest first and one at a time, asking what is already there before it starts, so a copy
 * that stops partway is finished by running it again. `say` is told of each as it lands. A
 * place that cannot be reached throws; one bad record is reported beside the rest.
 */
export async function copyRecords<R extends Dated>(
  from: Shelf,
  to: Shelf,
  kind: CopiedKind<R>,
  say: (line: string) => void,
): Promise<Copied> {
  const { records, unreadable } = await listRecords(from, kind)
  const there = new Set(await to.store.list(to.prefix))
  const result: Copied = {
    copied: [],
    skipped: [],
    failed: unreadable.map(({ at, why }) => ({ ref: at, why })),
  }
  for (const record of records.toReversed()) {
    const ref = kind.refOf(record)
    const at = `${to.prefix}${kind.addressOf(record)}`
    // Both, since a manifest alone lists a record that restores nothing.
    if (there.has(`${at}${MANIFEST}`) && there.has(`${at}${kind.coreOf(record).at}`)) {
      result.skipped.push(ref)
      continue
    }
    // oxlint-disable-next-line eslint/no-await-in-loop -- in order, so a stop leaves the newest
    const taken = await partsOf(from, kind, record)
    if ('why' in taken) {
      result.failed.push({ ref, why: taken.why })
      continue
    }
    // oxlint-disable-next-line eslint/no-await-in-loop -- as above
    if (!(await landed(to, at, { record, ...taken }))) {
      result.failed.push({ ref, why: `another record is already at its address in ${to.place}` })
      continue
    }
    result.copied.push(ref)
    say(`copied  ${ref}`)
    for (const part of taken.lost) say(`! ${ref} had already lost ${part}`)
  }
  return result
}

/**
 * Adds a record, or the parts of it that are missing. False when another one is there.
 *
 * An upload that stopped partway, or a part removed by hand, leaves some of this same record
 * at the address. That is completed; a manifest that differs is somebody else's record.
 */
async function landed(to: Shelf, at: string, built: Built): Promise<boolean> {
  const held = await to.store.get(at, MANIFEST)
  if (held !== null && !held.equals(built.manifest.body)) return false
  try {
    await to.store.add(at, built)
    return true
  } catch (err) {
    if (err instanceof TakenError) return false
    throw err
  }
}

/** Everything a record's manifest names, as stored, or why the record cannot be copied. */
async function partsOf<R extends Dated>(
  { store, prefix }: Shelf,
  kind: CopiedKind<R>,
  record: R,
): Promise<{ parts: Part[]; manifest: Part; lost: string[] } | { why: string }> {
  const from = `${prefix}${kind.addressOf(record)}`
  const read = async ({ at, type }: NamedPart): Promise<Part | null> => {
    const body = await store.get(from, at)
    return body === null ? null : { at, body, type }
  }
  const manifest = await read({ at: MANIFEST, type: 'application/json' })
  const core = await read(kind.coreOf(record))
  // Without its core a record restores nothing, and in git it would look as if it did.
  if (manifest === null || core === null) return { why: 'its source is gone' }

  const parts = [core]
  const lost: string[] = []
  await eachOf(kind.othersOf(record), async (part) => {
    const found = await read(part)
    if (found === null) lost.push(part.at)
    else parts.push(found)
  })
  return { parts, manifest, lost }
}

/** The line for a copy that a failure cut short. */
export const interrupted = (err: unknown): Error =>
  new Error(
    `the copy stopped — ${messageOf(err)}\n  What was copied is kept; run it again to copy the rest.`,
    { cause: err },
  )
