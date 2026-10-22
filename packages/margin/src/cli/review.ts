import { spawn } from 'node:child_process'
import { asBoolean, asString, parseArgs } from '@tiniestfox/kit/args'
import { UsageError } from '@tiniestfox/kit/errors'
import { listen, portFlagOf } from '@tiniestfox/kit/listen'
import { diagnostics, formatReport, json, section } from '@tiniestfox/kit/report'
import { PAGE_DIST } from '../lib/paths.ts'
import type { Review, Submission } from '../record/model.ts'
import { ghIn, postReview, prFiles, type Gh } from '../ref/gh.ts'
import { repoRoot } from '../ref/place.ts'
import { buildReview } from '../serve/review.ts'
import { createServer, mintToken } from '../serve/server.ts'
import { planReview } from '../serve/submit.ts'
import { DEFAULT_REMOTE, prNumber } from './target.ts'

/*
 * `margin review <n>` serves one pull request's review in the foreground until it is
 * stopped. The port is the same from one run to the next, because the page keeps drafts in
 * the browser's storage, which belongs to an origin: a review reopened on another port
 * would find none of them.
 */

const PORT = 4874
/** Ports tried past the default, so a second review beside the first still starts. */
const TRIES = 20

function opener(url: string): void {
  const command =
    process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start' : 'xdg-open'
  spawn(command, [url], { detached: true, stdio: 'ignore' }).unref()
}

const submitter =
  (gh: Gh, built: Review) =>
  async (s: Submission): Promise<string> => {
    const plan = planReview(built, s, await prFiles(gh, built.pr.number))
    if (typeof plan === 'string') throw new Error(plan)
    return postReview(gh, built.pr.number, plan)
  }

function said(built: Review, url: string): string[] {
  const head = `#${built.pr.number} ${built.title}  ${url}`
  if (built.freshness.fresh) {
    return [
      head,
      '',
      `${built.groups.length} groups · ${built.own ? 'your own pull request: the review only comments' : `reviewing as ${built.viewer}`} · ctrl-c stops it`,
    ]
  }
  const reasons = built.freshness.reasons.map((r) => ({
    level: 'error' as const,
    where: r.where,
    message: r.message,
  }))
  return [
    head,
    ...section(
      'stale',
      ['the record no longer describes the head; ask the author to regenerate it'],
      diagnostics(reasons),
    ),
  ]
}

export async function review(argv: string[], cwd: string): Promise<void> {
  const { flags, positional } = parseArgs(argv, { booleans: ['json', 'no-open'] })
  const [written, ...extra] = positional
  const pr = prNumber(written)
  if (pr === undefined || extra.length > 0)
    throw new UsageError('review takes one pull request number')
  const repo = repoRoot(cwd)
  const gh = ghIn(repo)
  const built = await buildReview({
    repo,
    gh,
    pr,
    remote: asString(flags['remote']) ?? DEFAULT_REMOTE,
  })
  if (asBoolean(flags['json'])) {
    console.log(json(built))
    return
  }
  const server = createServer({
    review: built,
    pageDir: PAGE_DIST,
    token: mintToken(),
    submit: submitter(gh, built),
  })
  const asked = portFlagOf(flags)
  const port = await listen(server, asked ?? PORT, asked === undefined ? TRIES : 0)
  const url = `http://127.0.0.1:${port}/`
  console.log(formatReport(said(built, url)))
  if (!asBoolean(flags['no-open'])) opener(url)
}
