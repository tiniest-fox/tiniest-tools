// # Making a record
//
// Everything a record holds, gathered before any of it is sent. The experiment is only read.

import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fingerprintOf } from '@tiniestfox/kit/archive/contents'
import {
  author,
  type Built,
  MANIFEST,
  type Part,
  type Repository,
} from '@tiniestfox/kit/archive/record'
import { git } from '@tiniestfox/kit/git'
import { formatOf } from '../exhibit/files.ts'
import { FILES } from '../experiment/format.ts'
import { hashFile } from '../experiment/hash.ts'
import { loadExperiment } from '../experiment/load.ts'
import { stripOf } from '../page/stages.ts'
import { type Contents, contentsOf } from './contents.ts'
import { type ExperimentRecord, FORMAT, partFor, type RecordedFile } from './record.ts'

const TYPES = { csv: 'text/csv; charset=utf-8', jsonl: 'application/x-ndjson' } as const

/** The type a bucket stores a file under. */
const typeOf = (file: string): string => {
  const format = formatOf(file)
  return format === null ? 'application/octet-stream' : TYPES[format]
}

/** Everything about the files that would show one was written meanwhile. */
const stateOf = ({ files, leftOut }: Contents): string => JSON.stringify([files, leftOut])

/** One hash for a set of files: the same for the same paths holding the same bytes. */
const fingerprint = (files: readonly Pick<RecordedFile, 'path' | 'hash'>[]): string =>
  fingerprintOf(Object.fromEntries(files.map((one) => [one.path, one.hash])))

/** The fingerprint a record made now would have. */
export const fingerprintHere = (dir: string): string =>
  fingerprint(
    contentsOf(dir).files.map((one) => ({
      path: one.path,
      hash: hashFile(path.join(dir, one.path)),
    })),
  )

/** What a manifest says beside its files, which whoever agrees to a record is shown first. */
export type About = Omit<ExperimentRecord, 'files' | 'leftOut' | 'fingerprint'>

/** What a record made now would say of the experiment, and of whoever is archiving it. */
export function aboutOf(
  root: string,
  { dir, name }: { dir: string; name: string },
  repository: Repository,
): About {
  const { view } = loadExperiment(dir, name)
  return {
    format: FORMAT,
    experiment: { name, title: view.title },
    repository,
    commit: git(root, ['rev-parse', 'HEAD']),
    archived: new Date().toISOString(),
    by: author(root),
    stages: stripOf(view).map(({ p, tone, current }) => ({
      id: p.id,
      title: p.title,
      tone,
      current,
    })),
  }
}

/** Gathers one experiment's record. */
export function buildRecord(
  root: string,
  subject: { dir: string; name: string },
  repository: Repository,
): Built<ExperimentRecord> {
  const { dir, name } = subject
  const contents = contentsOf(dir)
  const files: RecordedFile[] = []
  const parts: Part[] = []
  for (const one of contents.files) {
    // Hashed from the bytes that are sent, so the two can never disagree.
    const body = fs.readFileSync(path.join(dir, one.path))
    const hash = createHash('sha256').update(body).digest('hex')
    files.push({ path: one.path, hash, size: body.length, executable: one.executable })
    parts.push({ at: partFor(one.path), body, type: typeOf(one.path) })
  }
  const about = aboutOf(root, subject, repository)
  // A run writes its tables one after another, and a record of half of them is kept for good.
  if (stateOf(contentsOf(dir)) !== stateOf(contents)) {
    throw new Error(`${name} changed while it was being archived — run it again`)
  }

  const record: ExperimentRecord = {
    ...about,
    files,
    leftOut: contents.leftOut,
    fingerprint: fingerprint(files),
  }
  const manifest: Part = {
    at: MANIFEST,
    body: Buffer.from(`${JSON.stringify(record, null, 2)}\n`),
    type: 'application/json',
  }
  return { record, parts, manifest }
}

/** Why a folder is not an experiment a record can be made of, or null when it is. */
export const notAnExperiment = (dir: string): string | null =>
  fs.existsSync(path.join(dir, FILES.experiment)) ? null : `it has no ${FILES.experiment}`
