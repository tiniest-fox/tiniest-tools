/**
 * The chrome's icons. Small enough to draw inline; keeping them here means the
 * header never reaches for an icon font or a dependency.
 */
import { MARK_HALF, MARK_PATH, MARK_RIGHT } from './mark'

const stroke = {
  stroke: 'currentColor',
  strokeWidth: 1.4,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  fill: 'none',
}

/**
 * The mark: a painter's palette, bisected.
 *
 * Inline rather than the `/favicon.svg` the tab strip gets, because the two
 * halves come from custom properties so the mark follows the chrome's theme,
 * and an `<img>` cannot be recoloured. The geometry is shared with the files in
 * `public/`; both come out of `scripts/icon.mjs`.
 *
 * The wells and the thumb hole are cut out of the path, not painted, so they
 * show the header behind them on either theme. That is also why this is the one
 * glyph here that does not use `currentColor`: it has two inks, and the ground
 * is a third thing it deliberately does not draw.
 */
export function Mark({ size = 20 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      aria-hidden
      focusable="false"
      className="at-glyph"
    >
      <defs>
        <clipPath id="at-mark">
          <path d={MARK_PATH} clipRule="evenodd" />
        </clipPath>
      </defs>
      <g clipPath="url(#at-mark)">
        <rect x={-60} y={-60} width={MARK_HALF} height={220} fill="var(--mark-solid)" />
        <rect x={MARK_RIGHT} y={-60} width={MARK_HALF} height={220} fill="var(--mark-tint)" />
      </g>
    </svg>
  )
}

export type GlyphName =
  | 'frame'
  | 'zoom'
  | 'sliders'
  | 'grip'
  | 'home'
  | 'close'
  // The tweaks card's two docking states, drawn as the thing itself: a panel
  // against an edge, and the same panel standing off one. Each button shows the
  // state it would put you in, and the left-hand pair is these mirrored.
  | 'dock'
  | 'float'
  // Row glyphs, one per menu option. `frame` and `zoom` name the cells; these
  // name the choices inside them, so a row is scannable by shape.
  | 'phone'
  | 'tablet'
  | 'laptop'
  | 'full'
  | 'fit'
  // The handoff cell and what the toast says back. Two offset sheets is the one
  // copy convention nobody has to be taught, and the tick is the only mark that
  // reads as "done" at 13px without a word beside it.
  | 'copy'
  | 'check'
  // The Worktree cell. Two lines of work off one history, which is the thing
  // being switched between — the checkout, not the branch name on it.
  | 'branch'
  // The section of the catalogue holding components that cannot be drawn yet. The one
  // glyph here that is a warning rather than a noun, which is why it is the one shape
  // nothing else in the set could be mistaken for.
  | 'warn'
  // The Pin cell, and the marker each pin leaves on the design. A teardrop,
  // because it is the one shape in the set that points at something — every other
  // glyph here names a thing, and this one names a place on it.
  | 'pin'
  // The Catalogue cell, beside Collection's roof. Three squares of four, because
  // a catalogue is a set of parts and the missing corner is what stops it reading
  // as a window — `frame`, `full` and `laptop` are all four-cornered rectangles at
  // this size, and a complete grid would join them.
  | 'blocks'
  // The Proofs destination. One loose sheet, because that is literally what a proof
  // is — one `.tsx` file rendering one component, deleted once it has answered. The
  // dog-eared corner is what keeps it apart from the other rectangles at this size:
  // `frame`, `full` and `laptop` all have four corners, and `blocks` has three
  // squares. A folded corner is also the one mark in the set that says *provisional*.
  | 'file'

export function Glyph({ name, size = 13 }: { name: GlyphName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      aria-hidden
      focusable="false"
      className="at-glyph"
    >
      {name === 'copy' && (
        <g {...stroke}>
          <rect x="5.2" y="1.8" width="9" height="9" rx="1.2" />
          <path d="M10.8 13.2v1a1 1 0 0 1-1 1H2.8a1 1 0 0 1-1-1V5.2a1 1 0 0 1 1-1h1" />
        </g>
      )}
      {name === 'check' && <path d="M2.5 8.6 6.2 12.3 13.5 4.4" {...stroke} />}
      {name === 'branch' && (
        <g {...stroke}>
          <circle cx="4.6" cy="3.6" r="1.7" />
          <circle cx="4.6" cy="12.4" r="1.7" />
          <circle cx="11.4" cy="3.6" r="1.7" />
          <path d="M4.6 5.3v5.4" />
          <path d="M11.4 5.3v1.3a2.4 2.4 0 0 1-2.4 2.4H7a2.4 2.4 0 0 0-2.4 2.4" />
        </g>
      )}
      {name === 'frame' && (
        <g {...stroke}>
          <rect x="1.5" y="3" width="13" height="9.5" rx="1" />
          <path d="M5.5 12.5v1.5M10.5 12.5v1.5" />
        </g>
      )}
      {name === 'zoom' && (
        <g {...stroke}>
          <circle cx="7" cy="7" r="4.5" />
          <path d="M10.5 10.5 14.5 14.5M5.2 7h3.6M7 5.2v3.6" />
        </g>
      )}
      {name === 'sliders' && (
        <g {...stroke}>
          <path d="M2 4.5h12M2 8h12M2 11.5h12" />
          <circle cx="5.5" cy="4.5" r="1.5" fill="currentColor" stroke="none" />
          <circle cx="10" cy="8" r="1.5" fill="currentColor" stroke="none" />
          <circle cx="6.5" cy="11.5" r="1.5" fill="currentColor" stroke="none" />
        </g>
      )}
      {name === 'home' && (
        <path d="M2 7.2 8 2.5l6 4.7V13a.8.8 0 0 1-.8.8H2.8A.8.8 0 0 1 2 13Z" {...stroke} />
      )}
      {name === 'warn' && (
        <g {...stroke}>
          <path d="M8 2.2 14.6 13.4a.8.8 0 0 1-.7 1.2H2.1a.8.8 0 0 1-.7-1.2Z" />
          <path d="M8 6.4v3.4" />
          <circle cx="8" cy="12" r="0.5" fill="currentColor" stroke="none" />
        </g>
      )}
      {name === 'blocks' && (
        <g {...stroke}>
          <rect x="2" y="2" width="5.6" height="5.6" rx="1" />
          <rect x="8.4" y="2" width="5.6" height="5.6" rx="1" />
          <rect x="2" y="8.4" width="5.6" height="5.6" rx="1" />
        </g>
      )}
      {name === 'file' && (
        <g {...stroke}>
          <path d="M3.6 3.2a1.2 1.2 0 0 1 1.2-1.2h4.6l3 3v7.8a1.2 1.2 0 0 1-1.2 1.2H4.8a1.2 1.2 0 0 1-1.2-1.2Z" />
          <path d="M9.4 2v1.8a1.2 1.2 0 0 0 1.2 1.2h1.8" />
        </g>
      )}
      {name === 'pin' && (
        <g {...stroke}>
          <path d="M8 14.6c0 0 4.8-4.9 4.8-8.2a4.8 4.8 0 1 0-9.6 0c0 3.3 4.8 8.2 4.8 8.2Z" />
          <circle cx="8" cy="6.3" r="1.7" />
        </g>
      )}
      {name === 'close' && <path d="M4 4l8 8M12 4l-8 8" {...stroke} />}
      {name === 'dock' && (
        <>
          <rect x="2" y="3" width="12" height="10" rx="1" {...stroke} strokeWidth="1.2" />
          <rect x="9.6" y="3" width="4.4" height="10" rx="1" fill="currentColor" />
        </>
      )}
      {name === 'float' && (
        <>
          <rect x="1.5" y="2.5" width="13" height="11" rx="1" {...stroke} strokeWidth="1.2" />
          <rect x="8.5" y="4.5" width="4" height="7" rx="0.5" fill="currentColor" />
        </>
      )}
      {name === 'grip' && (
        <g fill="currentColor">
          {[4, 8, 12].map((y) =>
            [5.5, 10.5].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1" />),
          )}
        </g>
      )}
      {name === 'phone' && (
        <g {...stroke}>
          <rect x="5" y="2" width="6" height="12" rx="1" />
          <path d="M7 12.2h2" />
        </g>
      )}
      {name === 'tablet' && (
        <g {...stroke}>
          <rect x="3.5" y="2.5" width="9" height="11" rx="1" />
          <path d="M7 11.6h2" />
        </g>
      )}
      {name === 'laptop' && (
        <g {...stroke}>
          <rect x="3" y="3.5" width="10" height="7" rx="1" />
          <path d="M1.6 12.6h12.8" />
        </g>
      )}
      {name === 'full' && (
        <g {...stroke}>
          <rect x="1.8" y="3.2" width="12.4" height="9.6" rx="1" />
          <path d="M1.8 6h12.4" />
        </g>
      )}
      {name === 'fit' && <path d="M2.6 6V3h3M13.4 6V3h-3M2.6 10v3h3M13.4 10v3h-3" {...stroke} />}
    </svg>
  )
}

export function Chevron({ size = 9 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 12 12"
      fill="none"
      aria-hidden
      focusable="false"
      className="at-glyph"
    >
      <path
        d="M2.5 4.5 6 8l3.5-3.5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
