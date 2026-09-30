import path from 'node:path'
import { git } from '../git.ts'

/*
 * The half of a published address every tool names the same way: which repository a page
 * belongs to, whose bucket it goes in, and what either may be spelled with. The key inside
 * the bucket is each tool's own — atelier's is a study and a round, walkdown's a pull
 * request — so it is not here.
 *
 * The point of standardising this much is that the address is the artifact. Someone who
 * has seen one link can guess the next, a page keeps the same URL when it is published
 * again, and moving between providers changes the host and nothing after it.
 *
 * Every name falls back to the tool's own when there is nothing left to name it after, so
 * the fallback is an argument: a tool's bucket must never be named after another tool.
 */

/**
 * Lowercase, alphanumeric and hyphens. The intersection of what the providers accept in a
 * bucket name, applied to every part so a key never has to be escaped and a bucket can be
 * named after a repository without checking first. `fallback` is what an empty result
 * becomes: the tool's name.
 */
export function slug(text: string, fallback: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || fallback
  )
}

/**
 * The repository `cwd` belongs to, as a slug.
 *
 * From the remote when there is one, because that is the name everybody on the team
 * shares — a directory is whatever one person happened to clone into, and two people
 * publishing the same page would otherwise write to two prefixes.
 *
 * `--git-common-dir` rather than `--show-toplevel`, because inside a worktree the toplevel
 * is the *worktree's* directory. Tools here create worktrees themselves, so a publish from
 * one would silently land under a different name — a bug that looks like nothing at all
 * until two people compare links.
 */
export function repoName(cwd: string, fallback: string): string {
  const remote = git(cwd, ['remote', 'get-url', 'origin'])
  if (remote !== null && remote !== '') {
    // Both shapes of remote end in the repository's name, with or without .git.
    const tail = remote
      .replace(/\.git$/, '')
      .split(/[/:]/)
      .at(-1)
    if (tail !== undefined && tail !== '') return slug(tail, fallback)
  }

  const common = git(cwd, ['rev-parse', '--git-common-dir'])
  if (common !== null && common !== '')
    return slug(path.basename(path.dirname(path.resolve(cwd, common))), fallback)

  return slug(path.basename(cwd), fallback)
}

/**
 * The account or organisation the remote belongs to, or `null` without one.
 *
 * Everything before the repository and after the host, so `acme/checkout` gives `acme` and
 * a nested GitLab group gives `group-subgroup`. That is the part that is globally unique
 * and the part a team shares — the repository adds nothing to uniqueness and would cost a
 * bucket, a public hostname and a setup each.
 */
export function ownerName(cwd: string, fallback: string): string | null {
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
  return owner.length === 0 ? null : slug(owner.join('-'), fallback)
}

/**
 * S3 forbids these at the end of a bucket name; each is reserved for something else it can
 * address. R2 has no such rule — but a name that works on one and not the other is not a
 * shared naming scheme, so the strictest ruleset wins or the standardisation is a fiction.
 */
const RESERVED_TAILS = ['-s3alias', '--ol-s3', '--x-s3', '--table-s3', '.mrap', '-an']

/** S3's ceiling, and the only length anything here has to fit inside. */
const MAX_BUCKET = 63

/**
 * The bucket a tool publishes an owner's pages to by default: `<prefix>--<owner>`, where
 * the prefix is the tool's, so two tools never share a namespace.
 *
 * **One per owner, not per repository.** The owner is what is globally unique, so it is
 * all the name needs to stop a stranger holding it — and on R2 the public hostname is a
 * property of the *bucket*, so one per repository would mean a different
 * `pub-<hash>.r2.dev` for every repository and the one-time setup repeated each time. One
 * bucket gives one hostname and one setup, with repositories kept apart by the key
 * instead. Expiry survives that: both providers scope lifecycle rules by key prefix, so a
 * repository can still be given its own.
 *
 * Throws rather than mangling. A name S3 will refuse is better said now, in a sentence
 * naming the flag that fixes it, than sent and rejected with an API error nobody can act
 * on — and quietly altering somebody's bucket name to make it legal is worse than either.
 */
export function bucketFor(prefix: string, owner: string): string {
  const name = `${prefix}--${owner}`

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
