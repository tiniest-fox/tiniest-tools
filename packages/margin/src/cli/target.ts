import { asString, type Flags } from '@tiniestfox/kit/args'
import { mergeBase, resolveCommit } from '@tiniestfox/kit/diff'
import { UsageError } from '@tiniestfox/kit/errors'
import path from 'node:path'
import { ghIn, prView, type PrView } from '../ref/gh.ts'
import { git } from '../ref/git.ts'
import { recordDir, repoRoot } from '../ref/place.ts'

/*
 * What the author's commands work against: the repository, the record folder, and the
 * pull request's diff from the merge base to local HEAD. The base comes from `--base`, or
 * from the pull request `gh` finds for the branch (or the number given), as the remote's
 * copy of its base branch.
 */

export interface Target {
  readonly repo: string
  readonly dir: string
  /** The merge base of the base and HEAD. */
  readonly base: string
  /** Local HEAD, a full SHA. */
  readonly head: string
  readonly remote: string
  /** The pull request, when `gh` was asked; null when `--base` made it unnecessary. */
  readonly pr: PrView | null
}

export const DEFAULT_REMOTE = 'origin'

/** A pull request number as written on the command line. */
export function prNumber(written: string | undefined): number | undefined {
  if (written === undefined) return undefined
  const n = Number(written.replace(/^#/, ''))
  if (!Number.isInteger(n) || n < 1) throw new UsageError(`${written} is not a pull request number`)
  return n
}

export async function targetOf(
  flags: Flags,
  positional: readonly string[],
  cwd: string,
  needPr: boolean,
): Promise<Target> {
  // `push` asks for the pull request, and fetches its base so the check runs against the
  // base as the remote has it now; `diff` and `check` read the copy already here.
  const [written, ...extra] = positional
  if (extra.length > 0) throw new UsageError('takes one pull request number at most')
  const repo = repoRoot(cwd)
  const remote = asString(flags['remote']) ?? DEFAULT_REMOTE
  const named = asString(flags['base'])
  const pr = needPr || named === undefined ? await prView(ghIn(repo), prNumber(written)) : null
  if (needPr && named === undefined && pr !== null) {
    const tracking = `refs/remotes/${remote}/${pr.baseRefName}`
    git(repo, ['fetch', '--no-tags', '-q', remote, `+refs/heads/${pr.baseRefName}:${tracking}`])
  }
  const baseRef = named ?? `${remote}/${pr?.baseRefName ?? ''}`
  const head = resolveCommit(repo, 'HEAD')
  const base = mergeBase(repo, resolveCommit(repo, baseRef), head)
  const dirFlag = asString(flags['dir'])
  const dir = dirFlag === undefined ? recordDir(repo) : path.resolve(cwd, dirFlag)
  return { repo, dir, base, head, remote, pr }
}
