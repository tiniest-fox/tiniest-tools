import { mergeBase } from '@tiniestfox/kit/diff'
import { cover } from '../record/cover.ts'
import { usesOf } from '../record/glossary.ts'
import { loadRecord } from '../record/load.ts'
import type { Freshness, Group, MarginRecord, Review, StepName } from '../record/model.ts'
import { formatProblem } from '../record/problems.ts'
import { readCode } from '../ref/code.ts'
import { prView, refuseFork, viewerOf, type Gh } from '../ref/gh.ts'
import { staleness } from '../ref/stale.ts'
import { commitFiles, fetchRecord, recordRef } from '../ref/transport.ts'
import type { Opening } from './opening.ts'

/*
 * What `review` serves: the pull request read through the reviewer's `gh`, its record and
 * head fetched with the reviewer's git, the staleness test run, and the record laid over
 * the code at the pull request's head. A stale record is sent with its reasons and no
 * groups, so the page cannot draw it as if it were current.
 *
 * Each step is reported to `opening` as it starts, and the event loop is let go between
 * them, so the server answers the page's poll. A step itself runs git synchronously and
 * holds every request until it ends; the page sees its progress step by step, not within one.
 */

export interface ReviewOptions {
  readonly repo: string
  readonly gh: Gh
  readonly pr: number
  readonly remote: string
}

/** Lets the server answer whatever arrived while the last step held the event loop. */
const yieldNow = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))

export async function buildReview(o: ReviewOptions, opening?: Opening): Promise<Review> {
  const step = async (name: StepName, detail: string): Promise<void> => {
    opening?.start(name, detail)
    await yieldNow()
  }
  await step('fetch', `${recordRef(o.pr)} and refs/pull/${o.pr}/head`)
  const view = await prView(o.gh, o.pr)
  refuseFork(view)
  const fetched = fetchRecord(o.repo, o.remote, o.pr, view.baseRefName)
  await step('read', fetched.stamp.commit.slice(0, 7))
  const loaded = loadRecord(commitFiles(o.repo, fetched.stamp.commit))
  if (!loaded.ok)
    throw new Error(
      `the record for #${o.pr} does not load:\n${loaded.problems.map((p) => `  ${formatProblem(p)}`).join('\n')}`,
    )
  const viewer = await viewerOf(o.gh)
  await step('check', fetched.head.slice(0, 7))
  const now = { head: fetched.head, base: mergeBase(o.repo, fetched.baseTip, fetched.head) }
  const stale = staleness(o.repo, loaded.record, fetched.stamp, now)
  await step('draw', `${loaded.record.groups.length} groups`)
  const drawn = stale.fresh ? groupsOf(o.repo, stale.record, now) : { freshness: stale, groups: [] }
  opening?.finish()
  return {
    pr: {
      number: view.number,
      title: view.title,
      body: view.body,
      url: view.url,
      author: view.author.login,
      baseBranch: view.baseRefName,
      headBranch: view.headRefName,
      head: now.head,
      base: now.base,
    },
    remote: o.remote,
    viewer,
    own: viewer === view.author.login,
    record: { commit: fetched.stamp.commit, head: fetched.stamp.head },
    freshness: drawn.freshness,
    title: loaded.record.title ?? view.title,
    text: loaded.record.text,
    groups: drawn.groups,
    glossary: usesOf(loaded.record),
  }
}

/** A fresh record's groups at the head; a range that no longer resolves makes it stale after all. */
function groupsOf(
  repo: string,
  record: MarginRecord,
  at: { readonly head: string; readonly base: string },
): { freshness: Freshness; groups: readonly Group[] } {
  const paths = record.groups.flatMap((g) => g.pieces.map((p) => p.path))
  const covered = cover(record, readCode(repo, at.base, at.head, { paths, syntax: true }))
  const errors = covered.problems.filter((p) => p.level === 'error')
  if (errors.length === 0) return { freshness: { fresh: true }, groups: covered.groups }
  const reasons = errors.map((p) => ({
    kind: 'range' as const,
    where: p.at === null ? '' : `${p.at.file}:${p.at.line}`,
    message: p.message,
  }))
  return { freshness: { fresh: false, reasons }, groups: [] }
}
