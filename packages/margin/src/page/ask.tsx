import { useState } from 'react'
import { Icon } from '@tiniestfox/kit/ui/icons'
import { promptOf, whereKey, whereLabel, type Where } from './prompt.ts'
import { useReview } from './state.tsx'

/*
 * The ask control, as the ask round chose it
 * (`.atelier/2026-10/margin-ask/2026-10-22-final/its-own-mark-v2.tsx`): a `?` beside a line's
 * `+`, and an `Ask` pill under a group's text and under the cover's introduction, each opening
 * a box of its own in the question's colour. Copy puts a prompt on the clipboard for the
 * reviewer's own session; nothing is kept, so closing the box is the end of it here.
 *
 * A published page has no ask: its prompt sends the reader's agent to `margin review --json`
 * in a checkout the reader may not have, so neither the pill nor the `?` is drawn there.
 */

/** Whether the box open is the one at `w`. */
export const isAsking = (asking: Where | null, w: Where): boolean =>
  asking !== null && whereKey(asking) === whereKey(w)

/** Where the copy has got to: `refused` when the browser would not take it. */
type Copy = 'idle' | 'copied' | 'refused'

export function AskBox({ where, wide }: { where: Where; wide: boolean }) {
  const r = useReview()
  const [question, setQuestion] = useState('')
  const [copy, setCopy] = useState<Copy>('idle')
  const prompt = promptOf(r.review, where, question)
  const doCopy = (): void => {
    // The page is served on the loopback host, a secure context, but a browser may still refuse.
    const writing =
      'clipboard' in navigator
        ? navigator.clipboard.writeText(prompt)
        : Promise.reject(new Error('no clipboard'))
    writing.then(
      () => setCopy('copied'),
      () => setCopy('refused'),
    )
  }
  const close = (): void => r.ask(null)
  return (
    <div
      className={`mg-ask${wide ? ' mg-ask-wide' : ''}`}
      data-ask
      onKeyDown={(e) => {
        if (e.key === 'Escape') close()
      }}
    >
      <div className="mg-ask-head">
        <b>Ask</b> {whereLabel(r.review, where)}
        <span className="mg-ask-local">stays local</span>
      </div>
      <textarea
        value={question}
        onChange={(e) => {
          setQuestion(e.target.value)
          // What was copied is no longer what the field says.
          setCopy('idle')
        }}
        placeholder="Your question"
        aria-label="Your question"
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- the reviewer just asked to write here
        autoFocus
      />
      {copy === 'refused' && (
        <>
          <div className="mg-ask-refused">
            The browser refused the clipboard. Copy it from here:
          </div>
          <pre className="mg-ask-prompt">{prompt}</pre>
        </>
      )}
      <div className="mg-comment-actions">
        <button type="button" className="mg-btn mg-btn-quiet" onClick={close}>
          {copy === 'copied' ? 'Close' : 'Cancel'}
        </button>
        {copy === 'copied' ? (
          <button type="button" className="mg-btn mg-ask-copied" onClick={doCopy}>
            <Icon name="check" size={13} /> Copied
          </button>
        ) : (
          <button
            type="button"
            className="mg-btn mg-btn-primary"
            disabled={question.trim() === ''}
            onClick={doCopy}
          >
            <Icon name="copy" size={13} /> Copy
          </button>
        )}
      </div>
    </div>
  )
}

/** A group's or the cover's ask: the box when open, the pill that opens it when not. */
export function AskHere({ where }: { where: Where }) {
  const r = useReview()
  if (r.published !== null) return null
  if (isAsking(r.asking, where)) return <AskBox where={where} wide />
  return (
    <button type="button" className="mg-ask-open" onClick={() => r.ask(where)}>
      <span className="mg-ask-glyph">?</span> Ask
    </button>
  )
}

/** The `?` in a line's gutter, beside the `+`. */
export function AskMark({ where }: { where: Extract<Where, { kind: 'line' }> }) {
  const r = useReview()
  if (r.published !== null) return null
  return (
    <button
      type="button"
      className="mg-ask-q"
      data-on={isAsking(r.asking, where) ? '' : undefined}
      aria-label={`Ask about ${where.side === 'LEFT' ? 'removed line' : 'line'} ${where.from}`}
      onClick={() => r.ask(where)}
    >
      ?
    </button>
  )
}
