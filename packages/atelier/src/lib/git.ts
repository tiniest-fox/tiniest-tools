import { execFileSync } from 'node:child_process'

/**
 * git's output, trimmed, or `null` when it fails — which includes "this is not a repo"
 * and "there is no remote". Every caller here is asking a question git may have no answer
 * to, and none of them wants git's complaint on the terminal, so stderr goes nowhere.
 */
export function git(cwd: string, args: string[]): string | null {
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
