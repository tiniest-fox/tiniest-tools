import { defineControls, defineMeta, palette, spacing, typography, type Props } from 'atelier'

/**
 * __NAME__ — a direction for "__PROJECT__".
 *
 * Three rules, and that's the whole format:
 *   1. `export const meta` — what this design is called and why it exists.
 *   2. `export const controls` — every key becomes a knob in the side panel.
 *   3. `export default` a component — it receives those knobs as props.
 *
 * Values also arrive as CSS variables of the same name (`var(--fontSize)`),
 * so you can drive styles without threading props through every child.
 */
export const meta = defineMeta({
  name: '__NAME__',
  // One line. The position this design takes, not a description of the page.
  claim: 'Say what this design argues for',
  // Two or three sentences. Name the trade-off — what it gives up, not only
  // what it wins. This is what the gallery shows next to the preview.
  why: 'Replace this with the reasoning behind the design: what it optimises for, and what it deliberately costs you.',
})

export const controls = defineControls({
  // Design-specific knobs first — the panel keeps this order, and these are the
  // ones worth reaching for.
  layout: {
    type: 'select',
    options: ['stack', 'split', 'grid'],
    default: 'split',
    hint: 'How the cards below arrange themselves.',
  },
  columns: { type: 'range', min: 1, max: 4, step: 1, default: 3, label: 'Grid columns' },
  showMeta: { type: 'toggle', default: true, label: 'Show metadata' },
  heading: { type: 'text', default: 'Everything in one place', label: 'Headline' },

  ...typography(),
  ...palette(),
  ...spacing(),
})

const items = [
  { title: 'Signals', body: 'What changed since you last looked, ranked by how much it matters.', meta: '4 new' },
  { title: 'Runs', body: 'Every execution, with the inputs that produced it and the diff it left behind.', meta: '12 today' },
  { title: 'Notes', body: 'Context you wrote down, attached to the thing it was about.', meta: '3 drafts' },
  { title: 'Archive', body: 'Older work, still searchable, out of the way until you need it.', meta: '218 items' },
]

export default function Variant({ layout, columns, showMeta, heading }: Props<typeof controls>) {
  const grid =
    layout === 'stack'
      ? { gridTemplateColumns: '1fr' }
      : layout === 'split'
        ? { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }
        : { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }

  return (
    <div
      className="min-h-screen w-full"
      style={{
        background: 'var(--bg)',
        color: 'var(--ink)',
        fontFamily: 'var(--fontFamily)',
        fontSize: 'var(--fontSize)',
        lineHeight: 'var(--lineHeight)',
        letterSpacing: 'var(--letterSpacing)',
        fontWeight: 'var(--fontWeight)' as unknown as number,
        padding: 'var(--padding)',
      }}
    >
      <div className="mx-auto flex flex-col" style={{ maxWidth: 'var(--maxWidth)', gap: 'var(--gap)' }}>
        <header className="flex flex-col" style={{ gap: 'calc(var(--gap) / 2)' }}>
          <span
            className="text-[0.7em] uppercase"
            style={{ color: 'var(--accent)', letterSpacing: '0.14em', fontWeight: 600 }}
          >
            Overview
          </span>
          <h1 className="text-[2em] leading-[1.15]" style={{ fontWeight: 650, letterSpacing: '-0.02em' }}>
            {heading}
          </h1>
          <p className="max-w-[46ch] text-[0.95em]" style={{ color: 'var(--muted)' }}>
            A starting point. Change the knobs on the right, then edit this file — the page reloads as you save.
          </p>
        </header>

        <div className="grid" style={{ ...grid, gap: 'var(--gap)' }}>
          {items.map((item) => (
            <article
              key={item.title}
              className="flex flex-col"
              style={{
                background: 'var(--surface)',
                borderRadius: 'var(--radius)',
                padding: 'calc(var(--padding) * 0.6)',
                gap: 'calc(var(--gap) / 3)',
              }}
            >
              <div className="flex items-baseline justify-between" style={{ gap: 8 }}>
                <h2 className="text-[1.05em]" style={{ fontWeight: 600 }}>
                  {item.title}
                </h2>
                {showMeta && (
                  <span className="text-[0.75em] whitespace-nowrap" style={{ color: 'var(--muted)' }}>
                    {item.meta}
                  </span>
                )}
              </div>
              <p className="text-[0.9em]" style={{ color: 'var(--muted)' }}>
                {item.body}
              </p>
            </article>
          ))}
        </div>

        <footer className="flex flex-wrap items-center" style={{ gap: 'calc(var(--gap) / 2)' }}>
          <button
            type="button"
            className="text-[0.9em]"
            style={{
              background: 'var(--accent)',
              color: 'var(--bg)',
              borderRadius: 'var(--radius)',
              padding: '0.6em 1.2em',
              fontWeight: 550,
            }}
          >
            Primary action
          </button>
          <button
            type="button"
            className="text-[0.9em]"
            style={{
              color: 'var(--ink)',
              border: '1px solid var(--surface)',
              borderRadius: 'var(--radius)',
              padding: '0.6em 1.2em',
            }}
          >
            Secondary
          </button>
        </footer>
      </div>
    </div>
  )
}
