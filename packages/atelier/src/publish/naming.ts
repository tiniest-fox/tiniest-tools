import {
  bucketFor as kitBucketFor,
  ownerName as kitOwnerName,
  repoName as kitRepoName,
  slug as kitSlug,
} from '@tiniestfox/kit/publish/naming'
import { phrase } from '../lib/phrase.ts'
import type { Round, Study } from '../lib/paths.ts'

/**
 * Where a published round lives, in terms every target agrees on.
 *
 * The point of standardising this is that the address is the artifact. Someone
 * who has seen one link can guess the next, a round keeps the same URL when it
 * is republished, and moving between providers changes the host and nothing
 * after it. All of that stops being true the moment each target invents its own
 * layout, which is why this file exists rather than a line in each of them.
 *
 * The repository, the owner and the bucket rule are the kit's, shared with
 * walkdown; what is atelier's is the prefix, the name an empty slug falls back
 * to, and the key, which is a study and a round. Every one of these is a link
 * already handed out, so `test/naming.test.ts` pins them.
 */

/**
 * The repository the round belongs to, from its remote. The kit's, with atelier's name as
 * what an empty one falls back to.
 */
export const repoName = (cwd: string): string => kitRepoName(cwd, 'atelier')

/** Lowercase, alphanumeric and hyphens; see the kit's. */
export const slug = (text: string): string => kitSlug(text, 'atelier')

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

/** The account or organisation the remote belongs to, or `null` without one; see the kit's. */
export const ownerName = (cwd: string): string | null => kitOwnerName(cwd, 'atelier')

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
 * The bucket a round is published to by default: one per owner, named by the kit's rule
 * under atelier's prefix. Throws for a name S3 would refuse, naming the flag that fixes it.
 */
export const bucketFor = (owner: string): string => kitBucketFor(PREFIX, owner)
