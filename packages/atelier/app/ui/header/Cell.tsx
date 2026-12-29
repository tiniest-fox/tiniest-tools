import { Icon, type IconName } from '@tiniestfox/kit/ui/icons'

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
 * one design. `inspiration` is a fourth: a study's references, or one of them opened. `catalogue` and `proof` are the two that are not: each is a peer of the
 * whole collection rather than a level inside it, which is exactly why both are
 * destinations in the spine and neither has a cell in the strip.
 *
 * `focus` is two things wearing one name: a page on the stage, where
 * Viewport and Zoom are the design question, or a design's widgets on the
 * specimen sheet at 1:1, where they are not. The header tells them apart by
 * `widget` rather than by screen, because both have knobs and both are one
 * design — the difference is only what sizes it.
 */
export type Screen = 'index' | 'grid' | 'focus' | 'catalogue' | 'proof' | 'record' | 'inspiration'

export type MenuOption<T> = {
  label: string
  value: T
  disabled?: boolean
  /** Names the choice, so the list is scannable by shape as well as by word. */
  icon?: IconName
  /**
   * What choosing this row would *do*, set against the right edge — the same
   * label-and-value split the cells use, turned on its side.
   *
   * Only worth a word when the rows differ in more than which one is on:
   * picking a viewport is picking a viewport, but a worktree's new tab either
   * lands on a gallery that is up or waits for one to start.
   */
  note?: string
  /**
   * Something waiting at the far end, as a glyph and a number — outside the
   * right edge, past the note.
   *
   * A second slot rather than more words in `note`, because the two answer
   * different questions and only one of them is about the *choosing*. The note
   * says what picking this row would do; this says what is there when you arrive,
   * which is a property of the destination and would go stale in the note's voice.
   * Its only user is the checkout list, where it carries the proof count — the
   * mark that says why a row with no round differences is on the list at all.
   *
   * Not on the left with `icon`: an icon on some rows and not others indents those
   * labels and nothing else, so a list of branch names stops lining up.
   */
  tag?: { icon: IconName; text: string; title: string }
  /**
   * Somewhere to go, when choosing this row means leaving this gallery.
   *
   * A row with one is drawn as a link and opens in a new tab: the checkout list
   * is the only user, and another checkout's gallery is another origin, so the
   * row you clicked in has to stay where it is — and a real address is what
   * makes cmd-click, middle-click, hover and drag all do what the browser does.
   * `onSelect` still fires, so the menu closes the way it does for a button.
   */
  href?: string
}

export type CellProps = {
  label?: string
  value: React.ReactNode
  icon?: IconName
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
          {icon && <Icon name={icon} size={13} />}
          <span className={steady ? 'at-cell__measure' : undefined}>{value}</span>
          {caret && <Icon name="dropdown" size={9} />}
        </span>
      </Tag>
      {children}
    </div>
  )
}
