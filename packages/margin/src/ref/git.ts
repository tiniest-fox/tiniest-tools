import { execFileSync } from 'node:child_process'

/*
 * git for the transport, which writes objects and refs and talks to a remote: its output
 * trimmed, or an error carrying git's own complaint, since a failed push or fetch is the
 * person's to read. The kit's `git` answers questions git may have no answer to and drops
 * the complaint; the kit's `diff` reads hunks. Neither fits a command that must say why.
 */
export function git(repo: string, args: readonly string[], input?: string): string {
  try {
    return execFileSync('git', ['-C', repo, ...args], {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      ...(input === undefined
        ? { stdio: ['ignore', 'pipe', 'pipe'] }
        : { input, stdio: ['pipe', 'pipe', 'pipe'] }),
    }).trim()
  } catch (err) {
    const stderr = err instanceof Error && 'stderr' in err ? String(err.stderr).trim() : ''
    throw new Error(`git ${args[0] ?? ''} failed${stderr === '' ? '' : `: ${stderr}`}`, {
      cause: err,
    })
  }
}
