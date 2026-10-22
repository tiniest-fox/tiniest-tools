import { useState } from 'react'
import { Icon } from '@tiniestfox/kit/ui/icons'
import type { Review, StaleReason } from '../record/model.ts'
import { asMarkdown, storeKey } from './drafts.ts'
import { RailHead } from './rail.tsx'
import { loadKept } from './state.tsx'

/*
 * A record that no longer describes the head, as the stale round chose it
 * (`.atelier/2026-10/pr-review-page/2026-10-22-final/stale-record.tsx`): a report in place of
 * the record, with no groups and no submit. It names each range that changed and each new
 * hunk, says what the author runs to regenerate the record, and lists the drafts written
 * against the old one, which stay in this browser and can be copied out.
 */

const short = (sha: string): string => sha.slice(0, 7)

const KIND: Readonly<Record<StaleReason['kind'], string>> = {
  range: 'range changed',
  hunk: 'new hunk',
  missing: 'commit missing',
}

function OldDrafts({ review }: { review: Review }) {
  const { drafts } = loadKept(storeKey(review))
  const [copied, setCopied] = useState(false)
  if (drafts.length === 0) return null
  const copy = (): void => {
    void navigator.clipboard.writeText(asMarkdown(drafts)).then(() => setCopied(true))
  }
  return (
    <div className="mg-box" data-old-drafts>
      <div className="mg-label">
        {drafts.length} draft{drafts.length === 1 ? '' : 's'} written against{' '}
        {short(review.record.head)}
      </div>
      <p className="mg-muted">
        Kept in this browser under the old record. They do not carry to a new one, because their
        lines may have moved.
      </p>
      {drafts.map((d) => (
        <div key={`${d.side}:${d.path}:${d.line}`} className="mg-olddraft">
          <code>
            {d.path}:{d.line}
            {d.side === 'LEFT' ? ' (removed)' : ''}
          </code>
          <span>{d.body}</span>
        </div>
      ))}
      <button type="button" className="mg-btn" onClick={copy}>
        <Icon name={copied ? 'check' : 'copy'} size={13} />
        {copied ? 'Copied' : 'Copy all as markdown'}
      </button>
    </div>
  )
}

export function StalePage({ review }: { review: Review }) {
  const reasons = review.freshness.fresh ? [] : review.freshness.reasons
  const was = short(review.record.head)
  const now = short(review.pr.head)
  return (
    <div className="mg">
      <aside className="mg-rail">
        <RailHead
          review={review}
          mark={
            <span
              className="mg-stale"
              title={`The record was written at ${was}; the PR is at ${now}`}
            >
              ● stale · {was} → {now}
            </span>
          }
        />
        <div className="mg-rail-gone mg-muted">
          The record’s groups are not shown: they describe code the PR no longer has.
        </div>
      </aside>
      <main className="mg-main">
        <div className="mg-report" data-stale>
          <h2 className="mg-serif">This record is out of date</h2>
          <p>
            It was written for <code>{was}</code>. The PR is now at <code>{now}</code>, and the
            record no longer matches it in{' '}
            {reasons.length === 1 ? 'one place' : `${reasons.length} places`}:
          </p>
          <ul className="mg-found">
            {reasons.map((f) => (
              <li key={`${f.kind}:${f.where}`}>
                <span className="mg-found-kind">{KIND[f.kind]}</span>
                <code>{f.where}</code>
                <span className="mg-muted">{f.message}</span>
              </li>
            ))}
          </ul>
          <div className="mg-box">
            <div className="mg-label">To regenerate</div>
            <p>
              The author’s agent updates the record at <code>{now}</code>, then pushes it:
            </p>
            <pre>
              margin check {review.pr.number}
              {'\n'}margin push {review.pr.number}
            </pre>
            <p className="mg-muted">
              Run <code>margin review {review.pr.number}</code> again once it is pushed.
            </p>
          </div>
          <OldDrafts review={review} />
        </div>
      </main>
    </div>
  )
}
