import { Chevron, Glyph, type GlyphName } from './Glyph'

export type Screen = 'index' | 'exploration' | 'focus'

type CellProps = {
  /** Small caps line above the value. Omit for cells that are only a value. */
  label?: string
  value: React.ReactNode
  icon?: GlyphName
  on?: boolean
  grow?: boolean
  caret?: boolean
  /** Reserve a fixed measure for the value so cycling it cannot shift the row. */
  steady?: boolean
  /** Present but not actionable — viewport and zoom mean nothing outside focus. */
  inert?: boolean
  title?: string
  onClick?: () => void
}

function Cell({ label, value, icon, on, grow, caret, steady, inert, title, onClick }: CellProps) {
  const Tag = onClick && !inert ? 'button' : 'div'
  return (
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
  )
}

export type HeaderProps = {
  screen: Screen
  projectTitle: string | null
  /** Right-hand summary in the flexible cell — counts, mostly. */
  summary: string
  theme: 'light' | 'dark'
  onTheme: (theme: 'light' | 'dark') => void
  viewport: number
  onViewport: () => void
  viewportLabel: string
  viewportBlocked: string | null
  zoom: string
  onZoom: () => void
  onIndex: () => void
  onExploration: () => void
  onTweaks: () => void
}

export function Header({
  screen,
  projectTitle,
  summary,
  theme,
  onTheme,
  viewportLabel,
  viewportBlocked,
  onViewport,
  zoom,
  onZoom,
  onIndex,
  onExploration,
  onTweaks,
}: HeaderProps) {
  const inFocus = screen === 'focus'

  return (
    <header className="at-header">
      <Cell
        value={
          <span className="at-brand">
            <span className="at-brand__mark" />
            <b>atelier</b>
          </span>
        }
      />

      <Cell label="Library" value="Explorations" icon="home" on={screen === 'index'} onClick={onIndex} />

      {projectTitle && (
        <Cell
          label="Set"
          value={<b>{projectTitle}</b>}
          on={screen === 'exploration'}
          onClick={onExploration}
        />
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
        onClick={() => onTheme(theme === 'dark' ? 'light' : 'dark')}
      />
      <Cell
        label="Viewport"
        value={viewportLabel}
        icon="frame"
        steady
        caret
        inert={!inFocus}
        title={viewportBlocked ?? undefined}
        onClick={onViewport}
      />
      <Cell label="Zoom" value={zoom} icon="zoom" steady caret inert={!inFocus} onClick={onZoom} />

      {inFocus && <Cell label="Panel" value="Tweaks" icon="sliders" onClick={onTweaks} />}
    </header>
  )
}
