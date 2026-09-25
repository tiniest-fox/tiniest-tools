import type { ReactNode } from 'react'
import type { NoteKind } from '../record/schema.ts'
import { codeSpans } from './source.ts'

// Written out whole so Tailwind's scan finds each class.
export const HUE: Readonly<Record<NoteKind, string>> = {
  decision: 'text-decision',
  drift: 'text-drift',
  open: 'text-open',
  warning: 'text-warning',
  info: 'text-info',
}

export const TINT: Readonly<Record<NoteKind, string>> = {
  decision: 'bg-decision-tint',
  drift: 'bg-drift-tint',
  open: 'bg-open-tint',
  warning: 'bg-warning-tint',
  info: 'bg-info-tint',
}

/** Inline code in a title, a sentence or a note body: mono on the violet tint. */
export const CODE = 'bg-code-tint px-1.25 py-px font-mono text-[0.84em] font-medium text-code-ink'

/** Text with `code` in it: the code has to read as code at the start of a claim. */
export function Rich({ text }: { text: string }) {
  return codeSpans(text).map((span, i) =>
    span.kind === 'code' ? (
      <code key={i} className={`${CODE} whitespace-nowrap`}>
        {span.text}
      </code>
    ) : (
      <span key={i}>{span.text}</span>
    ),
  )
}

/** A section's mono label: `NOTES · 2`, `FILES · 1`. */
export function Label({ children }: { children: ReactNode }) {
  return <div className="mb-2.5 font-mono text-label text-muted uppercase">{children}</div>
}
