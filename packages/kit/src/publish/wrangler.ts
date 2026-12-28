// # Cloudflare's own command line
//
// Every tool reaches R2 as the person already logged in to `wrangler`, so nothing here is
// ever handed a credential to keep. Publishing runs its commands; the private store asks it
// for the login's token, uses it in memory and never writes it down.

import { execFile } from 'node:child_process'
import { promisify, stripVTControlCharacters } from 'node:util'
import { isObject } from '../json.ts'

const run = promisify(execFile)

/** Long enough for a bucket to be created and a file to go up; short enough to fail. */
const PATIENCE = 120_000

export const NOT_INSTALLED =
  'wrangler is not installed — `npm i -g wrangler`, then `wrangler login`'
export const NOT_LOGGED_IN = 'wrangler is installed but not logged in — run `wrangler login`'

/** What one run of wrangler came back with. */
export type Ran = {
  ok: boolean
  /** Everything it said, on both streams. */
  out: string
  /** Stdout alone, which is where a `--json` answer is. */
  stdout: string
  /** There is no `wrangler` to run. */
  missing: boolean
}

/** Runs wrangler, answering for a failure rather than throwing it. */
export async function wrangler(args: string[]): Promise<Ran> {
  try {
    const { stdout, stderr } = await run('wrangler', args, { timeout: PATIENCE })
    return { ok: true, out: `${stdout}\n${stderr}`, stdout, missing: false }
  } catch (error) {
    const held = isObject(error) ? error : {}
    const stdout = typeof held['stdout'] === 'string' ? held['stdout'] : ''
    return { ok: false, out: saidWhat(error), stdout, missing: held['code'] === 'ENOENT' }
  }
}

/**
 * The sentence in wrangler's output a person can act on.
 *
 * It reports failure over several lines — a banner, the API path, the reason,
 * an invitation to file a bug, where the log went — and only one of them says
 * what to do. The reason is the line after the `✘ [ERROR]` banner and before the
 * blank one, so that is what is lifted; anything unrecognised falls back to the
 * whole thing, because a long message beats a confidently wrong short one.
 */
export function gist(out: string): string {
  // Wrangler colours its output, and the escape codes make every match miss.
  const lines = stripVTControlCharacters(out)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')

  const at = lines.findIndex((line) => line.includes('[ERROR]'))
  const reason = at < 0 ? undefined : lines.slice(at + 1).find((line) => !line.startsWith('If you'))
  return reason ?? lines.join(' ').slice(0, 300)
}

/**
 * Everything a failed child process left behind.
 *
 * Kept whole rather than reduced to a message, because wrangler says the useful
 * part on stdout and the reason on stderr, and a publish that fails is a publish
 * somebody has to act on — the sentence they need is in there somewhere.
 */
function saidWhat(error: unknown): string {
  const bits: string[] = []
  if (typeof error === 'object' && error !== null) {
    if ('stdout' in error && typeof error.stdout === 'string') bits.push(error.stdout)
    if ('stderr' in error && typeof error.stderr === 'string') bits.push(error.stderr)
  }
  if (error instanceof Error) bits.push(error.message)
  return bits.filter((bit) => bit.trim() !== '').join('\n')
}
