import fs from 'node:fs'
import path from 'node:path'

/** atelier's per-repo settings, which is where a decision like this belongs. */
const CONFIG = 'atelier.config.json'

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
