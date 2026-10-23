import { AskHere } from './ask.tsx'
import { Tallies } from './group.tsx'
import type { Review } from '../record/model.ts'
import { linesIn, named, numberOf } from './pieces.ts'
import { Prose } from './prose.tsx'
import { useReview } from './state.tsx'
import { Unmarked } from './terms.tsx'

/*
 * The cover, the page a review opens on: the record's headline and introduction set large,
 * the groups in the order the record reads them, the record's terms, and the pull request's
 * own description below. The introduction is the agent's guidance for the whole change, so it gets a page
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
      <AskHere where={{ kind: 'cover' }} />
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
      <Glossary review={review} go={go} />
      {review.pr.body.trim() !== '' && (
        <section className="mg-cover-body">
          <div className="mg-label">The pull request’s description · {review.pr.author}</div>
          {/* The author's words, not the record's: check never reads them, so nothing here is marked. */}
          <Unmarked>
            <Prose text={review.pr.body} />
          </Unmarked>
        </section>
      )}
    </article>
  )
}

/*
 * Every term the record defines, in its order: the word, its aliases, the definition and the
 * groups whose prose uses it. A mark's click lands here, on the entry's `data-term`. The
 * definitions are not themselves marked, so a definition never points at another.
 */
function Glossary({ review, go }: { review: Review; go: (i: number) => void }) {
  if (review.glossary.length === 0) return null
  return (
    <section className="mg-cover-glossary">
      <div className="mg-label">
        Glossary · {review.glossary.length} term{review.glossary.length === 1 ? '' : 's'}
      </div>
      <dl>
        {review.glossary.map((t, i) => (
          <div key={t.term} className="mg-gloss" data-term={i}>
            <dt>
              <span className="mg-gloss-term">{t.term}</span>
              {t.aliases.length > 0 && (
                <span className="mg-faint mg-gloss-aliases">also {t.aliases.join(', ')}</span>
              )}
            </dt>
            <dd>
              <Unmarked>
                <Prose text={t.definition} />
              </Unmarked>
              <div className="mg-gloss-uses">
                {t.introduction && <span className="mg-faint">the introduction</span>}
                {t.groups.map((id) => (
                  <button
                    key={id}
                    type="button"
                    className="mg-gloss-use"
                    onClick={() => go(review.groups.findIndex((g) => g.id === id))}
                  >
                    <span className="mg-serif mg-cover-n">{numberOf(review, id)}</span>
                    {review.groups.find((g) => g.id === id)?.title ?? id}
                  </button>
                ))}
                {!t.introduction && t.groups.length === 0 && (
                  <span className="mg-faint">used nowhere in the record</span>
                )}
              </div>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
