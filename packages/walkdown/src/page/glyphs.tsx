import type { ReactNode } from 'react'
import type { NoteKind } from '../record/schema.ts'

/*
 * The page's glyphs, one stroke each, drawn in `currentColor` so a utility class sets the
 * colour. The note-kind shapes are Developer Tool's, settled in the visual-language round;
 * the page icon is the stage round's mark for a claim's files.
 */

function Svg({ size, children }: { size: number; children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="block shrink-0"
    >
      {children}
    </svg>
  )
}

const KIND_PATHS: Readonly<Record<NoteKind, ReactNode>> = {
  decision: (
    <>
      <circle cx="8" cy="8" r="6.25" />
      <path d="M5.3 8.2l1.8 1.8 3.6-3.8" />
    </>
  ),
  drift: (
    <>
      <circle cx="4.5" cy="3.5" r="1.5" />
      <circle cx="4.5" cy="12.5" r="1.5" />
      <circle cx="11.5" cy="5.5" r="1.5" />
      <path d="M4.5 5v6M11.5 7c0 2.5-2 3.5-5.5 4.2" />
    </>
  ),
  open: <circle cx="8" cy="8" r="6.25" strokeDasharray="2.4 1.9" />,
  warning: (
    <>
      <path d="M8 2.2L14.3 13.3H1.7z" />
      <path d="M8 6.5v3M8 11.4v.1" />
    </>
  ),
  info: (
    <>
      <circle cx="8" cy="8" r="6.25" />
      <path d="M8 7.3v3.8M8 4.9v.1" />
    </>
  ),
}

export function KindGlyph({ kind, size = 14 }: { kind: NoteKind; size?: number }) {
  return <Svg size={size}>{KIND_PATHS[kind]}</Svg>
}

/** A page with its corner turned: the files a claim's hunks touch. */
export function PageIcon({ size = 13 }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M3.5 1.75h6l3 3v9.5h-9z" />
      <path d="M9.5 1.75v3h3" />
    </Svg>
  )
}

/** What opens has a chevron; opening is never marked with colour. */
export function Chevron({ size = 14 }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M6 3.5L10.5 8 6 12.5" />
    </Svg>
  )
}
