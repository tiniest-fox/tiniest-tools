import { execFile } from 'node:child_process'
import { isObject } from '@tiniestfox/kit/json'
import { z } from 'zod'

/*
 * GitHub, through the person's own `gh` and its login: reading a pull request, who is
 * signed in, the diff GitHub itself draws, and posting a review. Every call goes through a
 * `Gh` so the server and its tests can stand in for it.
 */

/** Runs `gh` with `args` in the repository, `input` on stdin, and resolves to its stdout. */
export type Gh = (args: readonly string[], input?: string) => Promise<string>

export function ghIn(repo: string): Gh {
  return (args, input) =>
    new Promise((resolve, reject) => {
      const child = execFile(
        'gh',
        [...args],
        { cwd: repo, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
        (err, stdout, stderr) => {
          if (err === null) resolve(stdout)
          else {
            const said = stderr.trim()
            reject(
              new Error(said === '' ? `gh ${args[0] ?? ''} failed: ${err.message}` : said, {
                cause: err,
              }),
            )
          }
        },
      )
      child.stdin?.end(input ?? '')
    })
}

const PrView = z.object({
  number: z.number().int(),
  title: z.string(),
  body: z.string(),
  url: z.string(),
  author: z.object({ login: z.string() }),
  baseRefName: z.string(),
  headRefName: z.string(),
  headRefOid: z.string(),
  isCrossRepository: z.boolean(),
})
export type PrView = z.infer<typeof PrView>

const FIELDS = 'number,title,body,url,author,baseRefName,headRefName,headRefOid,isCrossRepository'

/** A pull request by number, or the one for the branch checked out when `pr` is undefined. */
export async function prView(gh: Gh, pr: number | undefined): Promise<PrView> {
  const out = await gh(['pr', 'view', ...(pr === undefined ? [] : [String(pr)]), '--json', FIELDS])
  const raw: unknown = JSON.parse(out)
  return PrView.parse(raw)
}

/** A pull request's head branch has to be in its own repository for a record to reach it. */
export function refuseFork(view: PrView): void {
  if (view.isCrossRepository)
    throw new Error(
      `#${view.number} comes from a fork: its author cannot push a record to this repository, so no record can reach it`,
    )
}

/** The login `gh` is signed in as. */
export async function viewerOf(gh: Gh): Promise<string> {
  return (await gh(['api', 'user', '--jq', '.login'])).trim()
}

/** A file of the pull request as GitHub draws it: its path, its old path if renamed, its patch. */
export interface GhFile {
  readonly filename: string
  readonly previous: string | null
  /** The hunks, without file headers; null where GitHub shows none (binary, too large). */
  readonly patch: string | null
}

/** Every file GitHub shows for the pull request, page by page, one JSON object a line. */
export async function prFiles(gh: Gh, pr: number): Promise<GhFile[]> {
  const out = await gh([
    'api',
    '--paginate',
    `repos/{owner}/{repo}/pulls/${pr}/files`,
    '--jq',
    '.[] | {filename, previous_filename, patch} | @json',
  ])
  return out
    .split('\n')
    .filter((l) => l.trim() !== '')
    .map((l) => {
      const raw: unknown = JSON.parse(l)
      if (!isObject(raw) || typeof raw['filename'] !== 'string')
        throw new Error(`gh gave a file that is not one: ${l}`)
      const previous = raw['previous_filename']
      const patch = raw['patch']
      return {
        filename: raw['filename'],
        previous: typeof previous === 'string' ? previous : null,
        patch: typeof patch === 'string' ? patch : null,
      }
    })
}

/** The review as GitHub's API takes it. */
export interface ReviewRequest {
  readonly commit_id: string
  readonly event: 'COMMENT' | 'APPROVE' | 'REQUEST_CHANGES'
  readonly body: string
  readonly comments: readonly {
    readonly path: string
    readonly line: number
    readonly side: 'RIGHT' | 'LEFT'
    readonly body: string
  }[]
}

/** Posts one review and resolves to its address on GitHub. */
export async function postReview(gh: Gh, pr: number, review: ReviewRequest): Promise<string> {
  const out = await gh(
    [
      'api',
      '--method',
      'POST',
      `repos/{owner}/{repo}/pulls/${pr}/reviews`,
      '--input',
      '-',
      '--jq',
      '.html_url',
    ],
    JSON.stringify(review),
  )
  return out.trim()
}
