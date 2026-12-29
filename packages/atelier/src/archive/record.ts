// # What a record is
//
// One study as it stood when it was archived: a manifest, a page per round, a small picture
// per design and a compressed copy of the source. A record is never changed once stored, so
// everything here is a format somebody will read years later — add a field, never change one.

import { isObject } from '@tiniestfox/kit/json'

/** What this atelier writes. A record with a higher number was written by a newer one. */
export const FORMAT = 1

/** One design as the record tells it. */
export type RecordedDesign = {
  name: string
  /** What the design calls itself, or its file's name when it could not be asked. */
  title: string
  claim: string | null
  why: string | null
  saved: Record<string, unknown> | null
  /** Its picture's path inside the record, or null when it does not render. */
  picture: string | null
  /** Why it does not render, or null when it does. */
  problem: string | null
}

/** One round as the record tells it. */
export type RecordedRound = {
  /** `v2`, or `final`. */
  name: string
  /** The day it was made, `YYYY-MM-DD`, or null when its folder records none. */
  day: string | null
  notes: string[]
  /** Its page's path inside the record, or null when it no longer renders. */
  html: string | null
  /** Why there is no page, or null when there is one. */
  missing: string | null
  designs: RecordedDesign[]
}

/** One reference as the record tells it. */
export type RecordedReference = {
  n: number
  name: string
  /** The page it came from, or null for a picture with no link. */
  url: string | null
  line: string | null
  /** `agent`, or `you` for one the person added themselves. */
  addedBy: string
  day: string
  /** Null while nobody had said either way. */
  approval: { approved: boolean; by: string; day: string } | null
  notes: string[]
  /** Its picture's path inside the source, or null when it had none. */
  picture: string | null
  /** Why it had none. */
  problem: string | null
}

/** A study's references as the record tells them, with the notes about the whole set. */
export type RecordedInspiration = { references: RecordedReference[]; notes: string[] }

/** The manifest, readable without rendering anything. */
export type StudyRecord = {
  format: number
  study: { month: string; slug: string; title: string }
  /** What the repository was called then. The owner is null for one that had no remote. */
  repository: { owner: string | null; name: string }
  /** The commit the checkout was at, or null outside one. */
  commit: string | null
  /** When it was archived, as an ISO time. */
  archived: string
  by: string
  /** Whether the study had a final round. */
  settled: boolean
  /** The designs the final was picked from, as `v2/ledger`. */
  chosen: string[]
  /** Empty for a study archived before it had a design. */
  rounds: RecordedRound[]
  /** Null for a study that never had a set of references, and for a record from before there were any. */
  inspiration: RecordedInspiration | null
  /** The source's path inside the record. */
  source: string
  /** Every file in the source, by its path in the study, as a SHA-256 of its contents. */
  files: Record<string, string>
  /** One hash over `files`, so two records or a study can be compared at a glance. */
  fingerprint: string
}

// ## Addresses
//
// `<month>/<study>/<time>/`, under `<owner>/<repo>/` wherever several repositories share a
// place. So a repository's records are one prefix, and two people archiving the same study
// never write to the same address. What comes before the month is the place's to say, never
// the manifest's: a record copied after the repository was renamed still names the old one.

export const MANIFEST = 'manifest.json'
export const SOURCE = 'source.tar.gz'

/** Where a round's page is, inside its record. */
export const pageFor = (round: string): string => `rounds/${round}.html`
/** Where a design's picture is, inside its record. */
export const pictureFor = (round: string, design: string): string =>
  `pictures/${round}/${design}.png`

/** The time as an address writes it: ISO, without the punctuation. */
export const stampOf = (archived: string): string => archived.replace(/[:.]/g, '')

/** The repository a record belongs to, as slugs. */
export type Repository = StudyRecord['repository']

/** What every one of a repository's records starts with, in a place it shares. */
export const repositoryPrefix = (owner: string, name: string): string => `${owner}/${name}/`

/** What every record of one study starts with. */
export const studyPrefix = (
  prefix: string,
  { month, slug }: Pick<StudyRecord['study'], 'month' | 'slug'>,
): string => `${prefix}${month}/${slug}/`

/** Where one record is kept, ending in a slash. */
export const recordPrefix = (
  prefix: string,
  { study, archived }: Pick<StudyRecord, 'study' | 'archived'>,
): string => `${studyPrefix(prefix, study)}${stampOf(archived)}/`

// ## Reading one back
//
// A manifest comes from a place other people write to, and `restore` turns what it says
// into paths on this disk. So each name is checked here, once, and nothing past this point
// has to wonder about it.

const MONTH = /^\d{4}-\d{2}$/
const ROUND = /^(?:v\d+|final)$/
const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/

/** A single name in a path: not empty, not hidden, and no way out of its folder. */
const isName = (text: string): boolean => isInside(text) && !/^\.|\//.test(text)

/** A path that stays inside the folder it is relative to. */
const isInside = (text: string): boolean =>
  text !== '' &&
  !text.includes('\\') &&
  !text.includes('\0') &&
  text.split('/').every((part) => part !== '' && part !== '.' && part !== '..')

/** A manifest, or an error saying what is wrong with it. */
export function parseRecord(manifest: string): StudyRecord {
  const raw: unknown = JSON.parse(manifest)
  if (!isObject(raw) || typeof raw['format'] !== 'number') throw new Error('not a manifest')
  if (raw['format'] > FORMAT) throw new Error('written by a newer atelier — update to read it')

  const study = objectAt(raw, 'study')
  const repository = objectAt(raw, 'repository')
  return {
    format: raw['format'],
    study: {
      month: matching(study, 'month', (held) => MONTH.test(held)),
      slug: matching(study, 'slug', isName),
      title: textAt(study, 'title'),
    },
    repository: { owner: maybe(repository, 'owner'), name: textAt(repository, 'name') },
    commit: maybe(raw, 'commit'),
    archived: matching(raw, 'archived', (held) => TIME.test(held)),
    by: textAt(raw, 'by'),
    settled: raw['settled'] === true,
    chosen: texts(raw['chosen']),
    rounds: objects(raw['rounds']).map(roundFrom),
    inspiration: isObject(raw['inspiration']) ? inspirationFrom(raw['inspiration']) : null,
    source: matching(raw, 'source', isInside),
    files: filesFrom(objectAt(raw, 'files')),
    fingerprint: textAt(raw, 'fingerprint'),
  }
}

/** One round, checked. */
function roundFrom(raw: Record<string, unknown>): RecordedRound {
  return {
    name: matching(raw, 'name', (held) => ROUND.test(held)),
    day: maybe(raw, 'day'),
    notes: texts(raw['notes']),
    html: partAt(raw, 'html'),
    missing: maybe(raw, 'missing'),
    designs: objects(raw['designs']).map((design) => ({
      name: matching(design, 'name', isName),
      title: textAt(design, 'title'),
      claim: maybe(design, 'claim'),
      why: maybe(design, 'why'),
      saved: isObject(design['saved']) ? design['saved'] : null,
      picture: partAt(design, 'picture'),
      problem: maybe(design, 'problem'),
    })),
  }
}

/** The references, checked. */
function inspirationFrom(raw: Record<string, unknown>): RecordedInspiration {
  const references = objects(raw['references']).map((one): RecordedReference => {
    const n = one['n']
    if (typeof n !== 'number') throw new Error('"n" is missing')
    const said = one['approval']
    return {
      n,
      name: textAt(one, 'name'),
      url: maybe(one, 'url'),
      line: maybe(one, 'line'),
      addedBy: textAt(one, 'addedBy'),
      day: textAt(one, 'day'),
      approval: isObject(said)
        ? { approved: said['approved'] === true, by: textAt(said, 'by'), day: textAt(said, 'day') }
        : null,
      notes: texts(one['notes']),
      picture: partAt(one, 'picture'),
      problem: maybe(one, 'problem'),
    }
  })
  return { references, notes: texts(raw['notes']) }
}

/** The source's files, each path checked before anything compares or unpacks it. */
function filesFrom(raw: Record<string, unknown>): Record<string, string> {
  const files: Record<string, string> = {}
  for (const [file, hash] of Object.entries(raw)) {
    if (!isInside(file) || typeof hash !== 'string') throw new Error(`bad file entry "${file}"`)
    files[file] = hash
  }
  return files
}

/** A field that has to be an object. */
function objectAt(raw: Record<string, unknown>, key: string): Record<string, unknown> {
  const held = raw[key]
  if (!isObject(held)) throw new Error(`"${key}" is missing`)
  return held
}

/** A field that has to be a string. */
function textAt(raw: Record<string, unknown>, key: string): string {
  const held = raw[key]
  if (typeof held !== 'string') throw new Error(`"${key}" is missing`)
  return held
}

/** A field that has to be a string of a certain shape. */
function matching(
  raw: Record<string, unknown>,
  key: string,
  fits: (text: string) => boolean,
): string {
  const held = textAt(raw, key)
  if (!fits(held)) throw new Error(`"${key}" cannot be ${JSON.stringify(held)}`)
  return held
}

/** A path inside the record, which is about to be asked for by name. */
const partAt = (raw: Record<string, unknown>, key: string): string | null =>
  maybe(raw, key) === null ? null : matching(raw, key, isInside)

/** A string, or null when the field holds anything else. */
const maybe = (raw: Record<string, unknown>, key: string): string | null => {
  const held = raw[key]
  return typeof held === 'string' ? held : null
}

/** The strings in a list. */
const texts = (raw: unknown): string[] =>
  Array.isArray(raw) ? raw.filter((entry): entry is string => typeof entry === 'string') : []

/** The objects in a list. */
const objects = (raw: unknown): Record<string, unknown>[] =>
  Array.isArray(raw) ? raw.filter(isObject) : []
