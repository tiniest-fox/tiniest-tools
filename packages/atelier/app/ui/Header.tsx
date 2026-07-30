import { useMenu } from '../lib/useMenu'
import { Chevron, Glyph, Mark, type GlyphName } from './Glyph'

export type Screen = 'index' | 'exploration' | 'focus'

export type MenuOption<T> = {
  label: string
  value: T
  disabled?: boolean
  /** Why it is disabled — shown on the row, since a menu has room to explain. */
  note?: string
}

type CellProps = {
  label?: string
  value: React.ReactNode
  icon?: GlyphName
  on?: boolean
  grow?: boolean
  caret?: boolean
  /** Reserve a fixed measure for the value so changing it cannot shift the row. */
  steady?: boolean
  /** Present but not actionable — viewport and zoom mean nothing outside focus. */
  inert?: boolean
  title?: string
  onClick?: () => void
  children?: React.ReactNode
}

function Cell({ label, value, icon, on, grow, caret, steady, inert, title, onClick, children }: CellProps) {
  const Tag = onClick && !inert ? 'button' : 'div'
  return (
    <div className="at-cell__slot" data-grow={grow || undefined}>
      <Tag
        className="at-cell"
        data-on={on || undefined}
        data-grow={grow || undefined}
        data-inert={inert || undefined}
        title={title}
        {...(Tag === 'button' ? { type: 'button' as const, onClick, 'aria-pressed': Boolean(on) } : {})}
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

function Dropdown<T extends string | number>({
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
          onClick={() => onSelect(option.value)}
        >
          <span className="at-menu__tick">{option.value === value ? '›' : ''}</span>
          <span>{option.label}</span>
          {option.note && <span className="at-menu__note">{option.note}</span>}
        </button>
      ))}
    </div>
  )
}

export type HeaderProps = {
  screen: Screen
  projectTitle: string | null
  summary: string
  theme: 'light' | 'dark'
  themes: MenuOption<'light' | 'dark'>[]
  onTheme: (theme: 'light' | 'dark') => void
  viewport: number
  viewports: MenuOption<number>[]
  viewportLabel: string
  onViewport: (width: number) => void
  zoom: number
  zooms: MenuOption<number>[]
  zoomLabel: string
  onZoom: (zoom: number) => void
  onIndex: () => void
  onExploration: () => void
  tweaksOpen: boolean
  onTweaks: () => void
}

export function Header({
  screen,
  projectTitle,
  summary,
  theme,
  themes,
  onTheme,
  viewport,
  viewports,
  viewportLabel,
  onViewport,
  zoom,
  zooms,
  zoomLabel,
  onZoom,
  onIndex,
  onExploration,
  tweaksOpen,
  onTweaks,
}: HeaderProps) {
  const menu = useMenu()
  const inFocus = screen === 'focus'

  const pick = <T extends string | number>(id: string, onSelect: (value: T) => void) => (value: T) => {
    onSelect(value)
    menu.close()
  }

  return (
    <header className="at-header" ref={menu.ref as React.RefObject<HTMLElement>}>
      <Cell
        value={
          <span className="at-brand">
            <Mark />
            <b>atelier</b>
          </span>
        }
      />

      <Cell label="Library" value="Explorations" icon="home" on={screen === 'index'} onClick={onIndex} />

      {projectTitle && (
        <Cell label="Set" value={<b>{projectTitle}</b>} on={screen === 'exploration'} onClick={onExploration} />
      )}

      {/* Focus adds one cell — the way back. Stepping between designs belongs to
          the rail below, so the header stays quiet. */}
      {inFocus && <Cell value="← All" onClick={onExploration} />}

      <Cell grow value={<span className="at-summary">{summary}</span>} />

      <Cell
        label="Theme"
        value={theme === 'dark' ? 'Dark' : 'Light'}
        icon={theme === 'dark' ? 'moon' : 'sun'}
        steady
        caret
        on={menu.open === 'theme'}
        onClick={() => menu.toggle('theme')}
      >
        {menu.open === 'theme' && (
          <Dropdown options={themes} value={theme} onSelect={pick('theme', onTheme)} />
        )}
      </Cell>

      <Cell
        label="Viewport"
        value={viewportLabel}
        icon="frame"
        steady
        caret
        inert={!inFocus}
        on={menu.open === 'viewport'}
        onClick={() => menu.toggle('viewport')}
      >
        {menu.open === 'viewport' && (
          <Dropdown options={viewports} value={viewport} onSelect={pick('viewport', onViewport)} />
        )}
      </Cell>

      <Cell
        label="Zoom"
        value={zoomLabel}
        icon="zoom"
        steady
        caret
        inert={!inFocus}
        on={menu.open === 'zoom'}
        onClick={() => menu.toggle('zoom')}
      >
        {menu.open === 'zoom' && <Dropdown options={zooms} value={zoom} onSelect={pick('zoom', onZoom)} />}
      </Cell>

      {inFocus && <Cell label="Panel" value="Tweaks" icon="sliders" on={tweaksOpen} onClick={onTweaks} />}
    </header>
  )
}
