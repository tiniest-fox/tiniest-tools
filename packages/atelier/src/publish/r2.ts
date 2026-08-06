import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { DEFAULT_BUCKET } from './naming.ts'
import type { Target } from './target.ts'

const run = promisify(execFile)

/** Long enough for a bucket to be created and a file to go up; short enough to fail. */
const PATIENCE = 120_000

async function wrangler(args: string[]): Promise<{ ok: boolean; out: string }> {
  try {
    const { stdout, stderr } = await run('wrangler', args, { timeout: PATIENCE })
    return { ok: true, out: `${stdout}\n${stderr}` }
  } catch (error) {
    return { ok: false, out: saidWhat(error) }
  }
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

/**
 * Cloudflare R2, through the CLI the account holder already has.
 *
 * Chosen over signing the S3 API ourselves because `wrangler` does the whole
 * setup and not just the upload: it can create the bucket, turn on public
 * reading, and set an expiry, none of which a raw `PutObject` can. That is most
 * of the work in getting a first link, and all of it is one-time.
 *
 * Nothing here holds a credential. `wrangler login` already did that, and a tool
 * that never sees a secret cannot leak one.
 */
export const r2: Target = {
  flag: 'r2',
  blurb: 'publish to Cloudflare R2 via wrangler',

  async blocked() {
    const version = await wrangler(['--version'])
    if (!version.ok) return 'wrangler is not installed — `npm i -g wrangler`, then `wrangler login`'

    const who = await wrangler(['whoami'])
    if (!who.ok) return 'wrangler is installed but not logged in — run `wrangler login`'
    return null
  },

  async send({ file, key, bucket }) {
    // R2 namespaces buckets per account, so a shared default is safe here in a
    // way it would not be on S3. See `naming.ts`.
    const name = bucket ?? DEFAULT_BUCKET
    const base = await ensure(name)

    // `--remote` is not optional. Without it wrangler writes to a *local*
    // simulator and exits zero, so the publish reports success, prints a URL,
    // and nothing is there. Of every flag in this file it is the one that must
    // never be dropped.
    const put = await wrangler([
      'r2',
      'object',
      'put',
      `${name}/${key}`,
      '--file',
      file,
      '--content-type',
      'text/html; charset=utf-8',
      '--remote',
    ])
    if (!put.ok) throw new Error(`wrangler could not write ${name}/${key}:\n${put.out.trim()}`)

    return `${base}/${key}`
  },
}

/**
 * The bucket, public, and the address it reads at.
 *
 * The address cannot be computed. R2 hands out `https://pub-<hash>.r2.dev`,
 * where the hash has nothing to do with the bucket's name — so it is read back
 * from the command that enables it, and a run that cannot find one fails here
 * rather than returning a plausible URL that serves nothing.
 */
async function ensure(bucket: string): Promise<string> {
  // Creating a bucket that exists is an error, and an expected one on every run
  // after the first, so its failure is not news. Anything genuinely wrong shows
  // up in the enable below, which has to succeed either way.
  await wrangler(['r2', 'bucket', 'create', bucket])

  const dev = await wrangler(['r2', 'bucket', 'dev-url', 'enable', bucket])
  const url = /https:\/\/pub-[a-z0-9]+\.r2\.dev/i.exec(dev.out)?.[0]
  if (url === undefined) {
    throw new Error(
      `could not get a public URL for "${bucket}".\n` +
        `\`wrangler r2 bucket dev-url enable\` said:\n${dev.out.trim()}`,
    )
  }
  return url
}
