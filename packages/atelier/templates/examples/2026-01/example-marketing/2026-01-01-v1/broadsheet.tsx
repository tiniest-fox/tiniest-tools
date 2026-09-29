/**
 * A **comparison** of whole screens — three designs in one round, and the
 * round's grid is the comparison surface.
 *
 * Copy this example when the unit of choice is an entire page. Each candidate
 * is its own file with its own `meta.claim` and `meta.why`; read
 * `example-field-states` instead when the unit of choice is a part.
 *
 * Why not `specimens`? A specimen is always a widget — it needs a declared
 * width for the sheet to lay it out at, and a page takes its width from the
 * chrome. Whole screens have no such width, so they are separate designs. The
 * cost is real: knob values are stored per design, so these three cannot be
 * held at identical settings. They share a manifest, which is as close as the
 * format gets.
 */
import { alpha, blend, defineMeta, useTweak } from 'atelier'
import {
  CLAIM,
  CUSTOMERS,
  FACES,
  FEATURES,
  METRICS,
  NAV,
  type PageValues,
  pageControls,
  PRODUCT,
  QUOTE,
  SUB,
} from './shared'

export const meta = defineMeta({
  name: 'Broadsheet',
  claim: 'Set it like a newspaper and let the argument carry the page',
  why: 'Reconciliation is bought by people who read carefully, so this borrows the one visual language that signals "this rewards reading" — an old-style serif at display size, a rule under every heading, a measure short enough to track across. It costs the page its scannability: a buyer skimming three vendors at once gets no numbers above the fold and no picture at all, and the whole thing collapses if the copy is thin.',
  minWidth: 1000,
})

export const controls = pageControls({
  paper: '#f6f2e9',
  ink: '#1a1714',
  // Lightened from #6b6157, which sat at 2.95:1 against `ink`. The nav lights its
  // active item by swapping one for the other and changes nothing else, so those
  // two colours are the whole distinction — and WCAG 1.4.1 only accepts a colour
  // difference as a distinction of its own above 3:1. This is 3.23, and still
  // 4.95 against the paper. `atelier read --scope nav` is what reports it.
  muted: '#71675c',
  accent: '#8a2c1f',
  display: 68,
  weight: 400,
  tracking: -0.02,
  radius: 0,
  measure: 1120,
})

export default function Design(v: PageValues) {
  const rule = `1px solid ${alpha(v.ink, 0.16)}`

  // The knob stays the only state. Clicking a nav item writes the panel rather
  // than a `useState` beside it — two truths is what that would buy, and the
  // saved handoff would record the one nobody clicked.
  const setSection = useTweak('nav.section')
  return (
    <div
      style={{
        minHeight: '100vh',
        background: v.paper,
        color: v.ink,
        fontFamily: FACES.oldStyle,
      }}
    >
      <div style={{ maxWidth: v.measure, margin: '0 auto', padding: '0 40px 72px' }}>
        <header
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            padding: '22px 0 14px',
            borderBottom: `3px double ${alpha(v.ink, 0.32)}`,
          }}
        >
          <span style={{ fontSize: 22, letterSpacing: '0.02em', fontWeight: 600 }}>{PRODUCT}</span>
          <span
            data-atelier="nav"
            style={{
              display: 'flex',
              gap: 26,
              fontSize: 11,
              letterSpacing: '0.22em',
              textTransform: 'uppercase',
              fontFamily: FACES.mono,
            }}
          >
            {Object.entries(NAV).map(([key, text]) => (
              <span
                key={key}
                onClick={() => setSection(key)}
                style={{
                  cursor: 'pointer',
                  // Against the value, never the key. `v.nav.section` carries
                  // what `product` resolved to; the name only goes the other way.
                  color: v.nav.section === text ? v.nav.active : v.nav.rest,
                }}
              >
                {text}
              </span>
            ))}
          </span>
        </header>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1.55fr) minmax(0, 1fr)',
            gap: 44,
            paddingTop: 34,
          }}
        >
          <section data-atelier="display">
            <span
              style={{
                fontSize: 10.5,
                letterSpacing: '0.26em',
                textTransform: 'uppercase',
                color: v.accent,
                fontFamily: FACES.mono,
              }}
            >
              Settlement operations
            </span>
            <h1
              style={{
                fontSize: v.display.size,
                fontWeight: v.display.weight,
                letterSpacing: `${v.display.tracking}em`,
                lineHeight: 1.02,
                margin: '14px 0 0',
              }}
            >
              {CLAIM}
            </h1>

            {/* The drop rule. A single hairline under a display line is the
                cheapest thing in this whole aesthetic and does most of the work. */}
            <div style={{ borderBottom: rule, margin: '22px 0 18px' }} />

            <p
              style={{
                fontSize: v.body + 4,
                lineHeight: 1.48,
                margin: 0,
                maxWidth: '34em',
                color: alpha(v.ink, 0.86),
              }}
            >
              <span style={{ float: 'left', fontSize: (v.body + 4) * 3.1, lineHeight: 0.82, paddingRight: 10, paddingTop: 4, color: v.accent }}>
                {SUB.slice(0, 1)}
              </span>
              {SUB.slice(1)}
            </p>

            {/*
              A bare tag. `cta` is not a scope and holds no knob — it is here so
              the region has an address, and `atelier read --scope cta` can say
              what this button actually came out as without a screenshot. Tagging
              costs a word; nothing warns about a tag that never becomes a knob.
            */}
            <div
              data-atelier="cta"
              style={{ display: 'flex', gap: 22, alignItems: 'baseline', paddingTop: 26 }}
            >
              {/*
                The one rounded thing on the page, and it defaults to 0 — a
                broadsheet has square corners and that is the position this design
                takes. It still *reads* the knob rather than ignoring it: a slider
                that does nothing when you drag it is worse than one that is absent,
                and `atelier check` reports a knob that moves nothing anywhere as a
                defect. The trade this design offers is "square, but see for
                yourself", not "square, and the control is a lie".
              */}
              <span
                style={{
                  background: v.accent,
                  color: v.paper,
                  fontSize: v.body,
                  letterSpacing: '0.04em',
                  padding: '12px 26px',
                  borderRadius: v.radius,
                  fontFamily: FACES.mono,
                  textTransform: 'uppercase',
                }}
              >
                Start a trial
              </span>
              <span
                style={{
                  fontSize: v.body,
                  borderBottom: `1px solid ${v.ink}`,
                  paddingBottom: 2,
                }}
              >
                or talk to us
              </span>
            </div>
          </section>

          {/* The stack of standfirsts, set narrow, the way a paper runs a
              sidebar. Rules rather than boxes — nothing here has a background. */}
          <aside data-atelier="metrics" style={{ borderLeft: rule, paddingLeft: 26 }}>
            {METRICS.map((m, i) => (
              <div
                key={m.label}
                style={{
                  paddingBottom: 16,
                  marginBottom: 16,
                  borderBottom: i === METRICS.length - 1 ? 'none' : rule,
                }}
              >
                <div
                  style={{
                    fontSize: 38,
                    lineHeight: 1,
                    letterSpacing: '-0.03em',
                    color: v.accent,
                  }}
                >
                  {m.figure}
                </div>
                <div style={{ fontSize: v.body - 3, color: v.muted, paddingTop: 5, lineHeight: 1.35 }}>
                  {m.label}
                </div>
              </div>
            ))}
          </aside>
        </div>

        <section
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
            gap: 34,
            marginTop: 46,
            paddingTop: 26,
            borderTop: `3px double ${alpha(v.ink, 0.32)}`,
          }}
        >
          {FEATURES.map((f, i) => (
            <article key={f.title}>
              <span
                style={{
                  fontSize: 10.5,
                  fontFamily: FACES.mono,
                  color: v.muted,
                  letterSpacing: '0.14em',
                }}
              >
                {String(i + 1).padStart(2, '0')}
              </span>
              <h2
                style={{
                  fontSize: v.body + 5,
                  fontWeight: 600,
                  margin: '6px 0 8px',
                  letterSpacing: '-0.012em',
                }}
              >
                {f.title}
              </h2>
              <p style={{ fontSize: v.body - 1, lineHeight: 1.58, margin: 0, color: alpha(v.ink, 0.78) }}>
                {f.body}
              </p>
            </article>
          ))}
        </section>

        <blockquote
          style={{
            margin: '46px 0 0',
            padding: '28px 0 0',
            borderTop: rule,
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 2fr) minmax(0, 1fr)',
            gap: 34,
            alignItems: 'end',
          }}
        >
          <p
            style={{
              fontSize: v.body + 11,
              lineHeight: 1.3,
              margin: 0,
              fontStyle: 'italic',
              letterSpacing: '-0.015em',
            }}
          >
            “{QUOTE.text}”
          </p>
          <footer style={{ fontSize: v.body - 2, color: v.muted, lineHeight: 1.45 }}>
            <div style={{ color: v.ink, fontWeight: 600 }}>{QUOTE.who}</div>
            {QUOTE.role}
          </footer>
        </blockquote>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '10px 30px',
            marginTop: 40,
            paddingTop: 18,
            borderTop: rule,
            alignItems: 'baseline',
          }}
        >
          {CUSTOMERS.map((name) => (
            <span
              key={name}
              style={{
                fontSize: v.body - 2,
                letterSpacing: '0.06em',
                color: blend(v.ink, 0.55, v.paper),
                textTransform: 'uppercase',
              }}
            >
              {name}
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}
