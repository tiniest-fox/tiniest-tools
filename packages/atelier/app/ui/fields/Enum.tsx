/**
 * Enum — *list to four, dropdown after.*
 *
 * Every option on screen while there are few enough to be worth the height, and
 * a dropdown the moment there are not. It replaced a segmented row that held
 * three options and sometimes four and then changed shape without warning, so
 * two five-option knobs made the panel look like two different tools. It costs
 * more vertical space and buys a control that does not rearrange itself as a
 * manifest grows.
 *
 * Settled in `.atelier/2026-07/tweak-inputs/v1/enum.tsx`.
 */

import { Chevron } from '../Glyph'
import { LIST_MAX, Menu, focusIndex, optionKeys } from './Options'

type Props = {
  names: string[]
  value: string
  onChange: (next: string) => void
  open: boolean
  onToggle: () => void
}

/** Four or fewer: every option on screen, and choosing costs no click. */
function List({ names, value, onChange }: Omit<Props, 'open' | 'onToggle'>) {
  const tabbable = focusIndex(names, value)
  return (
    <div className="at-options" role="radiogroup" onKeyDown={optionKeys(names, value, onChange)}>
      {names.map((name, index) => (
        <button
          key={name}
          type="button"
          role="radio"
          aria-checked={name === value}
          tabIndex={index === tabbable ? 0 : -1}
          className="at-option"
          data-on={name === value || undefined}
          onClick={() => onChange(name)}
        >
          <span className="at-option__dot" />
          <span className="at-option__name">{name}</span>
        </button>
      ))}
    </div>
  )
}

/**
 * More than four: the same list, collapsed to the one you chose.
 *
 * The menu's rows carry no dot. In a list the dot says which of the four you are
 * on; in a menu that is already open under the value you picked, it would be
 * pointing at the only row anyone is looking at.
 */
function Select({ names, value, onChange, open, onToggle }: Props) {
  return (
    <div className="at-select">
      <button
        type="button"
        className="at-select__trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        data-on={open || undefined}
        onClick={onToggle}
      >
        {/* An empty value is a manifest with no default and nothing chosen yet —
            the field still has to say it is a choice rather than look broken. */}
        <span className="at-select__value" data-empty={!value || undefined}>
          {value || 'choose…'}
        </span>
        <Chevron />
      </button>

      {open && (
        <Menu>
          {names.map((name) => (
            <button
              key={name}
              type="button"
              role="option"
              aria-selected={name === value}
              className="at-option"
              data-on={name === value || undefined}
              onClick={() => onChange(name)}
            >
              <span className="at-option__name">{name}</span>
            </button>
          ))}
        </Menu>
      )}
    </div>
  )
}

/** The rule, in one line. */
export function Enum(props: Props) {
  return props.names.length <= LIST_MAX ? <List {...props} /> : <Select {...props} />
}
