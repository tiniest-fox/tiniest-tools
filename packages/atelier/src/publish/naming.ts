import { execFileSync } from 'node:child_process'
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
export function repoName(cwd: string): string {
  const git = (args: string[]): string | null => {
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

  const remote = git(['remote', 'get-url', 'origin'])
  if (remote !== null && remote !== '') {
    // Both shapes of remote end in the repository's name, with or without .git.
    const tail = remote
      .replace(/\.git$/, '')
      .split(/[/:]/)
      .at(-1)
    if (tail !== undefined && tail !== '') return slug(tail)
  }

  const common = git(['rev-parse', '--git-common-dir'])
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
 */
export function keyFor(repo: string, study: Study, round: Round): string {
  return `${repo}/${slug(study.slug)}-${slug(round.name)}.html`
}

/**
 * The bucket, and the one piece of this that cannot be standardised.
 *
 * **S3 bucket names are globally unique; R2's are per account.** So a shared
 * default like `atelier-exports` is fine on R2 and will simply be taken on S3 —
 * by a stranger, years ago. A target that can default it says so; the rest have
 * to be told, and being told is not a failure of the design.
 */
export const DEFAULT_BUCKET = 'atelier-exports'
