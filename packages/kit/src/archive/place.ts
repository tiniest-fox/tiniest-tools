// # Which place a repository archives to
//
// Read from the `"archive"` entry of a tool's committed config file, so a teammate, an agent
// and a new worktree all archive to the same place without being told.

import { addressProblem } from './git-address.ts'

/** A private R2 bucket. `account` is a Cloudflare account ID, needed when a login has several. */
export type BucketPlace = { in: 'r2'; bucket: string; account: string | null }

/** Hidden refs on a git remote. `remote` is null for the repository's own. */
export type RefsPlace = { in: 'refs'; remote: string | null }

/** Hidden refs in this clone, hidden refs on a git remote, or a private R2 bucket. */
export type Place = { in: 'local' } | RefsPlace | BucketPlace

/** Which of the three places an entry names. `file` is the one it was written in. */
export function readPlace(raw: Record<string, unknown>, file: string): Place {
  // A bucket came before the other two, so on its own it still means R2.
  if (raw['in'] === undefined) return readBucket(raw, file)
  if (raw['bucket'] !== undefined)
    throw new Error(`${file}: "archive" names a place with "in" and a "bucket" too — keep one`)
  if (raw['in'] === 'local') return { in: 'local' }
  if (raw['in'] !== 'refs')
    throw new Error(
      `${file}: "archive.in" must be "local" or "refs" — an R2 bucket is { "bucket": "<name>" }`,
    )
  const { remote } = raw
  if (remote !== undefined && typeof remote !== 'string')
    throw new Error(`${file}: "archive.remote" must be a git URL`)
  const problem = remote === undefined ? null : addressProblem(remote)
  if (problem !== null) throw new Error(`${file}: "archive.remote" ${problem}`)
  return { in: 'refs', remote: remote ?? null }
}

/** A name R2 would refuse is refused here. */
function readBucket(raw: Record<string, unknown>, file: string): BucketPlace {
  const { bucket, account } = raw
  if (typeof bucket !== 'string' || !isBucketName(bucket))
    throw new Error(
      `${file}: "archive.bucket" must be a bucket name — 3 to 63 lowercase letters, digits and hyphens`,
    )
  if (account !== undefined && (typeof account !== 'string' || account === ''))
    throw new Error(`${file}: "archive.account" must be a Cloudflare account ID`)
  return { in: 'r2', bucket, account: account ?? null }
}

/** Whether R2 would take this as a bucket's name. */
export const isBucketName = (text: string): boolean =>
  /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(text)
