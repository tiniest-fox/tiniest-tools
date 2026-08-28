import { execFileSync } from 'node:child_process'
import { phrase } from '../lib/phrase.ts'
import path from 'node:path'
import type { Round, Study } from '../lib/paths.ts'

/**
 * Where a published round lives, in terms every target agrees on.
 *
 * The point of standardising this is that the address is the artifact. Someone
 * who has seen one link can guess the next, a round keeps the same URL when it
 * is republished, and moving between providers changes the host and nothing
 * after it. All of that stops being true the moment each target invents its own
 * layout, which is why this file exists rather than a line in each of them.
 */

/**
 * The repository the round belongs to.
 *
 * From the remote when there is one, because that is the name everybody on the
 * team shares — a directory is whatever one person happened to clone into, and
 * two people publishing the same round would otherwise write to two prefixes.
 *
 * `--git-common-dir` rather than `--show-toplevel`, because inside a worktree
 * the toplevel is the *worktree's* directory. atelier creates worktrees itself,
 * so a publish from one would silently land under a different name — a bug that
 * looks like nothing at all until two people compare links.
 */
/** git, or `null` when it fails — which includes "there is no remote". */
function git(cwd: string, args: string[]): string | null {
  try {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    return null
  }
}

export function repoName(cwd: string): string {
  const remote = git(cwd, ['remote', 'get-url', 'origin'])
  if (remote !== null && remote !== '') {
    // Both shapes of remote end in the repository's name, with or without .git.
    const tail = remote
      .replace(/\.git$/, '')
      .split(/[/:]/)
      .at(-1)
    if (tail !== undefined && tail !== '') return slug(tail)
  }

  const common = git(cwd, ['rev-parse', '--git-common-dir'])
  if (common !== null && common !== '')
    return slug(path.basename(path.dirname(path.resolve(cwd, common))))

  return slug(path.basename(cwd))
}

/**
 * Lowercase, alphanumeric and hyphens. The intersection of what the providers
 * accept in a bucket name, applied to every part so a key never has to be
 * escaped and a bucket can be named after a repository without checking first.
 */
export function slug(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'atelier'
  )
}

/**
 * The object's path inside the bucket.
 *
 * The repository first, so one bucket can hold every repository a team runs
 * atelier in without their rounds colliding — and so the prefix is something a
 * lifecycle rule can be scoped to, which is how a whole repository's exports get
 * an expiry without naming them one by one.
 *
 * The month is left out. Two rounds of the same study in different months would
 * collide, which is the same trade `outFile` makes for the file on disk, and for
 * the same reason: every other link stays readable.
 *
 * `design` is the standalone export — one design with no gallery around it. It
 * lands beside the round's own rather than beneath it, and it cannot collide with
 * `shotKeyFor`'s identical stem because that one is a `.png`.
 */
export function keyFor(repo: string, study: Study, round: Round, design?: string): string {
  const named = design === undefined ? slug(round.name) : `${slug(round.name)}-${slug(design)}`
  return `${repo}/${slug(study.slug)}-${named}.html`
}

/**
 * One shot's path inside the bucket.
 *
 * Beside the round's own export rather than beneath it: the same repository
 * prefix, the same `<study>-<round>` stem, then which design and `.png`.
 * Somebody holding the link to a round can work out the link to a picture of one
 * of its designs, which is the whole reason both keys are built in this file
 * instead of at the two call sites.
 *
 * `stem` is the filename `shot` already settled on, without its extension. That
 * is what carries a `--specimen` or `--sweep` qualifier through to the bucket,
 * and it is what stops a sheet and a single specimen of the same design
 * overwriting each other up there the way the suffix stops them doing it on disk.
 */
export function shotKeyFor(repo: string, study: Study, round: Round, stem: string): string {
  return `${repo}/${slug(study.slug)}-${slug(round.name)}-${slug(stem)}.png`
}

/** What every default bucket is called, before the owner is appended. */
const PREFIX = 'atelier-exports'

/**
 * S3 forbids these at the end of a bucket name; each is reserved for something
 * else it can address. R2 has no such rule — but a name that works on one and
 * not the other is not a shared naming scheme, so the strictest ruleset wins or
 * the standardisation is a fiction.
 */
const RESERVED_TAILS = ['-s3alias', '--ol-s3', '--x-s3', '--table-s3', '.mrap', '-an']

/** S3's ceiling, and the only length anything here has to fit inside. */
const MAX_BUCKET = 63

/**
 * The account or organisation the remote belongs to, or `null` without one.
 *
 * Everything before the repository and after the host, so `acme/checkout` gives
 * `acme` and a nested GitLab group gives `group-subgroup`. That is the part that
 * is globally unique and the part a team shares — the repository adds nothing to
 * uniqueness and would cost a bucket, a public hostname and a setup each.
 */
export function ownerName(cwd: string): string | null {
  const remote = git(cwd, ['remote', 'get-url', 'origin'])
  if (remote === null || remote === '') return null

  const parts = remote
    .replace(/\.git$/, '')
    .replace(/^[a-z+]+:\/\//i, '')
    .replace(/^[^@]+@/, '')
    .split(/[:/]/)
    .filter((part) => part !== '')

  // host, then owner…, then repository. Both ends are dropped.
  const owner = parts.slice(1, -1)
  return owner.length === 0 ? null : slug(owner.join('-'))
}

/**
 * How many words name a bucket that has no owner to be named after.
 *
 * Three, where a password takes four, and the difference is the point: a bucket
 * name is a namespace, not a secret. It has to be unlikely to collide with a
 * stranger's, which 12.9 bits a word settles at three, and it has to be short
 * enough to sit in a URL. Nobody is guessing it to get in — the gate does that
 * job, and the bucket being found is not the same as it being readable.
 */
const BUCKET_WORDS = 3

/**
 * A bucket name for a repository with no remote.
 *
 * **Generated once and written down, never re-rolled.** A fresh name per publish
 * would leave a new bucket behind every time and scatter the links across them,
 * so this is only half the feature — `rememberBucket` is the other half, and one
 * without the other is worse than neither.
 *
 * Refusing was the previous behaviour and it was too strict. The objection was
 * that a name nobody can keep is worse than an error, which is true of a
 * guessable default like `atelier-exports` and not true of this: it is unique,
 * it is in the account that made it, and it is recorded. There is also nobody to
 * disagree with — a repository with no remote has no collaborators, because
 * there is nothing for them to clone.
 */
export function inventBucket(): string {
  return `${PREFIX}--${phrase(BUCKET_WORDS)}`
}

/**
 * The bucket a round is published to by default.
 *
 * **One per owner, not per repository.** The owner is what is globally unique,
 * so it is all the name needs to stop a stranger holding it — and on R2 the
 * public hostname is a property of the *bucket*, so one per repository would
 * mean a different `pub-<hash>.r2.dev` for every repository and the one-time
 * setup repeated each time. One bucket gives one hostname and one setup, with
 * repositories kept apart by the key instead. Expiry survives that: both
 * providers scope lifecycle rules by key prefix, so a repository can still be
 * given its own.
 *
 * Throws rather than mangling. A name S3 will refuse is better said now, in a
 * sentence naming the flag that fixes it, than sent and rejected with an API
 * error nobody can act on — and quietly altering somebody's bucket name to make
 * it legal is worse than either.
 */
export function bucketFor(owner: string): string {
  const name = `${PREFIX}--${owner}`

  if (name.length > MAX_BUCKET) {
    throw new Error(
      `"${name}" is ${String(name.length)} characters and a bucket may be ${String(MAX_BUCKET)} — pass --bucket <name>`,
    )
  }
  const tail = RESERVED_TAILS.find((reserved) => name.endsWith(reserved))
  if (tail !== undefined) {
    throw new Error(`"${name}" ends with "${tail}", which S3 reserves — pass --bucket <name>`)
  }
  return name
}
