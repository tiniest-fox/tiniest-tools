// # What a record is
//
// One experiment as it stood when it was archived: a manifest, and each of its files as itself
// under `files/`. Never compressed together, so git stores an unchanged table once however
// often the experiment is archived. A record is never changed once stored, so this is a format
// somebody will read years later: add a field, never change one.

import {
  isInside,
  isTime,
  matching,
  maybe,
  objectAt,
  objects,
  openManifest,
  textAt,
} from '@tiniestfox/kit/archive/manifest'
import { type RecordKind, type Repository, stampOf } from '@tiniestfox/kit/archive/record'
import { NAME } from '../experiment/format.ts'
import { SEGMENT_TONES, type RecordedStage } from '../experiment/model.ts'

/** What this stillroom writes. A record with a higher number was written by a newer one. */
export const FORMAT = 1

/** One file a record holds. */
export type RecordedFile = {
  /** Its path in the experiment. */
  path: string
  /** The SHA-256 of its contents. */
  hash: string
  size: number
  /** Whether it could be run, which a pipeline step may do and git's plain blobs do not keep. */
  executable: boolean
}

/** The manifest: enough to draw a row of the index, and to know what fetching the rest brings. */
export type ExperimentRecord = {
  format: number
  experiment: { name: string; title: string }
  /** What the repository was called then. The owner is null for one that had no remote. */
  repository: Repository
  /** The commit the checkout was at, or null outside one. */
  commit: string | null
  /** When it was archived, as an ISO time. */
  archived: string
  by: string
  stages: RecordedStage[]
  files: RecordedFile[]
  /** Files the experiment had that the record went without, with the size of each. */
  leftOut: { path: string; size: number }[]
  /** One hash over `files`, so a record and an experiment can be compared at a glance. */
  fingerprint: string
}

// ## Addresses

/** Where one of the experiment's files is, inside its record. */
export const partFor = (file: string): string => `files/${file}`

/** What every record of one experiment is filed under. */
export const experimentPrefix = (name: string): string => `${name}/`

/** The name that means exactly this record, as every command takes it. */
export const recordRef = ({ experiment, archived }: ExperimentRecord): string =>
  `${experiment.name}@${stampOf(archived)}`

// ## Which files
//
// The two names stillroom already skips when it hashes a take. Leaving out what is hidden leaves
// out the response cache, a `.env` and what stillroom itself remembers about archiving.

/** Whether a file or folder of this name is never in a record, at any depth. */
export const isSkipped = (name: string): boolean => name.startsWith('.') || name === '__pycache__'

/** Whether a record can hold a file at this path: inside the experiment, and nothing skipped. */
export const isRecordable = (file: string): boolean =>
  isInside(file) && !file.split('/').some(isSkipped)

// ## Reading one back
//
// A manifest comes from a place other people write to, and opening a record turns what it says
// into paths on this disk. So each name is checked here, once.

/** A whole number of bytes. */
function sizeAt(raw: Record<string, unknown>): number {
  const held = raw['size']
  if (typeof held !== 'number' || !Number.isSafeInteger(held) || held < 0) {
    throw new Error('"size" is missing')
  }
  return held
}

/** The entries of a list the manifest has to have. */
function listAt(raw: Record<string, unknown>, key: string): Record<string, unknown>[] {
  if (!Array.isArray(raw[key])) throw new Error(`"${key}" is missing`)
  return objects(raw[key])
}

/** One stage, checked. */
function stageFrom(raw: Record<string, unknown>): RecordedStage {
  const tone = SEGMENT_TONES.find((one) => one === raw['tone'])
  if (tone === undefined) throw new Error('"tone" is missing')
  return {
    id: matching(raw, 'id', (held) => NAME.test(held)),
    title: textAt(raw, 'title'),
    tone,
    current: raw['current'] === true,
  }
}

/** A manifest, or an error saying what is wrong with it. */
function parse(manifest: string): ExperimentRecord {
  const { raw, format } = openManifest(manifest, { tool: 'stillroom', format: FORMAT })
  const experiment = objectAt(raw, 'experiment')
  const repository = objectAt(raw, 'repository')
  return {
    format,
    experiment: {
      name: matching(experiment, 'name', (held) => NAME.test(held)),
      title: textAt(experiment, 'title'),
    },
    repository: { owner: maybe(repository, 'owner'), name: textAt(repository, 'name') },
    commit: maybe(raw, 'commit'),
    archived: matching(raw, 'archived', isTime),
    by: textAt(raw, 'by'),
    stages: listAt(raw, 'stages').map(stageFrom),
    files: listAt(raw, 'files').map((one) => ({
      path: matching(one, 'path', isRecordable),
      hash: textAt(one, 'hash'),
      size: sizeAt(one),
      executable: one['executable'] === true,
    })),
    leftOut: listAt(raw, 'leftOut').map((one) => ({
      path: matching(one, 'path', isRecordable),
      size: sizeAt(one),
    })),
    fingerprint: textAt(raw, 'fingerprint'),
  }
}

/** An experiment's record, as the kit files and lists one. */
export const EXPERIMENTS: RecordKind<ExperimentRecord> = {
  parse,
  addressOf: ({ experiment, archived }) =>
    `${experimentPrefix(experiment.name)}${stampOf(archived)}/`,
}
