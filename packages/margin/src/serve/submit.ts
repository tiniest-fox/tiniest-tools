import { parseUnified } from '@tiniestfox/kit/hunk'
import { hunkLines } from '../record/code.ts'
import { z } from 'zod'
import type { Draft, Review, Submission } from '../record/model.ts'
import type { GhFile, ReviewRequest } from '../ref/gh.ts'

/*
 * A reviewer's drafts turned into one GitHub review. GitHub takes a line comment only on a
 * line inside one of its own hunks, and its hunks are not quite ours: it detects renames,
 * which the pinned diff does not. So which drafts are line comments is decided from the
 * patches GitHub itself reports, with a renamed file's old side under its new name; every
 * other draft — on context the diff never touches, or on a line GitHub draws no hunk for —
 * goes into the review's body as a link to the file and line. On the reviewer's own pull
 * request GitHub refuses a verdict, so the review only comments.
 */

export const SubmissionSchema = z.strictObject({
  drafts: z.array(
    z.strictObject({
      path: z.string().min(1),
      line: z.number().int().min(1),
      side: z.enum(['RIGHT', 'LEFT']),
      body: z.string().trim().min(1),
    }),
  ),
  summary: z.string(),
  verdict: z.enum(['comment', 'approve', 'request_changes']),
})

const EVENT = {
  comment: 'COMMENT',
  approve: 'APPROVE',
  request_changes: 'REQUEST_CHANGES',
} as const

/** Each line GitHub takes a comment on, `SIDE:path:line`, with the path GitHub files it under. */
export function commentable(files: readonly GhFile[]): Map<string, string> {
  const out = new Map<string, string>()
  for (const f of files) {
    if (f.patch === null) continue
    const old = f.previous ?? f.filename
    const patch = `diff --git a/${old} b/${f.filename}\n--- a/${old}\n+++ b/${f.filename}\n${f.patch}\n`
    const lines = parseUnified(patch).flatMap(hunkLines)
    for (const l of lines.filter((x) => x.old !== null)) out.set(`LEFT:${old}:${l.old}`, f.filename)
    for (const l of lines.filter((x) => x.new !== null))
      out.set(`RIGHT:${f.filename}:${l.new}`, f.filename)
  }
  return out
}

/** The address of a draft's line on GitHub: the head's file, or the merge base's for a removed line. */
function linkOf(review: Review, d: Draft): string {
  const repo = review.pr.url.replace(/\/pull\/\d+\/?$/, '')
  const commit = d.side === 'LEFT' ? review.pr.base : review.pr.head
  const file = d.path.split('/').map(encodeURIComponent).join('/')
  return `${repo}/blob/${commit}/${file}#L${d.line}`
}

/** The review's body: the summary, then each draft GitHub cannot anchor, linked to its line. */
function bodyOf(review: Review, summary: string, outside: readonly Draft[]): string {
  const parts = summary.trim() === '' ? [] : [summary.trim()]
  if (outside.length > 0) {
    const items = outside.map((d) => {
      const where = `${d.path}:${d.line}${d.side === 'LEFT' ? ' (removed)' : ''}`
      const quoted = d.body
        .trim()
        .split('\n')
        .map((l) => `  ${l}`)
        .join('\n')
      return `- [\`${where}\`](${linkOf(review, d)})\n\n${quoted}`
    })
    parts.push(`**On lines outside the diff**\n\n${items.join('\n\n')}`)
  }
  return parts.join('\n\n')
}

/** The review to post, or a message saying why there is nothing to post. */
export function planReview(
  review: Review,
  s: Submission,
  files: readonly GhFile[],
): ReviewRequest | string {
  const anchors = commentable(files)
  const comments: ReviewRequest['comments'][number][] = []
  const outside: Draft[] = []
  for (const d of s.drafts) {
    const path = anchors.get(`${d.side}:${d.path}:${d.line}`)
    if (path === undefined) outside.push(d)
    else comments.push({ path, line: d.line, side: d.side, body: d.body.trim() })
  }
  const event = review.own ? 'COMMENT' : EVENT[s.verdict]
  const body = bodyOf(review, s.summary, outside)
  if (event !== 'APPROVE' && comments.length === 0 && body === '')
    return 'nothing to post: write a comment or a summary'
  return { commit_id: review.pr.head, event, body, comments }
}
