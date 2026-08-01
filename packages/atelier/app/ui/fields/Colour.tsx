/**
 * Colour — *a bar when it is free, an enum when it is named.*
 *
 * These are two controls, not one control with two modes. A free colour is a bar
 * you click, and what opens is the browser's own picker: an eyedropper, a
 * spectrum and a keyboard-reachable hex field, none of which we have to build or
 * maintain, at the price of a panel that briefly looks like the operating
 * system. A named colour is a choice between words, so it reuses the enum
 * wholesale — same threshold, same dot — with each row divided a quarter to the
 * swatch, a half to the name and a quarter to the hex.
 *
 * What it gives up is the escape hatch: a tokened knob offers no arbitrary
 * colour, because a knob that wanted one should have been declared free.
 *
 * Settled in `.atelier/2026-07/tweak-inputs/v1/colour.tsx`.
 */

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { colorSwatch, colorValue, type ColorOptions } from '../../lib/controls'
import { Chevron } from '../Glyph'
import { LIST_MAX, Menu, focusIndex, optionKeys } from './Options'

type Token = { name: string; swatch: string; value: string }

type Props = {
  /** Present → a fixed palette. Absent → a free picker. */
  options?: ColorOptions
  value: string
  onChange: (next: string) => void
  open: boolean
  onToggle: () => void
}

const HEX = /^#[0-9a-f]{6}$/i

function tokensOf(options: ColorOptions): Token[] {
  return Object.entries(options).map(([name, option]) => ({
    name,
    swatch: colorSwatch(option),
    value: colorValue(option),
  }))
}

/**
 * A free colour, and nothing else.
 *
 * The input *is* the bar — stretched to fill, with the browser's swatch
 * pseudo-elements stripped in the stylesheet — so what you click is the colour
 * itself rather than a chip beside a field.
 *
 * `<input type="color">` only speaks `#rrggbb`, and the manifest allows any CSS
 * colour: `rebeccapurple` and `hsl(280 40% 40%)` are both legal defaults, and
 * both reach the input as black. So the value is normalised through the
 * browser's own parser before it gets there. Doing it any other way means either
 * a bar that lies about the colour or a picker that opens on the wrong one.
 *
 * The bar is split in half, and the right half says what the colour is. This is
 * the one place in the panel a value is written down: a named colour has its hex
 * on every row of its list, a range prints its number, an enum highlights its
 * option — a free colour is the only control that would otherwise show you a
 * rectangle and leave you to guess. The text is the value as declared, not the
 * normalised hex, because that is what the manifest holds and what `saved/`
 * records; where the two differ the tooltip carries both.
 */
function Bar({ value, onChange }: { value: string; onChange: (next: string) => void }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [hex, setHex] = useState(() => (HEX.test(value) ? value : '#000000'))

  useLayoutEffect(() => {
    if (HEX.test(value)) return setHex(value)
    const parts = ref.current && getComputedStyle(ref.current).color.match(/[\d.]+/g)
    if (!parts) return
    setHex(
      `#${parts
        .slice(0, 3)
        .map((part) => Math.round(Number(part)).toString(16).padStart(2, '0'))
        .join('')}`,
    )
  }, [value])

  return (
    <span className="at-bar" ref={ref} style={{ color: value }}>
      <input type="color" value={hex} onChange={(event) => onChange(event.target.value)} />
      <span className="at-bar__value" title={value === hex ? value : `${value} — ${hex}`}>
        {value}
      </span>
    </span>
  )
}

/**
 * One token: the enum's dot, then the colour, then the word for it.
 *
 * A closed select gets no dot, and no space held for one. It is not an option in
 * a list — it is the value, and a marker beside it would be pointing at the only
 * thing there. The menu's swatches therefore sit a dot's width right of the
 * trigger's, which is the price and it is small.
 *
 * The hex is on every row rather than only the chosen one: it is what tells you
 * that two greys a token apart are nearly the same grey, which the names never
 * do. Where a token's value is not its own colour — `bg-brand-600` painted as
 * `#4f46e5` — the row still shows the colour, and the value is on the tooltip.
 */
function TokenRow({
  token,
  on,
  role,
  tabIndex,
  trigger,
  onClick,
  extra,
}: {
  token: Token
  on: boolean
  role?: 'radio' | 'option'
  tabIndex?: number
  /** The closed select: its own border, no dot, and a chevron in the hex cell. */
  trigger?: boolean
  onClick: () => void
  extra?: ReactNode
}) {
  return (
    <button
      type="button"
      className="at-token"
      data-on={on || undefined}
      data-trigger={trigger || undefined}
      title={token.value === token.swatch ? token.name : `${token.name} — ${token.value}`}
      role={role}
      {...(role === 'radio' ? { 'aria-checked': on } : {})}
      {...(role === 'option' ? { 'aria-selected': on } : {})}
      {...(trigger ? { 'aria-haspopup': 'listbox' as const } : {})}
      tabIndex={tabIndex}
      onClick={onClick}
    >
      {!trigger && <span className="at-option__dot" />}
      <span className="at-token__swatch" style={{ background: token.swatch }} />
      <span className="at-token__name">{token.name}</span>
      <span className="at-token__hex">
        <span>{token.swatch}</span>
        {extra}
      </span>
    </button>
  )
}

/** Four or fewer: the whole palette on screen, legible without clicking. */
function List({
  tokens,
  value,
  onChange,
}: {
  tokens: Token[]
  value: string
  onChange: (next: string) => void
}) {
  const names = tokens.map((token) => token.name)
  const tabbable = focusIndex(names, value)
  return (
    <div className="at-options" role="radiogroup" onKeyDown={optionKeys(names, value, onChange)}>
      {tokens.map((token, index) => (
        <TokenRow
          key={token.name}
          token={token}
          on={token.name === value}
          role="radio"
          tabIndex={index === tabbable ? 0 : -1}
          onClick={() => onChange(token.name)}
        />
      ))}
    </div>
  )
}

/** More than four: the same row, collapsed to the one you chose. */
function Select({
  tokens,
  value,
  onChange,
  open,
  onToggle,
}: {
  tokens: Token[]
  value: string
  onChange: (next: string) => void
  open: boolean
  onToggle: () => void
}) {
  const current = tokens.find((token) => token.name === value) ?? tokens[0]
  if (!current) return null

  return (
    <div className="at-select" data-open={open || undefined}>
      <TokenRow token={current} on={false} trigger onClick={onToggle} extra={<Chevron />} />
      {open && (
        <Menu>
          {tokens.map((token) => (
            <TokenRow
              key={token.name}
              token={token}
              on={token.name === value}
              role="option"
              onClick={() => onChange(token.name)}
            />
          ))}
        </Menu>
      )}
    </div>
  )
}

export function Colour({ options, value, onChange, open, onToggle }: Props) {
  if (!options) return <Bar value={value} onChange={onChange} />

  const tokens = tokensOf(options)
  return tokens.length <= LIST_MAX ? (
    <List tokens={tokens} value={value} onChange={onChange} />
  ) : (
    <Select tokens={tokens} value={value} onChange={onChange} open={open} onToggle={onToggle} />
  )
}
