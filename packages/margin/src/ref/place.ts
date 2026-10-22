import path from 'node:path'
import { git } from './git.ts'

/*
 * Where the author's agent writes a record: `margin/<branch>/` inside the repository's git
 * directory. A folder in the working tree could be committed into the very pull request it
 * describes; under `.git/` nothing can stage it. The common git directory is used, so every
 * worktree of the repository finds a branch's record in one place.
 */

/** The repository's top directory, from anywhere inside it. */
export function repoRoot(cwd: string): string {
  try {
    return git(cwd, ['rev-parse', '--show-toplevel'])
  } catch {
    throw new Error(`${cwd} is not inside a git repository`)
  }
}

/** The branch checked out, or null when HEAD is detached. */
export function currentBranch(repo: string): string | null {
  try {
    return git(repo, ['symbolic-ref', '--short', '-q', 'HEAD'])
  } catch {
    return null
  }
}

/** The record folder for the branch checked out. */
export function recordDir(repo: string): string {
  const branch = currentBranch(repo)
  if (branch === null)
    throw new Error('HEAD is detached: check out the branch, or name the folder with --dir')
  const common = path.resolve(repo, git(repo, ['rev-parse', '--git-common-dir']))
  return path.join(common, 'margin', branch)
}
