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
 * A palette declaring `free` gets a third shape: the same enum with one more row
 * in it. **The escape is an option** — same height, same three cells, same dot,
 * no rule dividing it off — so the control never changes shape and the arrow keys
 * reach an arbitrary colour without being told it is special. It sits last, and
 * it prints its hex the way every other row does. What it costs is that row, and
 * that past `LIST_MAX` the escape collapses into the menu along with the palette,
 * one click further away than the colour someone opened the knob to mix.
 *
 * A knob that does *not* declare `free` is unchanged, and that is the point: the
 * hatch is one row of difference, visible at a glance between two knobs in the
 * same panel.
 *
 * Settled in `.atelier/2026-07/tweak-inputs/v1/colour.tsx`, and reopened in
 * `.atelier/2026-08/colour-escape/v1/custom-row.tsx` — which also holds the three
 * directions this beat, each with what it gave up.
 */

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { colorSwatch, colorValue, type ColorOptions } from '../../lib/controls'
import { Icon } from '@tiniestfox/kit/ui/icons'
import { LIST_MAX, Menu, focusIndex, optionKeys } from './Options'

type Token = { name: string; swatch: string; value: string }

type Props = {
  /** Present → a fixed palette. Absent → a free picker. */
  options?: ColorOptions
  /** With `options`, whether the palette also admits an arbitrary colour. */
  free?: boolean
  value: string
  onChange: (next: string) => void
  open: boolean
  onToggle: () => void
  /**
   * The prop is optional, so absence is one of the answers.
   *
   * **A row, not a button beside the control** — the same rule `Enum` follows, and the
   * one this file already argued for the escape: a list offers a choice between named
   * things and not sending the prop is another of them. It costs a row, and it rides free
   * of `LIST_MAX` the way the enum's does, because being optional is a property of the
   * prop rather than growth of the palette.
   *
   * A *free* colour has no list to grow, so it gets the square instead, from `Field`.
   */
  unset?: { on: boolean; onSelect: () => void }
}

const HEX = /^#[0-9a-f]{6}$/i

/**
 * What the escape row is called, and its key in the keyboard order.
 *
 * A constant rather than a manifest field: it is the same word on every knob in
 * the panel, and a control that let each author name its escape would have four
 * words for one thing across a manifest. Chosen over "custom", "free", "any" and
 * "mix" in the round above.
 *
 * The order key holds a leading space so it cannot collide with an option name —
 * a manifest key is written in source and never starts with one.
 */
const OTHER = 'Other'
const ESCAPE = ' other'

/**
 * The unset row: what it is called, and its key in the keyboard order.
 *
 * Two cells rather than the enum's one string. `Enum` writes `∅  not sent` into its only
 * cell because it has only one; here the grid already holds a swatch, a name and a value,
 * and the mark belongs in the swatch — that cell is *what you would get*, and what you
 * would get is nothing. Splitting it keeps the three columns aligned down the list.
 *
 * The order key holds a leading space so it cannot collide with a declared option name.
 */
const NONE = 'not sent'
const UNSET = ' unset'

/** A colour nobody has picked yet: the mid-grey the OS picker opens on. */
const NEUTRAL = '#808080'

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
  const [hex, ref] = useHex(value)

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
 * Any CSS colour, as the `#rrggbb` an `<input type="color">` will accept.
 *
 * It measures rather than parses, which is why it hands back a ref to attach: the
 * element is painted in the colour and asked what that came out as, so
 * `rebeccapurple` and `hsl(280 40% 40%)` cost nothing and a colour library is not
 * a dependency of the chrome. Doing it any other way means either a bar that lies
 * about the colour or a picker that opens on the wrong one.
 *
 * Lifted out of `Bar` when the escape row needed the same normalisation on a
 * surface that is not a bar.
 */
function useHex(value: string) {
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

  return [hex, ref] as const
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
  hex,
  none,
}: {
  token: Token
  on: boolean
  role?: 'radio' | 'option'
  tabIndex?: number
  /** The closed select: its own border, no dot, and a chevron in the hex cell. */
  trigger?: boolean
  onClick: () => void
  extra?: ReactNode
  /**
   * What the third cell says, when it is not the swatch. The escape row's swatch
   * is a checker standing for "nothing mixed yet", and printing that where a hex
   * belongs is nonsense.
   */
  hex?: string
  /** The unset row: the swatch cell carries the mark for absence instead of a colour. */
  none?: boolean
}) {
  return (
    <button
      type="button"
      className="at-token"
      data-on={on || undefined}
      data-trigger={trigger || undefined}
      title={
        none
          ? 'Leave the prop out'
          : token.value === token.swatch
            ? token.name
            : `${token.name} — ${token.value}`
      }
      role={role}
      {...(role === 'radio' ? { 'aria-checked': on } : {})}
      {...(role === 'option' ? { 'aria-selected': on } : {})}
      {...(trigger ? { 'aria-haspopup': 'listbox' as const } : {})}
      tabIndex={tabIndex}
      onClick={onClick}
    >
      {!trigger && <span className="at-option__dot" />}
      {none ? (
        <span className="at-token__swatch" data-none>
          ∅
        </span>
      ) : (
        <span className="at-token__swatch" style={{ background: token.swatch }} />
      )}
      <span className="at-token__name">{token.name}</span>
      <span className="at-token__hex">
        <span>{hex ?? token.swatch}</span>
        {extra}
      </span>
    </button>
  )
}

/**
 * The escape, drawn as a token row.
 *
 * Deliberately the same markup and the same class names as `TokenRow` rather
 * than a variant of it: the claim is that this *is* an option, and a row
 * announcing itself with styling of its own would be arguing the opposite. The
 * one departure is the swatch before anything has been mixed, which has to
 * depict an absence and cannot do that in a colour.
 *
 * The native picker is kept in the tree and opened programmatically, so the
 * surface you click is a row rather than an `<input type="color">` stretched to
 * look like one — same picker, same eyedropper, same keyboard-reachable hex
 * field. `showPicker()` is what makes that honest; a synthesised click on a
 * hidden input works in Chromium and is a coin toss elsewhere, so the click is
 * only the fallback.
 */
function EscapeRow({
  /** The last colour mixed on this knob, or empty before there is one. */
  mixed,
  on,
  role,
  tabIndex,
  onChange,
}: {
  mixed: string
  on: boolean
  role: 'radio' | 'option'
  tabIndex?: number
  onChange: (next: string) => void
}) {
  const [hex, ref] = useHex(mixed || NEUTRAL)
  const [input, setInput] = useState<HTMLInputElement | null>(null)

  const pick = () => {
    if (!input) return
    if (typeof input.showPicker === 'function') input.showPicker()
    else input.click()
  }

  return (
    <>
      <button
        type="button"
        className="at-token"
        data-on={on || undefined}
        title={mixed ? `${OTHER} — ${mixed}` : 'Pick any colour'}
        role={role}
        {...(role === 'radio' ? { 'aria-checked': on } : { 'aria-selected': on })}
        tabIndex={tabIndex}
        onClick={pick}
      >
        <span className="at-option__dot" />
        <span
          className="at-token__swatch"
          data-unset={mixed ? undefined : true}
          ref={ref}
          style={mixed ? { background: mixed, color: mixed } : undefined}
        />
        <span className="at-token__name">{OTHER}</span>
        <span className="at-token__hex">
          {/* An em dash rather than an empty cell: the column prints a value on
              every other row, and a blank one reads as a row still loading. */}
          <span>{mixed || '—'}</span>
        </span>
      </button>
      <input
        ref={setInput}
        className="at-token__picker"
        type="color"
        value={hex}
        onChange={(event) => onChange(event.target.value)}
        tabIndex={-1}
        aria-hidden
      />
    </>
  )
}

/** The unset row, in whichever list or menu it is sitting in. */
function NoneRow({
  on = false,
  role,
  tabIndex,
  trigger,
  extra,
  onSelect,
}: {
  on?: boolean
  role?: 'radio' | 'option'
  tabIndex?: number
  /** Closed, with the prop unset: the trigger has to say so rather than name a token. */
  trigger?: boolean
  extra?: ReactNode
  onSelect: () => void
}) {
  return (
    <TokenRow
      token={{ name: NONE, swatch: '', value: '' }}
      on={on}
      role={role}
      tabIndex={tabIndex}
      trigger={trigger}
      extra={extra}
      onClick={onSelect}
      // The column prints a value on every other row, and a blank one reads as loading.
      hex="—"
      none
    />
  )
}

/** The rows a palette offers, in keyboard order, with the escapes it admits. */
function order(tokens: Token[], free: boolean, unset: boolean): string[] {
  return [
    ...tokens.map((token) => token.name),
    ...(free ? [ESCAPE] : []),
    ...(unset ? [UNSET] : []),
  ]
}

/** Four or fewer: the whole palette on screen, legible without clicking. */
function List({
  tokens,
  value,
  onChange,
  unset,
}: {
  tokens: Token[]
  value: string
  onChange: (next: string) => void
  unset?: Props['unset']
}) {
  const names = order(tokens, false, unset !== undefined)
  const on = unset?.on === true ? UNSET : value
  const pick = (name: string) => (name === UNSET ? unset?.onSelect() : onChange(name))
  const tabbable = focusIndex(names, on)
  return (
    <div className="at-options" role="radiogroup" onKeyDown={optionKeys(names, on, pick)}>
      {tokens.map((token, index) => (
        <TokenRow
          key={token.name}
          token={token}
          on={token.name === on}
          role="radio"
          tabIndex={index === tabbable ? 0 : -1}
          onClick={() => onChange(token.name)}
        />
      ))}
      {unset && (
        <NoneRow
          on={on === UNSET}
          role="radio"
          tabIndex={names.length - 1 === tabbable ? 0 : -1}
          onSelect={unset.onSelect}
        />
      )}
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
  unset,
}: {
  tokens: Token[]
  value: string
  onChange: (next: string) => void
  open: boolean
  onToggle: () => void
  unset?: Props['unset']
}) {
  const current = tokens.find((token) => token.name === value) ?? tokens[0]
  if (!current) return null

  return (
    <div className="at-select" data-open={open || undefined}>
      {unset?.on === true ? (
        <NoneRow trigger extra={<Icon name="dropdown" size={9} />} onSelect={onToggle} />
      ) : (
        <TokenRow
          token={current}
          on={false}
          trigger
          onClick={onToggle}
          extra={<Icon name="dropdown" size={9} />}
        />
      )}
      {open && (
        <Menu>
          {tokens.map((token) => (
            <TokenRow
              key={token.name}
              token={token}
              on={unset?.on !== true && token.name === value}
              role="option"
              onClick={() => onChange(token.name)}
            />
          ))}
          {unset && <NoneRow on={unset.on} role="option" onSelect={unset.onSelect} />}
        </Menu>
      )}
    </div>
  )
}

/** Four or fewer, and the palette admits an arbitrary colour: one more row. */
function EscapeList({
  tokens,
  value,
  onChange,
  mixed,
  unset,
}: {
  tokens: Token[]
  value: string
  onChange: (next: string) => void
  mixed: string
  unset?: Props['unset']
}) {
  const free = !tokens.some((token) => token.name === value)
  /*
   * The escape joins the keyboard order, so one arrow loop covers the whole
   * control — which is most of what "it is one more option" has to earn. Arrowing
   * onto it selects the last colour mixed rather than opening the picker:
   * selection follows focus here, and a radio group that opened a modal on every
   * arrow press would be unusable.
   */
  const names = order(tokens, true, unset !== undefined)
  const current = unset?.on === true ? UNSET : free ? ESCAPE : value
  const move = (next: string) => {
    if (next === UNSET) unset?.onSelect()
    else onChange(next === ESCAPE ? mixed || NEUTRAL : next)
  }
  const tabbable = focusIndex(names, current)
  const at = (name: string) => (names.indexOf(name) === tabbable ? 0 : -1)

  return (
    <div className="at-options" role="radiogroup" onKeyDown={optionKeys(names, current, move)}>
      {tokens.map((token) => (
        <TokenRow
          key={token.name}
          token={token}
          on={token.name === current}
          role="radio"
          tabIndex={at(token.name)}
          onClick={() => onChange(token.name)}
        />
      ))}
      <EscapeRow
        mixed={mixed}
        on={current === ESCAPE}
        role="radio"
        tabIndex={at(ESCAPE)}
        onChange={onChange}
      />
      {unset && (
        <NoneRow
          on={current === UNSET}
          role="radio"
          tabIndex={at(UNSET)}
          onSelect={unset.onSelect}
        />
      )}
    </div>
  )
}

/**
 * Past four: the escape collapses into the menu with the palette, because it is
 * an option and options are what collapsed.
 *
 * This is where the shape is weakest and it is the honest cost of the direction:
 * mixing a colour becomes open-the-menu-then-reach-the-bottom. The trigger is the
 * other departure — a mixed colour has no name, so it borrows the escape's word
 * and paints itself the colour, which is the one row here that states an absence
 * of a token rather than a token.
 */
function EscapeSelect({
  tokens,
  value,
  onChange,
  open,
  onToggle,
  mixed,
  unset,
}: {
  tokens: Token[]
  value: string
  onChange: (next: string) => void
  open: boolean
  onToggle: () => void
  mixed: string
  unset?: Props['unset']
}) {
  const found = tokens.find((token) => token.name === value)
  const current: Token = found ?? { name: OTHER, swatch: value, value }
  const off = unset?.on === true

  return (
    <div className="at-select" data-open={open || undefined}>
      {off ? (
        <NoneRow trigger extra={<Icon name="dropdown" size={9} />} onSelect={onToggle} />
      ) : (
        <TokenRow
          token={current}
          on={false}
          trigger
          onClick={onToggle}
          extra={<Icon name="dropdown" size={9} />}
        />
      )}
      {open && (
        <Menu>
          {tokens.map((token) => (
            <TokenRow
              key={token.name}
              token={token}
              on={!off && token.name === value}
              role="option"
              onClick={() => onChange(token.name)}
            />
          ))}
          <EscapeRow mixed={mixed} on={!off && !found} role="option" onChange={onChange} />
          {unset && <NoneRow on={off} role="option" onSelect={unset.onSelect} />}
        </Menu>
      )}
    </div>
  )
}

export function Colour({ options, free, value, onChange, open, onToggle, unset }: Props) {
  /*
   * The last colour mixed on this knob, kept while a token is selected.
   *
   * Without it the escape row is a checkerboard the moment you step away from
   * it, and stepping back means finding the colour again in the OS picker —
   * which is the one thing a panel is supposed to save you. It is component
   * state rather than part of the value: what the design renders from and what
   * `saved/` records is one colour, and this is only the row's memory of where
   * it last was. A knob reopened in a new session starts blank, which is
   * correct — nothing was mixed in it yet.
   */
  const [mixed, setMixed] = useState(() => (options && !(value in options) ? value : ''))

  // A free colour is a bar, and a bar has no list to grow a row in — `Field` gives it the
  // square instead, on the same right edge every non-list control puts one.
  if (!options) return <Bar value={value} onChange={onChange} />

  const tokens = tokensOf(options)

  if (!free) {
    return tokens.length <= LIST_MAX ? (
      <List tokens={tokens} value={value} onChange={onChange} unset={unset} />
    ) : (
      <Select
        tokens={tokens}
        value={value}
        onChange={onChange}
        open={open}
        onToggle={onToggle}
        unset={unset}
      />
    )
  }

  const change = (next: string) => {
    if (!(next in options)) setMixed(next)
    onChange(next)
  }

  return tokens.length <= LIST_MAX ? (
    <EscapeList tokens={tokens} value={value} onChange={change} mixed={mixed} unset={unset} />
  ) : (
    <EscapeSelect
      tokens={tokens}
      value={value}
      onChange={change}
      open={open}
      onToggle={onToggle}
      mixed={mixed}
      unset={unset}
    />
  )
}
