/**
 * The chrome's icons. Small enough to draw inline; keeping them here means the
 * header never reaches for an icon font or a dependency.
 */

const stroke = {
  stroke: 'currentColor',
  strokeWidth: 1.4,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  fill: 'none',
}

export type GlyphName = 'sun' | 'moon' | 'frame' | 'zoom' | 'sliders' | 'grip' | 'home'

export function Glyph({ name, size = 13 }: { name: GlyphName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden focusable="false" className="at-glyph">
      {name === 'sun' && (
        <g {...stroke}>
          <circle cx="8" cy="8" r="3" />
          <path d="M8 1v1.6M8 13.4V15M1 8h1.6M13.4 8H15M3 3l1.1 1.1M11.9 11.9 13 13M13 3l-1.1 1.1M4.1 11.9 3 13" />
        </g>
      )}
      {name === 'moon' && <path d="M13 9.5A5.5 5.5 0 0 1 6.5 3a5.5 5.5 0 1 0 6.5 6.5Z" {...stroke} />}
      {name === 'frame' && (
        <g {...stroke}>
          <rect x="1.5" y="3" width="13" height="9.5" rx="1" />
          <path d="M5.5 12.5v1.5M10.5 12.5v1.5" />
        </g>
      )}
      {name === 'zoom' && (
        <g {...stroke}>
          <circle cx="7" cy="7" r="4.5" />
          <path d="M10.5 10.5 14.5 14.5M5.2 7h3.6M7 5.2v3.6" />
        </g>
      )}
      {name === 'sliders' && (
        <g {...stroke}>
          <path d="M2 4.5h12M2 8h12M2 11.5h12" />
          <circle cx="5.5" cy="4.5" r="1.5" fill="currentColor" stroke="none" />
          <circle cx="10" cy="8" r="1.5" fill="currentColor" stroke="none" />
          <circle cx="6.5" cy="11.5" r="1.5" fill="currentColor" stroke="none" />
        </g>
      )}
      {name === 'home' && <path d="M2 7.2 8 2.5l6 4.7V13a.8.8 0 0 1-.8.8H2.8A.8.8 0 0 1 2 13Z" {...stroke} />}
      {name === 'grip' && (
        <g fill="currentColor">
          {[4, 8, 12].map((y) => [5.5, 10.5].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1" />))}
        </g>
      )}
    </svg>
  )
}

export function Chevron({ size = 9 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 12 12" fill="none" aria-hidden focusable="false" className="at-glyph">
      <path d="M2.5 4.5 6 8l3.5-3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
