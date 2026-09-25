import type { ReactNode } from 'react'
import type { ClaimKind } from '../record/schema.ts'
import { codeSpans } from './source.ts'

// Written out whole so Tailwind's scan finds each class.
export const HUE: Readonly<Record<ClaimKind, string>> = {
  tradeoff: 'text-tradeoff',
  open: 'text-open',
  risk: 'text-risk',
  breaking: 'text-breaking',
  measured: 'text-measured',
}

/** A typed row's ground, and the deeper one it takes under the pointer and while open. */
const TINT: Readonly<Record<ClaimKind, { rest: string; hover: string; open: string }>> = {
  tradeoff: {
    rest: 'bg-tradeoff-tint',
    hover: 'hover:bg-tradeoff-hover',
    open: 'bg-tradeoff-hover',
  },
  open: { rest: 'bg-open-tint', hover: 'hover:bg-open-hover', open: 'bg-open-hover' },
  risk: { rest: 'bg-risk-tint', hover: 'hover:bg-risk-hover', open: 'bg-risk-hover' },
  breaking: {
    rest: 'bg-breaking-tint',
    hover: 'hover:bg-breaking-hover',
    open: 'bg-breaking-hover',
  },
  measured: {
    rest: 'bg-measured-tint',
    hover: 'hover:bg-measured-hover',
    open: 'bg-measured-hover',
  },
}

/** The ground a row sits on: a typed row on its kind's tint, which the row itself owns. */
export const tintOf = (kind: ClaimKind | null): string => (kind === null ? '' : TINT[kind].rest)

/**
 * What the clickable part of a row takes under the pointer and while its drawer is open:
 * `raised` on a plain row, the kind's deeper tint on a typed one, since `raised` would
 * lighten a tint rather than mark it.
 */
export function hoverOf(kind: ClaimKind | null, current: boolean): string {
  if (kind === null) return `hover:bg-raised ${current ? 'bg-raised' : ''}`
  return `${TINT[kind].hover} ${current ? TINT[kind].open : ''}`
}

/** Inline code in a title, a sentence or a markdown block: mono on the violet tint. */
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

/** A section's mono label: `CLAIMS · 2`, `FILES · 1`. */
export function Label({ children }: { children: ReactNode }) {
  return <div className="mb-2.5 font-mono text-label text-muted uppercase">{children}</div>
}
