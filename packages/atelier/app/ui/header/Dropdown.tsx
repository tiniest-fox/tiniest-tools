import { Icon } from '@tiniestfox/kit/ui/icons'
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
      {options.map((option) => {
        const on = option.value === value
        const inside = (
          <>
            <span className="at-menu__tick">{on ? '›' : ''}</span>
            {option.icon && <Icon name={option.icon} size={13} />}
            <span className="at-menu__label">{option.label}</span>
            {option.note && <span className="at-menu__note">{option.note}</span>}
            {/* Its own `title`, which overrides the row's on hover: the glyph and a
                number are the compact form, and the words are what say which of the
                two is which. */}
            {option.tag && (
              <span className="at-menu__tag" title={option.tag.title}>
                <Icon name={option.tag.icon} size={13} />
                {option.tag.text}
              </span>
            )}
          </>
        )
        /* The whole row, not the label: a name cut by the menu's ceiling has to
           be readable in full from wherever the pointer already is. */
        const shared = {
          role: 'menuitemradio' as const,
          'aria-checked': on,
          className: 'at-menu__item',
          'data-on': on || undefined,
          title: option.label,
          onClick: () => onSelect(option.value),
        }
        /*
         * A link where the row has somewhere to go, a button where it does not.
         * The browser owns a link's click — which tab it opens in, what cmd and
         * the middle button mean — and `_blank` because the destination is
         * another gallery: this one stays where it was.
         */
        return option.href !== undefined ? (
          <a
            key={String(option.value)}
            href={option.href}
            target="_blank"
            {...shared}
            /* A middle click opens the tab too, but arrives as `auxclick` and not
               `click` — without this the menu stays open over a tab that has
               already gone. */
            onAuxClick={(event) => {
              if (event.button === 1) onSelect(option.value)
            }}
          >
            {inside}
          </a>
        ) : (
          <button key={String(option.value)} type="button" disabled={option.disabled} {...shared}>
            {inside}
          </button>
        )
      })}
    </div>
  )
}
