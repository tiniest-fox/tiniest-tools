import { Glyph } from '../Glyph'
import './menu.css'
import type { MenuOption } from './Cell'

/**
 * The menu a control opens. Its own component for the same reason `Cell` is.
 *
 * It imports its own CSS, which it did not until the spine grew a checkout: the
 * rules lived in `header.css`, so a `Dropdown` rendered anywhere the header was
 * not came out `position: static` and fell into the normal flow. It worked in the
 * application only because the header always mounts.
 */
export function Dropdown<T extends string | number>({
  options,
  value,
  onSelect,
}: {
  options: MenuOption<T>[]
  value: T
  onSelect: (value: T) => void
}) {
  return (
    <div className="at-menu" role="menu">
      {options.map((option) => (
        <button
          key={String(option.value)}
          type="button"
          role="menuitemradio"
          aria-checked={option.value === value}
          className="at-menu__item"
          data-on={option.value === value || undefined}
          disabled={option.disabled}
          /* The whole row, not the label: a name cut by the menu's ceiling has to
             be readable in full from wherever the pointer already is. */
          title={option.label}
          onClick={() => onSelect(option.value)}
        >
          <span className="at-menu__tick">{option.value === value ? '›' : ''}</span>
          {option.icon && <Glyph name={option.icon} size={13} />}
          <span className="at-menu__label">{option.label}</span>
          {option.note && <span className="at-menu__note">{option.note}</span>}
          {/* Its own `title`, which overrides the row's on hover: the glyph and a
              number are the compact form, and the words are what say which of the
              two is which. */}
          {option.tag && (
            <span className="at-menu__tag" title={option.tag.title}>
              <Glyph name={option.tag.icon} size={13} />
              {option.tag.text}
            </span>
          )}
        </button>
      ))}
    </div>
  )
}
