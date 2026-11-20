import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { asString, parseArgs } from '@tiniestfox/kit/args'
import { UsageError } from '@tiniestfox/kit/errors'
import { bucketFor, ownerName, repoName } from '@tiniestfox/kit/publish/naming'
import { r2 } from '@tiniestfox/kit/publish/r2'
import { fields, formatReport, heading } from '@tiniestfox/kit/report'
import { PAGE_DIST } from '../lib/paths.ts'
import { ghIn } from '../ref/gh.ts'
import { repoRoot } from '../ref/place.ts'
import { buildReview } from '../serve/review.ts'
import { publishedOf, readAssets, renderSealedPage, sealPublished } from '../serve/publish.ts'
import { DEFAULT_REMOTE, prNumber } from './target.ts'

/*
 * `margin publish <n>` puts the pull request's review on R2 as one sealed, read-only page,
 * for the author to link from the pull request with the password beside it. The author's
 * agent runs it when it means to; nothing publishes on a push.
 *
 * The review is built as a reviewer's would be, from the record on `refs/margin/<n>` and the
 * pull request's head, so the page is what `margin review` would draw — and a record that
 * was never pushed, or no longer matches the head, is refused rather than published.
 */

/** What every margin bucket is called, before the owner is appended: not walkdown's or atelier's. */
const PREFIX = 'margin-exports'

/**
 * The bucket a page goes to: `--bucket`, else the owner's, named after the git remote. With
 * no remote there is no owner, and margin keeps no memory of a bucket it made up, so the
 * flag is the only answer — as walkdown's.
 */
function bucketOf(flag: string | undefined, repo: string): string {
  if (flag !== undefined && flag !== '') return flag
  const owner = ownerName(repo, 'margin')
  if (owner === null)
    throw new UsageError(`${repo} has no git remote to name a bucket after — pass --bucket <name>`)
  return bucketFor(PREFIX, owner)
}

/**
 * Builds the review, seals it under the head the record was written at, and puts it on R2 at
 * `<repository>/<n>.html` in the owner's bucket.
 *
 * The address names the pull request and nothing else — not the head, which is the password
 * and is never in an address — so publishing again replaces the page where the pull request
 * already links to it. Older versions are not kept.
 */
export async function publish(argv: string[], cwd: string): Promise<void> {
  const { flags, positional } = parseArgs(argv)
  const [written, ...extra] = positional
  const pr = prNumber(written)
  if (pr === undefined || extra.length > 0)
    throw new UsageError('publish takes one pull request number')
  const repo = repoRoot(cwd)

  // Before the build: a missing login or bucket is knowable now, and costs a message rather
  // than a build first.
  const bucket = bucketOf(asString(flags['bucket']), repo)
  const why = await r2.blocked()
  if (why !== null) throw new Error(`cannot publish to R2: ${why}`)

  const assets = readAssets(PAGE_DIST)
  const review = await buildReview({
    repo,
    gh: ghIn(repo),
    pr,
    remote: asString(flags['remote']) ?? DEFAULT_REMOTE,
  })
  const published = publishedOf(review, new Date())
  const html = renderSealedPage(await sealPublished(published), assets)
  const key = `${repoName(repo, 'margin')}/${pr}.html`
  // With no `--out`, the page goes in a temp folder only for wrangler to read, and nothing
  // opens it afterwards, so the folder is deleted once the upload ends, however it ended.
  const outFlag = asString(flags['out'])
  const out =
    outFlag ?? path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'margin-publish-')), `${pr}.html`)
  const scratch = outFlag === undefined ? path.dirname(out) : null
  let url: string
  try {
    fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true })
    fs.writeFileSync(out, html)
    url = await r2.send({
      file: out,
      key,
      bucket,
      type: 'text/html; charset=utf-8',
      note: (text) => {
        console.log(formatReport([text]))
      },
    })
  } finally {
    if (scratch !== null) fs.rmSync(scratch, { recursive: true, force: true })
  }
  const password = published.review.record.head
  console.log(
    formatReport([
      heading(url, 'sealed'),
      '',
      ...fields([
        ['bucket', bucket],
        ['key', key],
        ['file', path.resolve(out)],
        ['opens with', `the full SHA of the head the record was written at, ${password}`],
        [
          'post',
          'the link and that SHA together in the pull request; the link alone opens nothing',
        ],
      ]),
    ]),
  )
}
