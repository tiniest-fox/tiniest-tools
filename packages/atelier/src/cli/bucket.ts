import { inventBucket } from '../publish/naming.ts'
import { archiveClash, knownBucket, rememberBucket } from '../publish/remember.ts'

/**
 * Which bucket a publish writes to.
 *
 * `--bucket` first, because it is the answer to every case the default cannot
 * serve: a name already held by a stranger, an owner S3 will not accept, a team
 * that keeps its exports somewhere decided years ago.
 *
 * Without a remote there is no owner, and a default with no owner in it is
 * `atelier-exports` — a name so guessable that on S3's global namespace it is
 * either already taken or about to be, by someone who is not you. So a name is
 * invented rather than demanded, and written down, because the half of this that
 * matters is that the *same* one comes back tomorrow.
 *
 * It lives here rather than in `publish/` for one reason: it talks. Inventing a
 * bucket is a thing the person running the command has to be told about, and
 * `.oxlintrc.json` keeps `no-console` on outside `src/cli` precisely so that
 * nothing under `publish/` can decide on its own what is worth printing.
 *
 * Whichever way the name was settled, it is never the archive's: every publish passes
 * through here, so this is where that is refused.
 */
export function bucketFrom(flag: string | undefined, cwd: string, dir: string): string {
  const bucket = settledBucket(flag, cwd, dir)
  const clash = archiveClash(dir, bucket)
  if (clash !== null) throw new Error(clash)
  return bucket
}

function settledBucket(flag: string | undefined, cwd: string, dir: string): string {
  if (flag !== undefined && flag !== '') return flag

  const held = knownBucket(cwd, dir)
  if (held !== null) return held

  // No remote, so no owner — and no collaborators either, since there is
  // nothing for anyone to clone.

  const made = inventBucket()
  rememberBucket(dir, made)
  console.log(`\n  no git remote, so this repo gets a bucket of its own:`)
  console.log(`    ${made}`)
  console.log(`  written to .atelier/atelier.config.json — it will not change again`)
  return made
}
