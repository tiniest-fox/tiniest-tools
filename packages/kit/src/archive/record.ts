// # What every tool's records share
//
// A record is one piece of a tool's work as it stood at a moment: a manifest, and the parts
// the manifest names. It is never changed once stored. What a manifest says and which parts
// there are is each tool's own; what is here is as much as storing and listing them needs.

import os from 'node:os'
import { git } from '../git.ts'

/** What a tool's archive is called: on git, and in what a person is told. */
export type ArchivingTool = {
  /**
   * The tool's command. Its refs are kept under `refs/<name>/` and signed with it, so one
   * tool never lists another's records, and it can never change once a record is stored.
   */
  name: string
  /** The committed file that names the archive, from the repository's root. */
  config: string
  /**
   * The part every record has and is worth nothing without. A git ref is created with all of a
   * record on it, so a listing there names this one part to stand for the rest.
   */
  core: string
}

/** The least a tool's manifest says: when it was archived, as an ISO time. */
export type Dated = { archived: string }

/** How one tool's records are read and filed. */
export type RecordKind<R extends Dated> = {
  /** Reads a manifest, throwing what is wrong with one it cannot. */
  parse: (manifest: string) => R
  /** Where a record is filed among its repository's, ending in a slash. */
  addressOf: (record: R) => string
}

/** One object to store, by its path inside the record. */
export type Part = { at: string; body: Buffer; type: string }

/** A record ready to send: what its manifest says, the parts that names, and the manifest. */
export type Built<R extends Dated = Dated> = { record: R; parts: Part[]; manifest: Part }

/** Where the manifest is, inside every record. */
export const MANIFEST = 'manifest.json'

// ## Addresses
//
// Whatever the tool files a record under, then its time, all under `<owner>/<repo>/` wherever
// several repositories share a place. So a repository's records are one prefix.

/** The repository a record belongs to, as slugs. The owner is null for one with no remote. */
export type Repository = { owner: string | null; name: string }

/** What every one of a repository's records starts with, in a place it shares. */
export const repositoryPrefix = (owner: string, name: string): string => `${owner}/${name}/`

/** The time as an address writes it: ISO, without the punctuation. */
export const stampOf = (archived: string): string => archived.replace(/[:.]/g, '')

/** The records whose time starts as `when` does, however it is punctuated. */
export function takenAt<R extends Dated>(records: R[], when: string): R[] {
  const start = stampOf(when)
  return records.filter(({ archived }) => stampOf(archived).startsWith(start))
}

/** Who is archiving, as they sign their commits, or as they log in to this machine. */
export function author(root: string): string {
  const name = git(root, ['config', 'user.name'])
  return name === null || name === '' ? os.userInfo().username : name
}
