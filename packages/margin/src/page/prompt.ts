import type { Draft, Review } from '../record/model.ts'
import { repoOf } from './drafts.ts'
import { numberOf } from './pieces.ts'

/*
 * A question the reviewer asks of their own Claude session, as the ask round chose it
 * (`.atelier/2026-10/margin-ask/2026-10-22-final/its-own-mark-v2.tsx`): the page copies a
 * prompt and the thread goes on in the session. A question is not a draft. It is never kept,
 * never posted and never sent to the server; the clipboard is the only place it goes.
 *
 * The prompt names the head rather than the checkout, because the reviewer's checkout may be
 * anywhere; it points to `margin review --json` rather than pasting the record, and calls the
 * record the author's claim so the session checks it against the code instead of repeating it.
 */

/** Where a question is about: a line or lines of one side, a group, or the whole pull request. */
export type Where =
  | {
      readonly kind: 'line'
      readonly path: string
      readonly side: Draft['side']
      readonly from: number
      readonly to: number
    }
  | { readonly kind: 'group'; readonly id: string }
  | { readonly kind: 'cover' }

/** One question's place, `line:RIGHT:path:12-12`, so the page holds at most one box open per place. */
export const whereKey = (w: Where): string =>
  w.kind === 'line'
    ? `line:${w.side}:${w.path}:${w.from}-${w.to}`
    : `${w.kind}:${w.kind === 'group' ? w.id : ''}`

/**
 * The remote `margin review` reads when none is named. Written out because the page cannot
 * import the command line; were it to drift, the prompt would only name a remote it need not.
 */
const DEFAULT_REMOTE = 'origin'

const short = (sha: string): string => sha.slice(0, 7)

const span = (w: { readonly from: number; readonly to: number }): string =>
  w.from === w.to ? `${w.from}` : `${w.from}-${w.to}`

/** The box's head: `loader.rb:533`, `group 2`, `this PR`. */
export function whereLabel(review: Review, w: Where): string {
  if (w.kind === 'cover') return 'this PR'
  if (w.kind === 'group') return `group ${numberOf(review, w.id) ?? w.id}`
  const name = w.path.split('/').at(-1) ?? w.path
  return `${name}:${span(w)}${w.side === 'LEFT' ? ' (old)' : ''}`
}

/** What the prompt says it is about, in full. */
function about(review: Review, w: Where): string {
  if (w.kind === 'cover') return 'the whole PR'
  if (w.kind === 'group') {
    const title = review.groups.find((g) => g.id === w.id)?.title ?? w.id
    return `group ${numberOf(review, w.id) ?? w.id}, “${title}”`
  }
  return `${w.path}:${span(w)}${w.side === 'LEFT' ? ' (old side)' : ''}`
}

/** The prompt the page copies for `question`, asked at `w`. */
export function promptOf(review: Review, w: Where, question: string): string {
  const { number } = review.pr
  const head = short(review.pr.head)
  const remote = review.remote === DEFAULT_REMOTE ? '' : ` --remote ${review.remote}`
  // A line's answer is in its file; a group's or the PR's is often in why the code got there.
  const wide = w.kind === 'line' ? '' : ' Look past the diff, at history and the code around it.'
  return [
    `Question on ${repoOf(review)}#${number} at ${head}, about ${about(review, w)}:`,
    '',
    question.trim(),
    '',
    `\`margin review ${number}${remote} --json\` is the author's account: a claim, not proof. The code at ${head} is the evidence; read it with \`git show ${head}:<path>\`.${wide}`,
  ].join('\n')
}
