import type { NoteKind } from '../record/schema.ts'
import type { Claim, Stage } from '../view/model.ts'
import { FigureView } from './figure.tsx'
import { Icon } from './glyphs.tsx'
import { codeSpans } from './source.ts'

/*
 * A stage, as the stage round settled it (`.atelier/2026-09/stage-rows/2026-09-24-final/`):
 * a quiet address and "Stage n of m", a serif title, its line, an optional figure, then
 * its claims. The address is the element's id. A stage's own detail, notes, files,
 * headline and exposes are not drawn here: the picked design has none, and the drawer
 * round places them.
 *
 * Phone sizes key off the stage's own width (`@container`), not the viewport, so a stage
 * drawn narrow on a wide screen still reads as it does on a phone.
 */

/** Opens a claim's drawer. The drawer itself is not built yet. */
export type OpenScreen = (screen: string) => void

// Written out whole so Tailwind's scan finds each class.
const HUE: Readonly<Record<NoteKind, string>> = {
  decision: 'text-decision',
  drift: 'text-drift',
  open: 'text-open',
  warning: 'text-warning',
  info: 'text-info',
}

/** Text with `code` in it: the code has to read as code at the start of a claim. */
function Rich({ text }: { text: string }) {
  return codeSpans(text).map((span, i) =>
    span.kind === 'code' ? (
      <code
        key={i}
        className="bg-code-tint px-1.25 py-px font-mono text-[0.84em] font-medium whitespace-nowrap text-code-ink"
      >
        {span.text}
      </code>
    ) : (
      <span key={i}>{span.text}</span>
    ),
  )
}

/** One icon per note kind, a number only when a kind repeats, then the files. */
function Evidence({ claim }: { claim: Claim }) {
  if (claim.notes.length === 0 && claim.files === 0) return null
  return (
    <div className="mt-2 flex flex-wrap items-center gap-3 font-mono text-meta text-muted">
      {claim.notes.map((n) => (
        <span
          key={n.kind}
          title={`${n.count} ${n.kind}${n.count === 1 ? '' : 's'}`}
          className="inline-flex items-center gap-0.75"
        >
          <span className={HUE[n.kind]}>
            <Icon name={n.kind} />
          </span>
          {n.count > 1 && <span className="text-ink">{n.count}</span>}
        </span>
      ))}
      {claim.files > 0 && (
        <span
          title={`${claim.files} ${claim.files === 1 ? 'file' : 'files'} changed`}
          className={`inline-flex items-center gap-1 ${claim.notes.length > 0 ? 'ml-1' : ''}`}
        >
          <Icon name="page" size={13} />
          <span>{claim.files}</span>
        </span>
      )}
    </div>
  )
}

/**
 * A claim is a button: the whole row opens it, and Enter and Space come with the element.
 * Hover and the current claim are not settled; hover borrows `raised` from the study.
 */
export function ClaimView({ claim, onOpen }: { claim: Claim; onOpen: OpenScreen }) {
  return (
    <button
      type="button"
      data-claim={claim.address}
      onClick={() => onOpen(claim.opens)}
      className="flex w-full cursor-pointer items-start gap-3 border-t border-rule py-3 pr-2 text-left hover:bg-raised @xl:py-3.5 @xl:pr-2.5"
    >
      <div className="min-w-0 flex-1">
        <div className="mb-0.5 font-mono text-tag text-muted">{claim.address}</div>
        <div className="leading-[1.4] font-semibold">
          <Rich text={claim.title} />
        </div>
        {claim.line !== null && (
          <p className="mt-1 text-sentence">
            <Rich text={claim.line} />
          </p>
        )}
        <Evidence claim={claim} />
      </div>
      <span className="pt-0.75">
        <Icon name="chevron" />
      </span>
    </button>
  )
}

export function StageView({ stage, onOpen }: { stage: Stage; onOpen: OpenScreen }) {
  return (
    <section className="@container" data-stage={stage.address}>
      <header>
        <div className="flex items-baseline gap-2.5">
          <span className="font-mono text-tag text-muted">{stage.address}</span>
          <span className="font-mono text-label text-muted uppercase">
            Stage {stage.n} of {stage.of}
          </span>
        </div>
        <h3 className="mt-1.5 font-serif text-stage-phone font-medium @xl:text-stage">
          {stage.title}
        </h3>
        {stage.line !== null && (
          <p className="mt-1.5">
            <Rich text={stage.line} />
          </p>
        )}
      </header>
      {stage.figure !== null && (
        <div className="mt-4.5">
          <FigureView figure={stage.figure} />
        </div>
      )}
      {stage.claims.length > 0 && (
        <div className={`border-b border-rule ${stage.figure === null ? 'mt-4' : 'mt-5.5'}`}>
          {stage.claims.map((c) => (
            <ClaimView key={c.id} claim={c} onOpen={onOpen} />
          ))}
        </div>
      )}
    </section>
  )
}
