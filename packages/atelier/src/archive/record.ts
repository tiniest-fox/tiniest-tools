// # What a record is
//
// One study as it stood when it was archived: a manifest, a page per round, a small picture
// per design and a compressed copy of the source. A record is never changed once stored, so
// everything here is a format somebody will read years later — add a field, never change one.

import { isObject } from '@tiniestfox/kit/json'
import {
  filesFrom,
  isInside,
  isName,
  isTime,
  matching,
  maybe,
  objectAt,
  objects,
  openManifest,
  partAt,
  textAt,
  texts,
} from '@tiniestfox/kit/archive/manifest'
import { type Repository, stampOf } from '@tiniestfox/kit/archive/record'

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
  repository: Repository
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

/** The compressed copy of the study's files, which is what restoring one needs. */
export const SOURCE = 'source.tar.gz'

/** Where a round's page is, inside its record. */
export const pageFor = (round: string): string => `rounds/${round}.html`
/** Where a design's picture is, inside its record. */
export const pictureFor = (round: string, design: string): string =>
  `pictures/${round}/${design}.png`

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

/** A manifest, or an error saying what is wrong with it. */
export function parseRecord(manifest: string): StudyRecord {
  const { raw, format } = openManifest(manifest, { tool: 'atelier', format: FORMAT })
  const study = objectAt(raw, 'study')
  const repository = objectAt(raw, 'repository')
  return {
    format,
    study: {
      month: matching(study, 'month', (held) => MONTH.test(held)),
      slug: matching(study, 'slug', isName),
      title: textAt(study, 'title'),
    },
    repository: { owner: maybe(repository, 'owner'), name: textAt(repository, 'name') },
    commit: maybe(raw, 'commit'),
    archived: matching(raw, 'archived', isTime),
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
