import type { ReactNode } from 'react'
import { Icon } from '@tiniestfox/kit/ui/icons'
import type { Review, Verdict } from '../record/model.ts'
import { repoOf } from './drafts.ts'
import { Tallies } from './group.tsx'
import { linesIn, named } from './pieces.ts'
import { useReview, type Phase } from './state.tsx'

/*
 * The rail beside the group, as the chosen study draws it: the pull request and whether the
 * record matches its head; the cover, then every group with its counts, Other last; and the
 * review at the foot. In a short window the list of groups scrolls on its own and the foot stays whole. A
 * refused submit shows under its button with gh's own words, and a posted review leaves a
 * receipt where the form was (`.atelier/2026-10/pr-review-page/2026-10-22-final/`).
 *
 * A published page has no review to submit, so its foot says what the page is instead: a
 * snapshot of one head, when it was published, and where a comment goes.
 */

const short = (sha: string): string => sha.slice(0, 7)

/** The rail's head: where the pull request is, the record's state, and its title. */
export function RailHead({ review, mark }: { review: Review; mark: ReactNode }) {
  return (
    <div className="mg-rail-pr">
      <div className="mg-rail-meta">
        <span>
          {repoOf(review).split('/').at(-1)} #{review.pr.number}
        </span>
        {mark}
      </div>
      <div className="mg-serif mg-rail-title">{review.title}</div>
      {review.own && <span className="mg-yours">Your PR</span>}
    </div>
  )
}

export function Fresh({ review }: { review: Review }) {
  return (
    <span className="mg-fresh" title={`The record matches head ${short(review.pr.head)}`}>
      ● {short(review.pr.head)}
    </span>
  )
}

function Nav({ index, go }: { index: number; go: (i: number) => void }) {
  const { review } = useReview()
  const groups = named(review)
  const other = review.groups.find((g) => g.other)
  return (
    <nav className="mg-rail-nav" aria-label="Groups">
      <button
        type="button"
        className="mg-ritem mg-ritem-cover"
        data-on={index === -1 ? '' : undefined}
        aria-current={index === -1 ? 'page' : undefined}
        onClick={() => go(-1)}
      >
        <span className="mg-ritem-n">
          <Icon name="page" size={13} />
        </span>
        <span className="mg-ritem-name">Overview</span>
      </button>
      {groups.map((g, i) => (
        <button
          type="button"
          key={g.id}
          className="mg-ritem"
          data-on={index === i ? '' : undefined}
          aria-current={index === i ? 'page' : undefined}
          onClick={() => go(i)}
        >
          <span className="mg-serif mg-ritem-n">{i + 1}</span>
          <span className="mg-ritem-name">{g.title}</span>
          <span className="mg-ritem-counts">
            <span className="mg-faint">
              {g.pieces.length} file{g.pieces.length === 1 ? '' : 's'}
            </span>
            <Tallies group={g} pieces={g.pieces} />
          </span>
        </button>
      ))}
      {other !== undefined && (
        <button
          type="button"
          className="mg-ritem mg-ritem-other"
          data-on={index === groups.length ? '' : undefined}
          aria-current={index === groups.length ? 'page' : undefined}
          onClick={() => go(groups.length)}
        >
          <span className="mg-ritem-n mg-faint">·</span>
          <span className="mg-ritem-name mg-muted">Other</span>
          <span className="mg-ritem-counts mg-faint">
            {other.pieces.length} file{other.pieces.length === 1 ? '' : 's'} ·{' '}
            {linesIn(other.pieces)} lines no group covers
            <Tallies group={other} pieces={other.pieces} />
          </span>
        </button>
      )}
    </nav>
  )
}

const VERDICTS: readonly (readonly [Verdict, string])[] = [
  ['comment', 'Comment'],
  ['approve', 'Approve'],
  ['request_changes', 'Changes'],
]

/** What a refusal means and what to do, from gh's own text where it says. */
function causeOf(phase: Extract<Phase, { kind: 'failed' }>, pr: number): [string, ReactNode] {
  const said = phase.error
  if (phase.status === 0)
    return [
      'margin’s server could not be reached.',
      <>
        Run <code>margin review {pr}</code> again; the drafts are in this browser.
      </>,
    ]
  if (phase.status === 409) return ['The record went stale.', 'Reload the page to see why.']
  if (/HTTP 422|Unprocessable|part of the diff/i.test(said))
    return [
      'GitHub refused a comment on a line outside its diff.',
      'Move that comment into the summary, or delete it, then submit again.',
    ]
  if (/HTTP 401|Bad credentials|auth login|not logged/i.test(said))
    return [
      'Your gh login was refused.',
      <>
        Run <code>gh auth login</code> in a terminal, then submit again. The page does not need
        reloading.
      </>,
    ]
  if (/no such host|dial tcp|ENOTFOUND|ECONNREFUSED|timed? ?out|network/i.test(said))
    return ['GitHub could not be reached.', 'Check the connection, then submit again.']
  return ['GitHub refused the review.', 'Read what gh said, then submit again.']
}

function Failure({ phase }: { phase: Extract<Phase, { kind: 'failed' }> }) {
  const r = useReview()
  const [said, next] = causeOf(phase, r.review.pr.number)
  const n = r.drafts.length
  return (
    <div className="mg-error" role="alert">
      <b>Not posted. {said}</b>
      <span>{next}</span>
      <span className="mg-muted">
        {n === 0 ? 'The summary is' : `All ${n} draft${n === 1 ? '' : 's'} and the summary are`}{' '}
        kept in this browser.
      </span>
      <details>
        <summary>What gh said</summary>
        <pre>{phase.error}</pre>
      </details>
    </div>
  )
}

const POSTED: Readonly<Record<Verdict, string>> = {
  comment: 'Commented',
  approve: 'Approved',
  request_changes: 'Changes requested',
}

function Receipt({ phase }: { phase: Extract<Phase, { kind: 'posted' }> }) {
  const r = useReview()
  const time = phase.at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  return (
    <div className="mg-receipt" data-receipt>
      <div className="mg-receipt-head">
        <span className="mg-receipt-tick">
          <Icon name="check" size={11} />
        </span>
        Review posted
      </div>
      <span>
        <b>{r.review.own ? 'Comments posted' : POSTED[phase.verdict]}</b> on #{r.review.pr.number}
      </span>
      <span className="mg-muted">
        {phase.line} line comment{phase.line === 1 ? '' : 's'} · {phase.outside} in the summary ·{' '}
        {time}
      </span>
      <a className="mg-link" href={phase.url} target="_blank" rel="noreferrer">
        View on GitHub ↗
      </a>
      <button type="button" className="mg-link mg-start" onClick={r.again}>
        Start another review
      </button>
    </div>
  )
}

function Foot() {
  const r = useReview()
  const { phase } = r
  if (phase.kind === 'posted') return <Receipt phase={phase} />
  const outside = r.drafts.filter((d) => d.outside).length
  const line = r.drafts.length - outside
  const posting = phase.kind === 'posting'
  return (
    <div className="mg-submit" data-submit>
      <div className="mg-label">{r.review.own ? 'Your comments' : 'Your review'}</div>
      <textarea
        className="mg-summary"
        value={r.summary}
        onChange={(e) => r.setSummary(e.target.value)}
        placeholder="Summary"
        aria-label="Summary"
      />
      {!r.review.own && (
        <div className="mg-seg" role="radiogroup" aria-label="Verdict">
          {VERDICTS.map(([v, label]) => (
            <button
              type="button"
              key={v}
              role="radio"
              aria-checked={r.verdict === v}
              data-on={r.verdict === v ? '' : undefined}
              onClick={() => r.setVerdict(v)}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <span className="mg-tally">
        {line} line comment{line === 1 ? '' : 's'}
        {outside > 0 ? ` · ${outside} on code outside the diff, added to the summary` : ''}
      </span>
      <button
        type="button"
        className="mg-btn mg-btn-primary mg-btn-wide"
        disabled={posting || !r.postable}
        onClick={r.submit}
      >
        {posting ? (
          <>
            <span className="mg-spin mg-spin-on-accent" /> Posting through gh…
          </>
        ) : phase.kind === 'failed' ? (
          'Try again'
        ) : r.review.own ? (
          'Post comments'
        ) : (
          'Submit review'
        )}
      </button>
      {phase.kind === 'failed' && <Failure phase={phase} />}
    </div>
  )
}

/** A published page's foot: what it is a snapshot of, and that comments go to GitHub. */
function Snapshot({ review, at }: { review: Review; at: string }) {
  const day = new Date(at).toLocaleDateString([], {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
  return (
    <div className="mg-snapshot" data-snapshot>
      <div className="mg-label">Published snapshot</div>
      <span>
        The record at head <code>{short(review.pr.head)}</code>, published {day}. Read-only: it does
        not follow later pushes.
      </span>
      <a className="mg-link" href={review.pr.url} target="_blank" rel="noreferrer">
        Comment on #{review.pr.number} on GitHub ↗
      </a>
    </div>
  )
}

export function Rail({ index, go }: { index: number; go: (i: number) => void }) {
  const { review, published } = useReview()
  return (
    <aside className="mg-rail">
      <RailHead review={review} mark={<Fresh review={review} />} />
      <Nav index={index} go={go} />
      <div className="mg-rail-foot">
        {published === null ? <Foot /> : <Snapshot review={review} at={published} />}
      </div>
    </aside>
  )
}
