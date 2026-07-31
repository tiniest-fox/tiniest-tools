import { defineControls, defineMeta, type Props } from 'atelier'

/**
 * __NAME__ — a direction for "__PROJECT__".
 *
 * Three exports, and that is the whole format:
 *   1. `meta`     — what this design is called and why it exists.
 *   2. `controls` — the manifest: every knob the side panel offers.
 *   3. a default export — the component, which receives those knobs as props.
 *
 * The manifest is one level deep. Its root is the thing you are designing; a
 * nested object is a *scope* — a part of it that needs its own values for the
 * same knobs. Every scope must also appear in the markup as `data-atelier`, so
 * the panel section and the thing on screen are the same thing.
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
  // The subject's own knobs, unscoped. This is a page, so these are the page's.
  layout: {
    type: 'enum',
    options: { stack: '1fr', split: 'repeat(2, minmax(0, 1fr))', grid: 'repeat(3, minmax(0, 1fr))' },
    default: 'split',
    hint: 'How the cards below arrange themselves.',
  },
  bg: { type: 'color', default: '#ffffff', label: 'Background' },
  ink: { type: 'color', default: '#18181b', label: 'Text' },
  accent: { type: 'color', default: '#4f46e5' },
  measure: { type: 'range', min: 480, max: 1200, step: 20, unit: 'px', default: 880, label: 'Content width' },
  gap: { type: 'range', min: 8, max: 56, step: 2, unit: 'px', default: 20 },

  // Scopes are roles here, not components: the parts of the page that need
  // their own answer to the same question.
  heading: {
    text: { type: 'text', default: 'Everything in one place' },
    size: { type: 'range', min: 24, max: 64, step: 1, unit: 'px', default: 38 },
    weight: { type: 'range', min: 400, max: 800, step: 50, default: 650 },
    tracking: { type: 'range', min: -0.04, max: 0.02, step: 0.005, unit: 'em', default: -0.02 },
  },
  body: {
    size: { type: 'range', min: 12, max: 20, step: 1, unit: 'px', default: 15 },
    color: { type: 'color', default: '#71717a' },
    meta: { type: 'toggle', default: true, label: 'Show counts' },
  },
  cta: {
    label: { type: 'text', default: 'Primary action' },
    radius: { type: 'range', min: 0, max: 24, step: 1, unit: 'px', default: 8 },
    weight: { type: 'range', min: 400, max: 700, step: 50, default: 550 },
  },
})

const items = [
  { title: 'Signals', body: 'What changed since you last looked, ranked by how much it matters.', meta: '4 new' },
  { title: 'Runs', body: 'Every execution, with the inputs that produced it and the diff it left behind.', meta: '12 today' },
  { title: 'Notes', body: 'Context you wrote down, attached to the thing it was about.', meta: '3 drafts' },
  // Fixtures have to include what breaks a layout, or the design passes review
  // and fails in production: the longest realistic string, and the empty case.
  { title: 'Archive of everything older than this quarter', body: 'Still searchable, out of the way until you need it.', meta: '0' },
]

export default function Variant({
  layout,
  bg,
  ink,
  accent,
  measure,
  gap,
  heading,
  body,
  cta,
}: Props<typeof controls>) {
  return (
    <div
      className="min-h-screen w-full p-8 sm:p-12"
      style={{ background: bg, color: ink, fontFamily: 'system-ui, sans-serif' }}
    >
      <div className="mx-auto flex flex-col" style={{ maxWidth: `${measure}px`, gap: `${gap}px` }}>
        <header className="flex flex-col gap-2" data-atelier="heading">
          <span
            className="text-xs uppercase"
            style={{ color: accent, letterSpacing: '0.14em', fontWeight: 600 }}
          >
            Overview
          </span>
          <h1
            className="leading-[1.15]"
            style={{
              fontSize: `${heading.size}px`,
              fontWeight: heading.weight,
              letterSpacing: `${heading.tracking}em`,
            }}
          >
            {heading.text}
          </h1>
        </header>

        <div className="grid" style={{ gridTemplateColumns: layout, gap: `${gap}px` }}>
          {items.map((item) => (
            <article
              key={item.title}
              className="flex flex-col gap-2 border p-5"
              style={{ borderColor: `${ink}1a`, borderRadius: `${cta.radius}px` }}
              data-atelier="body"
            >
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-base font-semibold">{item.title}</h2>
                {body.meta && (
                  <span
                    className="whitespace-nowrap text-xs"
                    style={{ color: body.color }}
                  >
                    {item.meta}
                  </span>
                )}
              </div>
              <p style={{ fontSize: `${body.size}px`, color: body.color, lineHeight: 1.55 }}>
                {item.body}
              </p>
            </article>
          ))}
        </div>

        <footer className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            className="px-5 py-2.5 text-sm"
            style={{
              background: accent,
              color: bg,
              borderRadius: `${cta.radius}px`,
              fontWeight: cta.weight,
            }}
            data-atelier="cta"
          >
            {cta.label}
          </button>
          <button
            type="button"
            className="border px-5 py-2.5 text-sm"
            style={{ borderColor: `${ink}26`, borderRadius: `${cta.radius}px`, color: ink }}
          >
            Secondary
          </button>
        </footer>
      </div>
    </div>
  )
}
