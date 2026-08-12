import { Chevron, Glyph, type GlyphName } from '../Glyph'

/**
 * One slot in the primary rail: a label over a value, sometimes a button.
 *
 * Exported rather than kept private to `PrimaryRail`, because it is the unit
 * someone would redesign — a round can adopt this file on its own, or inject a
 * replacement into the live rail. See `templates/skill/references/existing-code.md`,
 * "Leave seams where you will want to design".
 */
/*
 * re-exported by PrimaryRail; declared here so Cell stands alone.
 *
 * Three of these are places inside a study — the collection of them, a round's grid,
 * one design. `catalogue` and `proof` are the two that are not: each is a peer of the
 * whole collection rather than a level inside it, which is exactly why both are
 * destinations in the spine and neither has a cell in the strip.
 *
 * `focus` is two things wearing one name: a page on the stage, where
 * Viewport and Zoom are the design question, or a design's widgets on the
 * specimen sheet at 1:1, where they are not. The header tells them apart by
 * `widget` rather than by screen, because both have knobs and both are one
 * design — the difference is only what sizes it.
 */
export type Screen = 'index' | 'grid' | 'focus' | 'catalogue' | 'proof'

export type MenuOption<T> = {
  label: string
  value: T
  disabled?: boolean
  /** Names the choice, so the list is scannable by shape as well as by word. */
  icon?: GlyphName
  /**
   * What choosing this row would *do*, set against the right edge — the same
   * label-and-value split the cells use, turned on its side.
   *
   * Only worth a word when the rows differ in more than which one is on:
   * picking a viewport is picking a viewport, but picking a worktree either
   * follows a gallery that is up or waits for one to start.
   */
  note?: string
}

export type CellProps = {
  label?: string
  value: React.ReactNode
  icon?: GlyphName
  on?: boolean
  grow?: boolean
  caret?: boolean
  /** Reserve a fixed measure for the value so changing it cannot shift the row. */
  steady?: boolean
  /** Present but not actionable — viewport, zoom and tweaks mean nothing outside focus. */
  inert?: boolean
  title?: string
  onClick?: () => void
  children?: React.ReactNode
}

export function Cell({
  label,
  value,
  icon,
  on,
  grow,
  caret,
  steady,
  inert,
  title,
  onClick,
  children,
}: CellProps) {
  const Tag = onClick && !inert ? 'button' : 'div'
  return (
    <div className="at-cell__slot" data-grow={grow || undefined}>
      <Tag
        className="at-cell"
        data-on={on || undefined}
        data-grow={grow || undefined}
        data-inert={inert || undefined}
        title={title}
        {...(Tag === 'button'
          ? { type: 'button' as const, onClick, 'aria-pressed': Boolean(on) }
          : {})}
      >
        {label && <span className="at-cell__label">{label}</span>}
        <span className="at-cell__value">
          {icon && <Glyph name={icon} size={13} />}
          <span className={steady ? 'at-cell__measure' : undefined}>{value}</span>
          {caret && <Chevron />}
        </span>
      </Tag>
      {children}
    </div>
  )
}
