import { Tallies } from './group.tsx'
import { linesIn, named } from './pieces.ts'
import { Prose } from './prose.tsx'
import { useReview } from './state.tsx'

/*
 * The cover, the page a review opens on: the record's headline and introduction set large,
 * the groups in the order the record reads them, and the pull request's own description
 * below. The introduction is the agent's guidance for the whole change, so it gets a page
 * of its own rather than a muted paragraph above the first group; the description is the
 * author's, kept apart and labelled as theirs.
 */

export function CoverPage({ go }: { go: (i: number) => void }) {
  const { review } = useReview()
  const groups = named(review)
  const other = review.groups.find((g) => g.other)
  const files = new Set(review.groups.flatMap((g) => g.pieces.map((p) => p.path))).size
  return (
    <article className="mg-cover" data-cover>
      <div className="mg-cover-meta">
        #{review.pr.number} · {review.pr.author} · <code>{review.pr.headBranch}</code> →{' '}
        <code>{review.pr.baseBranch}</code>
      </div>
      <h1 className="mg-cover-title mg-serif">{review.title}</h1>
      {review.text.trim() !== '' && (
        <div className="mg-cover-lede">
          <Prose text={review.text} />
        </div>
      )}
      <section className="mg-cover-order">
        <div className="mg-label">
          {groups.length} group{groups.length === 1 ? '' : 's'} · {files} file
          {files === 1 ? '' : 's'}
        </div>
        <ol>
          {groups.map((g, i) => (
            <li key={g.id}>
              <button type="button" className="mg-cover-group" onClick={() => go(i)}>
                <span className="mg-serif mg-cover-n">{i + 1}</span>
                <span className="mg-cover-name">{g.title}</span>
                <span className="mg-cover-counts">
                  <span className="mg-faint">
                    {g.pieces.length} file{g.pieces.length === 1 ? '' : 's'}
                  </span>
                  <Tallies group={g} pieces={g.pieces} />
                </span>
              </button>
            </li>
          ))}
          {other !== undefined && (
            <li>
              <button type="button" className="mg-cover-group" onClick={() => go(groups.length)}>
                <span className="mg-cover-n mg-faint">·</span>
                <span className="mg-cover-name mg-muted">Other</span>
                <span className="mg-cover-counts mg-faint">
                  {linesIn(other.pieces)} lines no group covers
                </span>
              </button>
            </li>
          )}
        </ol>
      </section>
      {review.pr.body.trim() !== '' && (
        <section className="mg-cover-body">
          <div className="mg-label">The pull request’s description · {review.pr.author}</div>
          <Prose text={review.pr.body} />
        </section>
      )}
    </article>
  )
}
