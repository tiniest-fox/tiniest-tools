import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { GhFile } from '../src/ref/gh.ts'
import { planReview } from '../src/serve/submit.ts'
import { REVIEW } from './support.ts'

const FILES: GhFile[] = [
  {
    filename: 'src/app.ts',
    previous: null,
    patch:
      '@@ -2,7 +2,7 @@\n app 2\n app 3\n app 4\n-app 5\n+app 5 changed\n app 6\n app 7\n app 8',
  },
  // Renamed on GitHub; the pinned diff sees old.ts deleted and moved.ts added.
  {
    filename: 'src/moved.ts',
    previous: 'src/old.ts',
    patch: '@@ -1,3 +1,3 @@\n one\n-two\n+TWO\n three',
  },
]

describe('planReview', () => {
  it('anchors drafts on GitHub’s hunks, new and removed sides, and links the rest in the body', () => {
    const plan = planReview(
      REVIEW,
      {
        drafts: [
          { path: 'src/app.ts', line: 5, side: 'RIGHT', body: 'on the new line' },
          { path: 'src/app.ts', line: 5, side: 'LEFT', body: 'on the removed line' },
          { path: 'src/app.ts', line: 40, side: 'RIGHT', body: 'on context outside the diff' },
          { path: 'src/old.ts', line: 2, side: 'LEFT', body: 'on a renamed file’s old side' },
        ],
        summary: 'Looks right.',
        verdict: 'request_changes',
      },
      FILES,
    )
    assert.ok(typeof plan !== 'string')
    assert.equal(plan.event, 'REQUEST_CHANGES')
    assert.equal(plan.commit_id, REVIEW.pr.head)
    assert.deepEqual(plan.comments, [
      { path: 'src/app.ts', line: 5, side: 'RIGHT', body: 'on the new line' },
      { path: 'src/app.ts', line: 5, side: 'LEFT', body: 'on the removed line' },
      { path: 'src/moved.ts', line: 2, side: 'LEFT', body: 'on a renamed file’s old side' },
    ])
    assert.equal(
      plan.body,
      `Looks right.\n\n**On lines outside the diff**\n\n- [\`src/app.ts:40\`](https://github.com/o/r/blob/${'h'.repeat(40)}/src/app.ts#L40)\n\n  on context outside the diff`,
    )
  })

  it('only comments on the reviewer’s own pull request', () => {
    const plan = planReview(
      { ...REVIEW, own: true },
      { drafts: [], summary: 'A note to self.', verdict: 'approve' },
      FILES,
    )
    assert.ok(typeof plan !== 'string')
    assert.equal(plan.event, 'COMMENT')
  })

  it('refuses a review with nothing in it, unless it approves', () => {
    assert.equal(
      planReview(REVIEW, { drafts: [], summary: ' ', verdict: 'comment' }, FILES),
      'nothing to post: write a comment or a summary',
    )
    const approve = planReview(REVIEW, { drafts: [], summary: '', verdict: 'approve' }, FILES)
    assert.ok(typeof approve !== 'string' && approve.event === 'APPROVE')
  })
})
