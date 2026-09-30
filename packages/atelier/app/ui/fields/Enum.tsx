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

import { Icon } from '@tiniestfox/kit/ui/icons'
import { LIST_MAX, Menu, focusIndex, optionKeys } from './Options'

type Props = {
  names: string[]
  value: string
  onChange: (next: string) => void
  open: boolean
  onToggle: () => void
  /**
   * The prop is optional, so absence is one of the answers.
   *
   * **A row, not a button beside the control.** A list already offers a choice between
   * named things, and not sending the prop is another of them — which is what
   * `fields/Colour.tsx` settled for the free-colour escape: same height, same cells, no
   * rule dividing it off, reachable by the arrow keys without being told it is special.
   * A slider and a textarea have no row to grow, so those get a square instead.
   */
  unset?: { on: boolean; onSelect: () => void }
}

/**
 * The name the unset row carries internally.
 *
 * A control character so it cannot collide with an option someone actually declared —
 * option names come from the manifest, and `∅ not sent` is a string a real palette could
 * plausibly contain.
 */
const UNSET = '\u0000unset'

/** What the row says. The glyph alone is the button's job; a row has a line to fill. */
const UNSET_LABEL = '∅  not sent'

/** Four or fewer: every option on screen, and choosing costs no click. */
function List({ names, value, onChange, unset }: Omit<Props, 'open' | 'onToggle'>) {
  /*
   * The unset row joins the rows AND the keyboard sequence, so the arrow keys reach it
   * like any other option — but it is added after the threshold has been measured, so
   * admitting absence never turns a list into a dropdown.
   */
  const rows = unset ? [...names, UNSET] : names
  const on = unset?.on === true ? UNSET : value
  const pick = (name: string) => {
    if (name === UNSET) unset?.onSelect()
    else onChange(name)
  }
  const tabbable = focusIndex(rows, on)
  return (
    <div className="at-options" role="radiogroup" onKeyDown={optionKeys(rows, on, pick)}>
      {rows.map((name, index) => (
        <button
          key={name}
          type="button"
          role="radio"
          aria-checked={name === on}
          tabIndex={index === tabbable ? 0 : -1}
          className="at-option"
          data-on={name === on || undefined}
          onClick={() => pick(name)}
        >
          <span className="at-option__dot" />
          <span className="at-option__name">{name === UNSET ? UNSET_LABEL : name}</span>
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
function Select({ names, value, onChange, open, onToggle, unset }: Props) {
  const rows = unset ? [...names, UNSET] : names
  const on = unset?.on === true ? UNSET : value
  const pick = (name: string) => {
    if (name === UNSET) unset?.onSelect()
    else onChange(name)
  }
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
          {on === UNSET ? UNSET_LABEL : value || 'choose…'}
        </span>
        <Icon name="dropdown" size={9} />
      </button>

      {open && (
        <Menu>
          {rows.map((name) => (
            <button
              key={name}
              type="button"
              role="option"
              aria-selected={name === on}
              className="at-option"
              data-on={name === on || undefined}
              onClick={() => pick(name)}
            >
              <span className="at-option__name">{name === UNSET ? UNSET_LABEL : name}</span>
            </button>
          ))}
        </Menu>
      )}
    </div>
  )
}

/**
 * The rule, in one line — and the length it measures is the **declared** options.
 *
 * Admitting absence does not push a four-option enum into a dropdown. The threshold
 * exists to stop a control changing shape as a *manifest* grows, and an optional prop's
 * escape is not manifest growth: it is a property of the prop being optional. So the
 * escape rides free, which is a deliberate divergence from `Colour`'s `free` row — that
 * one does pay the cost, and says so.
 */
export function Enum(props: Props) {
  return props.names.length <= LIST_MAX ? <List {...props} /> : <Select {...props} />
}
