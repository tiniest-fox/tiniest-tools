import type { StepLabel } from '../view/model.ts'
import { hoverOf } from './rich.tsx'
import type { OpenPage } from './row.tsx'
import { Chevron } from './row.tsx'

/*
 * A label step: words rather than a claim, set in mono as the fan round drew a fan's
 * start (`.atelier/2026-09/fan-out/2026-09-25-final/pinned-fan.tsx`), with the line it is
 * from under it. It has no number, no address and no evidence. One that names a claim
 * is a button that opens that claim's drawer, with the claim's id and a chevron.
 */

/** The label's words, where they are from, and the claim it opens. */
function LabelText({ label }: { label: StepLabel }) {
  return (
    <span className="flex min-w-0 flex-1 items-start gap-2">
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <code className="font-mono text-code [overflow-wrap:anywhere] text-ink">{label.text}</code>
        {label.where !== null && (
          <span className="font-mono text-where break-all text-muted">{label.where}</span>
        )}
        {label.opens !== null && (
          <span className="font-mono text-tag text-muted">{label.claim}</span>
        )}
      </span>
      {label.opens !== null && (
        <span className="mt-0.5">
          <Chevron leaf={null} />
        </span>
      )}
    </span>
  )
}

/**
 * A label, in whatever box `className` gives it. `data-opens` is what `walkdown audit`
 * clicks to open the label's claim, which has no row of its own.
 */
export function LabelStep({
  label,
  current,
  onOpen,
  className,
}: {
  label: StepLabel
  current: string | null
  onOpen: OpenPage
  className: string
}) {
  const opens = label.opens
  if (opens === null) {
    return (
      <div data-label className={`flex min-w-0 ${className}`}>
        <LabelText label={label} />
      </div>
    )
  }
  return (
    <button
      type="button"
      data-label
      data-opens={opens}
      aria-current={opens === current ? 'true' : undefined}
      onClick={() => onOpen(opens)}
      className={`flex w-full min-w-0 cursor-pointer text-left ${hoverOf(null, opens === current)} ${className}`}
    >
      <LabelText label={label} />
    </button>
  )
}
