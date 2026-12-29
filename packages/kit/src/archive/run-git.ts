// # Running git for the archive
//
// Git with bytes in and out, never waiting for a password, and its failures read as the
// reasons a tool's commands and pages already know how to show.

import { execFile } from 'node:child_process'
import { git } from '../git.ts'
import { StoreError } from '../publish/private-store.ts'
import { withoutLogins } from './git-address.ts'

/** What git answered. `err` has had any login taken out of it. */
export type Said = { ok: boolean; out: Buffer; err: string; late: boolean }

/** What a run can be given beyond its arguments. `patience` is in milliseconds. */
export type RunOptions = {
  input?: Buffer | string
  env?: Record<string, string>
  patience?: number
}

/** Runs git, answering for a failure rather than throwing it. */
export function runGit(cwd: string, args: string[], options: RunOptions = {}): Promise<Said> {
  const { input, env, patience = 0 } = options
  return new Promise((settle) => {
    const child = execFile(
      'git',
      args,
      {
        cwd,
        encoding: 'buffer',
        maxBuffer: Infinity,
        timeout: patience,
        // Its messages are read below, so they have to be the ones it was written with.
        env: { ...process.env, ...env, LC_ALL: 'C' },
      },
      (err, out, said) => {
        settle({
          ok: err === null,
          out,
          err: withoutLogins(said.toString('utf8').trim() || (err?.message ?? '')),
          late: err?.killed === true,
        })
      },
    )
    // Git can refuse and leave before it has read everything; its answer says why.
    child.stdin?.on('error', () => {})
    child.stdin?.end(input ?? '')
  })
}

/** Runs git on this clone alone, where a failure is something to change here. */
export async function localGit(cwd: string, args: string[], input?: Buffer | string) {
  const said = await runGit(cwd, args, input === undefined ? {} : { input })
  if (!said.ok) throw new StoreError('refused', `git ${args[0] ?? ''} failed — ${gist(said.err)}`)
  return said.out
}

// ## Asking nobody for a password
//
// These commands are often an agent's, and a page's have no terminal at all, so a prompt is a
// hang. A login git already holds still works.

/** The environment in which git fails where it would have asked. */
export function unasking(cwd: string): Record<string, string> {
  const own = process.env['GIT_SSH_COMMAND'] ?? git(cwd, ['config', 'core.sshCommand']) ?? ''
  const quiet = {
    GIT_TERMINAL_PROMPT: '0',
    // Empty rather than unset: git then looks no further for a program to ask with.
    GIT_ASKPASS: '',
    SSH_ASKPASS: '',
    SSH_ASKPASS_REQUIRE: 'never',
    GCM_INTERACTIVE: 'never',
  }
  // Another ssh program, which may not know these options. It is left as the person set it.
  if (/plink|putty/i.test(own) || (own === '' && (process.env['GIT_SSH'] ?? '') !== '')) {
    return quiet
  }
  const ssh = own === '' ? 'ssh' : own
  return { ...quiet, GIT_SSH_COMMAND: `${ssh} -o BatchMode=yes -o ConnectTimeout=20` }
}

// ## Why it failed

const UNREACHED =
  /could not resolve|failed to connect|couldn't connect|connection (timed out|refused|reset|closed)|operation timed out|network is (unreachable|down)|no route to host|temporary failure in name|early eof|unexpected disconnect/i

const NO_LOGIN =
  /authentication failed|could not read (username|password)|terminal prompts disabled|permission denied \(|invalid username or (password|token)|too many authentication failures/i

/** Git's complaint about a remote, as something to branch on. `tool` is who was asking. */
export function remoteFailure({ err, late }: Said, repository: string, tool: string): StoreError {
  if (late) return new StoreError('offline', `${repository} took too long to answer git`)
  if (NO_LOGIN.test(err)) {
    return new StoreError(
      'logged-out',
      `git could not log in to ${repository}, and ${tool} never asks for a password. Log in to it with git first — ${gist(err)}`,
    )
  }
  if (UNREACHED.test(err)) {
    return new StoreError('offline', `git could not reach ${repository} — ${gist(err)}`)
  }
  return new StoreError('refused', `${repository} refused git — ${gist(err)}`)
}

/** The first line that says something: git puts the cause before its general advice. */
export const gist = (text: string): string =>
  text
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line !== '' && !/^(warning|hint|to |command failed)/i.test(line)) ??
  'it gave no reason'
