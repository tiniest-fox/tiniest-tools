import type { ReactNode } from 'react'

/*
 * The small pieces a record is described with: a named field, an outcome pill, a tag, and the
 * mark that says a block is pseudo-code. Drawn
 * as stillroom's Exhibits and Log rounds settled them (`.atelier/2026-10/stillroom-exhibits/`
 * and `stillroom-log/`, `2026-10-02-final`). Styled by `controls.css`.
 */

export interface FieldProps {
  readonly name: string
  /** One muted sentence under the name, saying what the field is. */
  readonly description?: ReactNode
  /**
   * `stack`: the name over its description over the value, with a rule after, for a sidebar.
   * `inline`: the name in a narrow column on the value's first line, for a margin; a value
   * that wraps wraps under itself, never beside the name.
   */
  readonly layout?: 'stack' | 'inline'
  readonly children: ReactNode
}

export function Field({ name, description, layout = 'stack', children }: FieldProps) {
  if (layout === 'inline') {
    return (
      <div className="tf-field" data-layout="inline">
        <span className="tf-field-name">{name}</span>
        <span className="tf-field-value">{children}</span>
      </div>
    )
  }
  return (
    <section className="tf-field" data-layout="stack">
      <span className="tf-field-head">
        <span className="tf-field-name">{name}</span>
        {description === undefined || description === null ? null : (
          <span className="tf-field-about">{description}</span>
        )}
      </span>
      <div className="tf-field-value">{children}</div>
    </section>
  )
}

export interface PillProps {
  /** A supporting hue, or `quiet` for what did not happen: grey, its dot hollow. */
  readonly tone: 'open' | 'breaking' | 'risk' | 'measured' | 'tradeoff' | 'quiet'
  /** A dot before the text. */
  readonly dot?: boolean
  readonly title?: string
  readonly children: ReactNode
}

/** An outcome, rounded and tinted: `ran`, `failed · exited 1`, `not run`. */
export function Pill({ tone, dot = true, title, children }: PillProps) {
  return (
    <span className="tf-pill" data-tone={tone} title={title}>
      {dot ? <span className="tf-pill-dot" /> : null}
      {children}
    </span>
  )
}

/** A name in a bordered mono box: a table a step reads. */
export function Tag({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <span className="tf-tag" title={title}>
      {children}
    </span>
  )
}

/**
 * Pseudo-code's mark: its block inside a dashed edge with `pseudo` set in it, so it is never
 * read as code that runs. The same in every tool; what it holds is the tool's.
 */
export function PseudoMark({ children }: { children: ReactNode }) {
  return (
    <div className="tf-pseudo" data-pseudo="">
      <span className="tf-pseudo-label" aria-hidden="true">
        pseudo
      </span>
      {children}
    </div>
  )
}
