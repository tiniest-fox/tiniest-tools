import type { ReactNode } from 'react'

/*
 * One line that says what produced what sits under it, as the Log round drew a run's
 * (`.atelier/2026-10/stillroom-log/2026-10-02-final/`): the command in bold mono after a `$`,
 * then short facts in muted mono — a commit, a time, a duration — with an outcome in its hue,
 * and a note at the far end for whatever the reader should not miss. Styled by
 * `controls.css`.
 */

export interface CaptionFact {
  readonly text: ReactNode
  /** `ok` and `bad` are an outcome's hues; `warn` is a mark like `dirty`. Muted otherwise. */
  readonly tone?: 'ok' | 'bad' | 'warn'
  readonly title?: string
}

export interface CaptionBarProps {
  /** What was run, drawn after a `$`. */
  readonly command?: string
  readonly facts?: readonly CaptionFact[]
  /** At the far end, in the warning hue. */
  readonly note?: ReactNode
  readonly className?: string
}

export function CaptionBar({ command, facts = [], note, className }: CaptionBarProps) {
  return (
    <div className={className === undefined ? 'tf-caption' : `tf-caption ${className}`}>
      {command === undefined ? null : (
        <span className="tf-caption-command">
          <span aria-hidden="true">$ </span>
          {command}
        </span>
      )}
      {facts.map((f, i) => (
        <span key={i} className="tf-caption-fact" data-tone={f.tone} title={f.title}>
          {f.text}
        </span>
      ))}
      {note === undefined || note === null ? null : <span className="tf-caption-note">{note}</span>}
    </div>
  )
}
