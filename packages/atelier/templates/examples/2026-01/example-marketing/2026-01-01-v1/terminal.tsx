/**
 * The second candidate. Same brief, same facts, same knobs — and it shares no
 * markup at all with the first, which is the point.
 *
 * `shared.tsx` here holds the copy and the manifest and nothing you can see.
 * Two candidates that share a button share an answer.
 */
import { alpha, blend, defineMeta, readableOn, useTweak } from 'atelier'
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
  ROWS,
  SUB,
} from './shared'

export const meta = defineMeta({
  name: 'Terminal',
  claim: 'Draw it like the system it plugs into',
  why: 'The buyer already lives in a dark, dense, monospaced tool all day, and a page that looks like that tool is making a claim about fit before it makes one in words. It buys instant credibility with operators and pays for it twice: it reads as unfinished to anyone above them who has to sign the invoice, and a hairline grid on near-black is the single most fragile thing here to get contrast right — which is why nothing on this page picks its own foreground by eye.',
  minWidth: 1000,
})

export const controls = pageControls({
  paper: '#0c0d10',
  ink: '#e8e9ec',
  muted: '#7d828f',
  accent: '#9ef01a',
  display: 46,
  weight: 500,
  tracking: -0.03,
  radius: 2,
  measure: 1160,
})

export default function Design(v: PageValues) {
  const line = alpha(v.ink, 0.14)
  const cell = blend(v.ink, 0.04, v.paper)
  // Never guessed. The accent is bright, so its label is near-black — and if
  // the accent knob is turned down, this follows without anything else changing.
  const onAccent = readableOn(v.accent, [v.paper, v.ink])
  const setSection = useTweak('nav.section')

  const label = {
    fontFamily: FACES.mono,
    fontSize: 10.5,
    letterSpacing: '0.16em',
    textTransform: 'uppercase' as const,
    color: v.muted,
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        background: v.paper,
        color: v.ink,
        fontFamily: FACES.mono,
      }}
    >
      <div style={{ maxWidth: v.measure, margin: '0 auto', padding: '0 32px 64px' }}>
        <header
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '16px 0',
            borderBottom: `1px solid ${line}`,
          }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <span style={{ width: 7, height: 7, background: v.accent, borderRadius: 1 }} />
            <span style={{ fontSize: 13, letterSpacing: '0.06em', fontWeight: 600 }}>
              {PRODUCT.toLowerCase()}
            </span>
          </span>
          <span data-atelier="nav" style={{ ...label, display: 'flex', gap: 22 }}>
            {Object.entries(NAV).map(([key, text]) => (
              <span
                key={key}
                onClick={() => setSection(key)}
                style={{
                  cursor: 'pointer',
                  color: v.nav.section === text ? v.nav.active : v.nav.rest,
                }}
              >
                {text.toLowerCase()}
              </span>
            ))}
          </span>
        </header>

        <section
          data-atelier="display"
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1.1fr) minmax(0, 1fr)',
            borderBottom: `1px solid ${line}`,
          }}
        >
          <div style={{ padding: '54px 40px 46px 0' }}>
            <span style={label}>// settlement operations</span>
            <h1
              style={{
                fontSize: v.display.size,
                fontWeight: v.display.weight,
                letterSpacing: `${v.display.tracking}em`,
                lineHeight: 1.08,
                margin: '18px 0 0',
                fontFamily: FACES.grotesque,
              }}
            >
              {CLAIM}
            </h1>
            <p
              style={{
                fontSize: v.body - 1,
                lineHeight: 1.6,
                color: v.muted,
                margin: '18px 0 0',
                maxWidth: '46em',
              }}
            >
              {SUB}
            </p>
            <div data-atelier="cta" style={{ display: 'flex', gap: 10, paddingTop: 28 }}>
              <span
                style={{
                  background: v.accent,
                  color: onAccent,
                  fontSize: v.body - 2,
                  fontWeight: 600,
                  padding: '11px 18px',
                  borderRadius: v.radius,
                  letterSpacing: '0.02em',
                }}
              >
                $ start-trial
              </span>
              <span
                style={{
                  border: `1px solid ${alpha(v.ink, 0.28)}`,
                  fontSize: v.body - 2,
                  padding: '10px 18px',
                  borderRadius: v.radius,
                  color: v.ink,
                }}
              >
                talk to us
              </span>
            </div>
          </div>

          {/* The stand-in, drawn as a log rather than a browser window — the
              only shape on this page with a fill. */}
          <div
            style={{
              borderLeft: `1px solid ${line}`,
              padding: 22,
              background: cell,
              display: 'flex',
              flexDirection: 'column',
              gap: 7,
              overflow: 'hidden',
            }}
          >
            {ROWS.map((w, i) => (
              <div key={w} style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <span style={{ fontSize: 9.5, color: alpha(v.ink, 0.3), width: 22 }}>
                  {String(i + 1).padStart(2, '0')}
                </span>
                <span
                  style={{
                    height: 7,
                    width: `${w * 100}%`,
                    borderRadius: 1,
                    background: i === 1 || i === 7 ? v.accent : alpha(v.ink, 0.15),
                  }}
                />
              </div>
            ))}
          </div>
        </section>

        <section style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)' }}>
          {METRICS.map((m, i) => (
            <div
              key={m.label}
              style={{
                padding: '24px 22px',
                borderRight: i === METRICS.length - 1 ? 'none' : `1px solid ${line}`,
                borderBottom: `1px solid ${line}`,
              }}
            >
              <div
                style={{
                  fontSize: 34,
                  lineHeight: 1,
                  letterSpacing: '-0.04em',
                  color: v.accent,
                  fontFamily: FACES.grotesque,
                  fontWeight: 600,
                }}
              >
                {m.figure}
              </div>
              <div style={{ ...label, paddingTop: 8, letterSpacing: '0.1em' }}>{m.label}</div>
            </div>
          ))}
        </section>

        <section style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)' }}>
          {FEATURES.map((f, i) => (
            <div
              key={f.title}
              style={{
                padding: '26px 22px',
                borderRight: i === FEATURES.length - 1 ? 'none' : `1px solid ${line}`,
                borderBottom: `1px solid ${line}`,
              }}
            >
              <h2
                style={{
                  fontSize: v.body,
                  fontWeight: 600,
                  margin: 0,
                  letterSpacing: '0.01em',
                }}
              >
                <span style={{ color: v.accent }}>▸ </span>
                {f.title}
              </h2>
              <p
                style={{
                  fontSize: v.body - 3,
                  lineHeight: 1.65,
                  color: v.muted,
                  margin: '10px 0 0',
                }}
              >
                {f.body}
              </p>
            </div>
          ))}
        </section>

        <blockquote
          style={{
            margin: 0,
            padding: '30px 22px',
            borderBottom: `1px solid ${line}`,
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          <p
            style={{
              fontSize: v.body + 6,
              lineHeight: 1.4,
              margin: 0,
              fontFamily: FACES.grotesque,
              letterSpacing: '-0.015em',
              maxWidth: '30em',
            }}
          >
            “{QUOTE.text}”
          </p>
          <span style={label}>
            {QUOTE.who} — {QUOTE.role}
          </span>
        </blockquote>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px 28px', padding: '22px 22px 0' }}>
          {CUSTOMERS.map((name) => (
            <span key={name} style={{ ...label, letterSpacing: '0.08em' }}>
              {name}
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}
