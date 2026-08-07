import { Glyph } from '../Glyph'
import type { MenuOption } from './Cell'

/** The menu a cell opens. Its own component for the same reason `Cell` is. */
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
        </button>
      ))}
    </div>
  )
}
