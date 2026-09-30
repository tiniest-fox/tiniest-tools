import os from 'node:os'
import path from 'node:path'
import { asBoolean, asString, parseArgs } from '@tiniestfox/kit/args'
import { UsageError } from '@tiniestfox/kit/errors'
import { bucketFor, ownerName, repoName } from '@tiniestfox/kit/publish/naming'
import { r2 } from '@tiniestfox/kit/publish/r2'
import { fields, formatReport, heading } from '@tiniestfox/kit/report'
import { seal } from '@tiniestfox/kit/seal'
import fs from 'node:fs'
import { renderPage, renderSealedPage } from '../html/page.ts'
import { prNumberOf } from '../view/model.ts'
import { type BuildOptions, preparePage, writePage } from './build.ts'

const USAGE =
  'walkdown publish <record> --repo <dir> [--unsealed] [--bucket <name>] [--out <file.html>]'

/** What every walkdown bucket is called, before the owner is appended: not atelier's. */
const PREFIX = 'walkdown-exports'

/**
 * The bucket a page goes to: `--bucket`, else the owner's, named after the git remote.
 *
 * With no remote there is no owner, and walkdown keeps no memory of a bucket it made up —
 * it writes nothing into the repository it is pointed at — so the flag is the only answer.
 */
function bucketOf(flag: string | undefined, repo: string): string {
  if (flag !== undefined && flag !== '') return flag
  const owner = ownerName(repo, 'walkdown')
  if (owner === null) {
    throw new UsageError(`${repo} has no git remote to name a bucket after — pass --bucket <name>`)
  }
  return bucketFor(PREFIX, owner)
}

export interface Published {
  readonly html: string
  /** The pull request's number, which names the page in its bucket. */
  readonly number: string
  /** The password it opens with: the merged commit's full SHA, or null for an open page. */
  readonly password: string | null
}

/**
 * The page as it is published: sealed behind the merged commit's full SHA, or, `unsealed`,
 * exactly the page `build` writes.
 *
 * The SHA because access then follows access to the repository: anyone who can read the
 * change can open its record, and nobody has to be sent a password. It is 160 random bits,
 * so nobody without the repository guesses it — and anyone with it can, which for a public
 * repository is everyone. That is a gate, not access control.
 */
export async function publishedPage(
  options: Omit<BuildOptions, 'out'> & { readonly unsealed: boolean },
): Promise<Published> {
  const { embedded, bundle } = preparePage(options)
  const number = prNumberOf(embedded.record.pr)
  if (number === null) {
    throw new Error(`the record's pr, ${embedded.record.pr}, carries no number to name the page by`)
  }
  if (options.unsealed) return { html: renderPage(embedded, bundle), number, password: null }
  const password = embedded.record.commit
  const sealed = await seal(JSON.stringify(embedded), password)
  return { html: renderSealedPage(sealed, bundle), number, password }
}

/**
 * Builds the page, seals it unless asked not to, and puts it on R2 at
 * `<repository>/<pull request>.html` in the owner's bucket.
 *
 * The address names neither the commit nor the title: the commit is the password, and the
 * title is what a sealed page hides, and an address is never sealed. Publishing the same
 * record again replaces the page at the same address, which is how a page is updated.
 */
export async function publish(argv: string[]): Promise<void> {
  const { flags, positional } = parseArgs(argv, { booleans: ['unsealed'] })
  const record = positional[0]
  const repo = asString(flags['repo'])
  if (record === undefined || repo === undefined) throw new UsageError(USAGE)
  const unsealed = asBoolean(flags['unsealed'])
  const dir = path.resolve(repo)

  // Before the build: a missing login or bucket is knowable now, and costs a message
  // rather than a build first.
  const bucket = bucketOf(asString(flags['bucket']), dir)
  const why = await r2.blocked()
  if (why !== null) throw new Error(`cannot publish to R2: ${why}`)

  const page = await publishedPage({ record, repo, unsealed })
  const key = `${repoName(dir, 'walkdown')}/${page.number}.html`
  const out =
    asString(flags['out']) ??
    path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'walkdown-publish-')), `${page.number}.html`)
  writePage(out, page.html)

  const url = await r2.send({
    file: out,
    key,
    bucket,
    type: 'text/html; charset=utf-8',
    note: (text) => {
      console.log(formatReport([text]))
    },
  })
  const lines = [
    heading(url, page.password === null ? 'open' : 'sealed'),
    '',
    ...fields([
      ['bucket', bucket],
      ['key', key],
      [
        'opens with',
        page.password === null
          ? 'nothing: anyone with the link can read it. Drop --unsealed to seal it'
          : `the merged commit's full SHA, ${page.password}`,
      ],
    ]),
  ]
  console.log(formatReport(lines))
}
