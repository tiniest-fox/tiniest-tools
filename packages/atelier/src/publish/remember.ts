// # The bucket a repository publishes to

import fs from 'node:fs'
import path from 'node:path'
import { CONFIG, readUserConfig } from '../lib/hostConfig.ts'
import { bucketFor, ownerName } from './naming.ts'

/**
 * The bucket this repository publishes to, once anything has decided one.
 *
 * Kept in `.atelier/atelier.config.json` rather than beside the exports, and the
 * distinction is the whole reason this file exists. `.atelier/.exports/` is in
 * `init`'s derived list — always ignored, safe to delete, rebuilt on demand. A
 * bucket name is none of those things: losing it does not cost a rebuild, it
 * orphans a bucket and moves every future link somewhere else. It is a setting,
 * like the aliases already in that file, and it survives a repository that
 * commits `.atelier/` the same way they do.
 */
export function rememberedBucket(dir: string): string | null {
  const file = path.join(dir, CONFIG)
  if (!fs.existsSync(file)) return null

  let parsed: unknown
  try {
    parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    // A config this cannot read is `readUserConfig`'s to complain about, in the
    // sentence it already has for it. Publishing does not get a second opinion.
    return null
  }

  if (typeof parsed !== 'object' || parsed === null || !('publish' in parsed)) return null
  const publish = parsed.publish
  if (typeof publish !== 'object' || publish === null || !('bucket' in publish)) return null
  return typeof publish.bucket === 'string' && publish.bucket !== '' ? publish.bucket : null
}

/**
 * Write the bucket down, leaving everything else in the file alone.
 *
 * Read, amend, write — rather than serialising a config object this module
 * understands only one key of. Anything else in there belongs to somebody else
 * and would be silently dropped by a rewrite, which is a bad way to find out
 * your aliases are gone.
 */
export function rememberBucket(dir: string, bucket: string): void {
  const file = path.join(dir, CONFIG)

  let held: Record<string, unknown> = {}
  if (fs.existsSync(file)) {
    try {
      const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'))
      if (typeof parsed === 'object' && parsed !== null) held = { ...parsed }
    } catch {
      // Same as above: not this module's error to raise, and overwriting a file
      // that failed to parse would destroy whatever was wrong with it before
      // anyone could look.
      return
    }
  }

  held['publish'] = { bucket }
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(file, `${JSON.stringify(held, null, 2)}\n`)
}

/**
 * The bucket a publish from this repository would use, when anything has
 * already decided one: the owner's, named after the git remote, else the one
 * written down here. Null means a publish would have to invent one — which is
 * the command's to do and to say, so a dev server asking ahead of the
 * confirmation can name the bucket without creating it.
 *
 * Throws for an owner S3 would refuse, in the sentence naming the flag that
 * fixes it; the answer to that is the same wherever it is asked.
 */
export function knownBucket(cwd: string, dir: string): string | null {
  const owner = ownerName(cwd)
  if (owner !== null) return bucketFor(owner)
  return rememberedBucket(dir)
}

/**
 * Why this bucket cannot be published to, when it is the one this repository archives to.
 *
 * Publishing makes a bucket readable by anyone, and the archive holds every round of every
 * study. The kit refuses to open any private bucket that already exists; this says it in
 * terms of the archive, and before the bucket exists too.
 */
export function archiveClash(dir: string, bucket: string): string | null {
  const { archive } = readUserConfig(dir)
  if (archive?.in !== 'r2' || archive.bucket !== bucket) return null
  return (
    `"${bucket}" is this repository's archive, and publishing would make every record in it ` +
    `readable by anyone — publish to another bucket with --bucket <name>`
  )
}
