/**
 * The mark, the one glyph in the chrome that is drawn by hand. Every other icon is
 * Lucide's, through the kit's `Icon`, because the two tools share one set; Lucide has
 * nothing that is atelier's mark, which is the exception the shared set allows.
 */
import { MARK_HALF, MARK_PATH, MARK_RIGHT } from './mark'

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
        <rect
          x={MARK_RIGHT}
          y={-60}
          width={MARK_HALF}
          height={220}
          fill="var(--tf-color-mark-tint)"
        />
      </g>
    </svg>
  )
}
