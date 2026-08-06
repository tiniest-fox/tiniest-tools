import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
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
 * The sentence in wrangler's output a person can act on.
 *
 * It reports failure over several lines — a banner, the API path, the reason,
 * an invitation to file a bug, where the log went — and only one of them says
 * what to do. The reason is the line after the `✘ [ERROR]` banner and before the
 * blank one, so that is what is lifted; anything unrecognised falls back to the
 * whole thing, because a long message beats a confidently wrong short one.
 */
function gist(out: string): string {
  const lines = out
    // Wrangler colours its output, and the escape codes make every match miss.
    .replace(/\[[\d;]*m/g, '')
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

    // **`wrangler whoami` exits 0 when nobody is logged in.** It prints "You are
    // not authenticated" and returns success, so an exit code alone says ready
    // when it is not — and the cost of believing it is a round bundled in full
    // before the upload fails. What it says has to be read, not just whether it
    // ran. Measured against wrangler 4.119.
    const who = await wrangler(['whoami'])
    if (!who.ok || /not authenticated/i.test(who.out)) {
      return 'wrangler is installed but not logged in — run `wrangler login`'
    }

    // Logged in is not the same as able to publish. R2 has to be switched on for
    // the account before any of it answers — a first-time account is logged in,
    // authorised, and still cannot create a bucket. The cheapest question that
    // distinguishes them is to ask R2 something, so this asks for the bucket
    // list and hands back whatever it objected to rather than guessing which
    // objection it was.
    const reach = await wrangler(['r2', 'bucket', 'list'])
    if (!reach.ok) return `R2 did not answer — ${gist(reach.out)}`
    return null
  },

  async send({ file, key, bucket, note }) {
    const base = await ensure(bucket)

    // `--remote` is not optional. Without it wrangler writes to a *local*
    // simulator and exits zero, so the publish reports success, prints a URL,
    // and nothing is there. Of every flag in this file it is the one that must
    // never be dropped.
    const put = await wrangler([
      'r2',
      'object',
      'put',
      `${bucket}/${key}`,
      '--file',
      file,
      '--content-type',
      'text/html; charset=utf-8',
      '--remote',
    ])
    if (!put.ok) throw new Error(`wrangler could not write ${bucket}/${key}:\n${put.out.trim()}`)

    const url = `${base}/${key}`
    await waitForLive(url, note)
    return url
  },
}

/** How long to wait for a just-enabled bucket to start serving. */
const LIVE_WAIT = 60_000
const LIVE_GAP = 2_000

/**
 * Hold the link back until it works.
 *
 * `dev-url enable` returns before the edge is serving. Measured on the first
 * publish to a new bucket: the object was already in R2 — pulled back byte for
 * byte — while the public URL answered 401 for about twenty seconds. Everything
 * had succeeded and the link was still dead.
 *
 * That is the worst moment for it. A link is handed straight to somebody, and
 * the one who opens it first is the one who sees the 401 and reports the feature
 * broken. Waiting costs the person publishing a few seconds; not waiting costs
 * the person reading it their only impression.
 *
 * Only the first publish to a bucket ever pays: the enablement is what
 * propagates, not the object, so afterwards this returns on its first look.
 *
 * A timeout is not a failure. The upload is done and the URL is right — it is
 * the edge that is slow, and a round that is genuinely published should not be
 * reported as an error because Cloudflare took longer than a minute.
 */
async function waitForLive(url: string, note: (text: string) => void): Promise<void> {
  const until = Date.now() + LIVE_WAIT
  let announced = false

  while (Date.now() < until) {
    try {
      // Sequential on purpose. The lint rule wants concurrent promises, which is
      // the opposite of a retry: each look only means anything after the last
      // one failed, and firing thirty at once would ask a slow edge thirty
      // questions in the same instant.
      // oxlint-disable-next-line no-await-in-loop
      const res = await fetch(url, { method: 'HEAD' })
      if (res.ok) return
    } catch {
      // A network hiccup here is not worth distinguishing from a slow edge —
      // both mean "not yet", and the loop is already bounded.
    }
    if (!announced) {
      note('waiting for the bucket to start serving…')
      announced = true
    }
    // oxlint-disable-next-line no-await-in-loop
    await new Promise((wake) => setTimeout(wake, LIVE_GAP))
  }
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
