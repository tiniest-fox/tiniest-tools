import './phone.css'
import { useState, type ReactNode } from 'react'
import { Icon, type IconName } from '@tiniestfox/kit/ui/icons'

/**
 * The phone's one header line: back, what you are on, and a More menu.
 *
 * Back steps up a level — design to round to library — and the places beside the library
 * are `PhoneBar`'s, on the screens that list something. What the desk lays out as header
 * cells sits behind More.
 */
export function PhoneHead({
  title,
  sub,
  onBack,
  back,
  more,
}: {
  title: ReactNode
  sub?: ReactNode
  /** Null on the library, and on a round in an export, which has nowhere above it. */
  onBack: (() => void) | null
  /** What Back goes to, for its label. */
  back?: string
  /** The menu's rows. Null for no menu at all. */
  more: ReactNode | null
}) {
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)
  return (
    <>
      <header className="at-phone__head">
        {onBack !== null && (
          <button
            type="button"
            className="at-phone__icon"
            onClick={onBack}
            aria-label={`Back to ${back ?? 'the level above'}`}
          >
            <Icon name="prev" size={18} />
          </button>
        )}
        <div className="at-phone__title" data-alone={onBack === null || undefined}>
          <b>{title}</b>
          {sub !== undefined && <span>{sub}</span>}
        </div>
        {more !== null && (
          <button
            type="button"
            className="at-phone__icon"
            aria-label="More"
            aria-expanded={open}
            onClick={() => setOpen((was) => !was)}
          >
            <Icon name="more" size={18} />
          </button>
        )}
      </header>
      {open && more !== null && (
        <>
          {/* A scrim rather than an outside-click listener: a tap that closes the
              menu must not also land on whatever is under it. */}
          <div className="at-phone__scrim" onClick={close} />
          {/* Any row chosen is the end of the menu, so a click anywhere in it closes it
              once the row has done its work. */}
          <div className="at-phone__menu" role="menu" onClick={close}>
            {more}
          </div>
        </>
      )}
    </>
  )
}

/** One row of the More menu. */
export function MenuRow({
  icon,
  label,
  note,
  onClick,
}: {
  icon: IconName
  label: string
  /** How the thing it opens stands, against the right edge. */
  note?: string | undefined
  onClick: () => void
}) {
  return (
    <button type="button" role="menuitem" className="at-phone__row" onClick={onClick}>
      <Icon name={icon} size={18} />
      <span className="at-phone__rowName">{label}</span>
      {note !== undefined && <span className="at-phone__rowNote">{note}</span>}
    </button>
  )
}

/**
 * Viewport, as a phone has it: the design at the phone's own width, or the desk
 * layout scaled down to fit. Tablet and laptop presets and zoom are desk questions,
 * and a phone answering them would be drawing a width it does not have.
 */
export function ViewportRow({ desk, onDesk }: { desk: boolean; onDesk: (desk: boolean) => void }) {
  return (
    <>
      <div className="at-phone__label">Viewport</div>
      <div className="at-phone__seg" role="radiogroup" aria-label="Viewport">
        <button type="button" role="radio" aria-checked={!desk} onClick={() => onDesk(false)}>
          <Icon name="phone" size={14} /> Phone
        </button>
        <button type="button" role="radio" aria-checked={desk} onClick={() => onDesk(true)}>
          <Icon name="laptop" size={14} /> Desk, fitted
        </button>
      </div>
    </>
  )
}
