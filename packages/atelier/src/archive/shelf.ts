// # The archive, for studies
//
// The kit's archive, told what a study's record is. Every caller goes through this: the
// commands, `pick`, and whatever the gallery shows.

import fs from 'node:fs'
import path from 'node:path'
import type { CopiedKind } from '@tiniestfox/kit/archive/copy'
import { type ArchivingTool, type Built, stampOf, takenAt } from '@tiniestfox/kit/archive/record'
import { type Destination, remoteOf as kitRemoteOf } from '@tiniestfox/kit/archive/remote'
import {
  listRecords as listAny,
  type Listing,
  openPlace as openAny,
  type OpenStore,
  readPart as readAny,
  type Shelf,
  storeRecord as storeAny,
} from '@tiniestfox/kit/archive/shelf'
import { type ArchiveConfig, CONFIG, readUserConfig } from '../lib/hostConfig.ts'
import { DIR, hostRoot } from '../lib/paths.ts'
import { unpack } from './contents.ts'
import { parseRecord, recordPrefix, SOURCE, studyPrefix, type StudyRecord } from './record.ts'

/** What atelier's archive is called. The name is in every ref it has written. */
const ATELIER: ArchivingTool = { name: 'atelier', config: `${DIR}/${CONFIG}`, core: SOURCE }

/** A study's record, as the kit files, lists and copies one. */
export const STUDIES: CopiedKind<StudyRecord> = {
  parse: parseRecord,
  addressOf: (record) => recordPrefix('', record),
  refOf: (record) => recordRef(record),
  coreOf: ({ source }) => ({ at: source, type: 'application/gzip' }),
  othersOf: ({ rounds }) =>
    rounds.flatMap(({ html, designs }) => [
      ...(html === null ? [] : [{ at: html, type: 'text/html; charset=utf-8' }]),
      ...designs.flatMap(({ picture }) =>
        picture === null ? [] : [{ at: picture, type: 'image/png' }],
      ),
    ]),
}

// ## Opening it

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

/** Any one place, as this repository sees it. `setting` is where a person names an account. */
export function openPlace(
  dir: string,
  config: ArchiveConfig,
  open?: OpenStore,
  setting?: string,
): Shelf {
  const agreed = config.in === 'refs' ? config.confirmed : null
  return openAny(hostRoot(dir), config, {
    tool: ATELIER,
    // A bucket is private and named by whoever owns it, so naming one is agreement enough.
    refusal: (to) =>
      to.in === 'r2' || agreed === to.repository ? null : unconfirmed(to.repository),
    open,
    setting,
  })
}

/** What archiving to a remote nobody has agreed to is refused with. */
const unconfirmed = (repository: string): string =>
  `nothing was sent, because nobody has confirmed ${repository} as the place for these studies. ` +
  'Anyone who can read that repository could read every study archived there. ' +
  'If that is wanted, run:  atelier archive --confirm'

/** The remote that studies are pushed to: the one named, else the repository's own `origin`. */
export const remoteOf = (root: string, named: string | null): Destination =>
  kitRemoteOf(root, named, ATELIER.config)

// ## Storing and finding

/** Stores a record, whole or not at all as far as any list can tell. */
export const storeRecord = (shelf: Shelf, built: Built<StudyRecord>): Promise<void> =>
  storeAny(shelf, STUDIES, built)

/** Every record of this repository, or of one study in it, newest first. */
export const listRecords = (
  shelf: Shelf,
  study?: { month: string; slug: string },
): Promise<Listing<StudyRecord>> =>
  listAny(shelf, STUDIES, study === undefined ? '' : studyPrefix('', study))

/** One of a record's own files. */
export const readPart = (shelf: Shelf, record: StudyRecord, at: string): Promise<Buffer> =>
  readAny(shelf, STUDIES, record, at)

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
    const has = names === '' ? 'only references' : names
    throw new Error(`${recordRef(record)} has no ${round} — it has ${has}`)
  }
  const others = named.filter((one) => one !== record && one.study.month === record.study.month)
  return { record, round: round ?? null, others }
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
