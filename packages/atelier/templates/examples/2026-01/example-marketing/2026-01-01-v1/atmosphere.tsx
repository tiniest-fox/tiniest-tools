/**
 * The third candidate, and the reason three beats two.
 *
 * Two options read as a binary and invite splitting the difference — every
 * do/don't pair in every design system is exactly two, because a pair is a
 * *verdict* rather than a choice. Three reads as a range, and the third
 * position is usually the one nobody had asked for.
 */
import { alpha, blend, defineMeta, mix, readableOn, useTweak } from 'atelier'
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
  name: 'Atmosphere',
  claim: 'Give it air, and let one soft field carry all the colour',
  why: 'Finance software is bought partly on the promise that it will feel calmer than the spreadsheet it replaces, and this is the only candidate that makes that argument in the layout rather than in the copy — one wash of colour, a lot of unused space, nothing boxed. It costs density: the same page carries roughly half the information of the other two, so the pricing question and the integration list both move to a second screen, and it is the treatment most likely to read as generic, because everyone selling calm has reached for this.',
  minWidth: 1000,
})

export const controls = pageControls({
  paper: '#fbfaff',
  ink: '#191627',
  muted: '#6f6a86',
  accent: '#5b4bd6',
  display: 74,
  weight: 350,
  tracking: -0.035,
  radius: 22,
  measure: 1080,
})

export default function Design(v: PageValues) {
  const tint = blend(v.accent, 0.08, v.paper)
  const onAccent = readableOn(v.accent, [v.paper, v.ink])
  const setSection = useTweak('nav.section')

  return (
    <div
      style={{
        minHeight: '100vh',
        color: v.ink,
        fontFamily: FACES.humanist,
        // One field of colour, and it is the only one on the page. Everything
        // else is paper — which is what makes the wash read as atmosphere
        // rather than as decoration.
        background: `radial-gradient(120% 78% at 78% -8%, ${alpha(v.accent, 0.22)} 0%, ${alpha(mix(v.accent, '#ff8ab5', 0.5), 0.14)} 34%, ${v.paper} 68%)`,
      }}
    >
      <div style={{ maxWidth: v.measure, margin: '0 auto', padding: '0 40px 80px' }}>
        <header
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '26px 0 0',
          }}
        >
          <span style={{ fontSize: 19, fontWeight: 600, letterSpacing: '-0.015em' }}>{PRODUCT}</span>
          <nav data-atelier="nav" style={{ display: 'flex', gap: 26, alignItems: 'center' }}>
            {Object.entries(NAV).map(([key, text]) => (
              <span
                key={key}
                onClick={() => setSection(key)}
                style={{
                  fontSize: v.body - 2,
                  cursor: 'pointer',
                  color: v.nav.section === text ? v.nav.active : v.nav.rest,
                }}
              >
                {text}
              </span>
            ))}
            <span
              style={{
                fontSize: v.body - 3,
                fontWeight: 600,
                padding: '8px 16px',
                borderRadius: 999,
                background: alpha(v.ink, 0.06),
              }}
            >
              Sign in
            </span>
          </nav>
        </header>

        <section
          data-atelier="display"
          style={{
            paddingTop: 74,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
          }}
        >
          <span
            style={{
              fontSize: v.body - 4,
              fontWeight: 600,
              letterSpacing: '0.1em',
              textTransform: 'uppercase',
              color: v.accent,
              background: alpha(v.accent, 0.1),
              padding: '7px 15px',
              borderRadius: 999,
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
              margin: '26px 0 0',
              maxWidth: '15em',
            }}
          >
            {CLAIM}
          </h1>
          <p
            style={{
              fontSize: v.body + 3,
              lineHeight: 1.55,
              color: v.muted,
              margin: '20px 0 0',
              maxWidth: '30em',
            }}
          >
            {SUB}
          </p>
          <div data-atelier="cta" style={{ display: 'flex', gap: 12, paddingTop: 30 }}>
            <span
              style={{
                background: v.accent,
                color: onAccent,
                fontSize: v.body - 1,
                fontWeight: 600,
                padding: '14px 28px',
                borderRadius: 999,
              }}
            >
              Start a trial
            </span>
            <span
              style={{
                fontSize: v.body - 1,
                fontWeight: 560,
                padding: '13px 26px',
                borderRadius: 999,
                background: v.paper,
                border: `1px solid ${alpha(v.ink, 0.1)}`,
              }}
            >
              Talk to us
            </span>
          </div>
        </section>

        {/* The stand-in floats rather than sits — no border, a long soft
            shadow, and the top of it cropped by the card below. */}
        <div
          style={{
            marginTop: 56,
            background: v.paper,
            borderRadius: v.radius,
            boxShadow: `0 2px 4px ${alpha(v.ink, 0.04)}, 0 24px 60px -18px ${alpha(v.accent, 0.34)}`,
            padding: 22,
            display: 'flex',
            flexDirection: 'column',
            gap: 11,
            maxHeight: 250,
            overflow: 'hidden',
          }}
        >
          {ROWS.map((w, i) => (
            <div
              key={w}
              style={{
                height: 11,
                width: `${w * 100}%`,
                borderRadius: 999,
                background: i === 1 ? alpha(v.accent, 0.5) : alpha(v.ink, 0.07),
              }}
            />
          ))}
        </div>

        <section
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
            gap: 18,
            paddingTop: 60,
          }}
        >
          {FEATURES.map((f) => (
            <div
              key={f.title}
              style={{
                background: tint,
                borderRadius: v.radius,
                padding: '24px 22px',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <span
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 10,
                  background: alpha(v.accent, 0.16),
                  display: 'block',
                  marginBottom: 4,
                }}
              />
              <h2 style={{ fontSize: v.body + 1, fontWeight: 600, margin: 0 }}>{f.title}</h2>
              <p style={{ fontSize: v.body - 2, lineHeight: 1.6, color: v.muted, margin: 0 }}>
                {f.body}
              </p>
            </div>
          ))}
        </section>

        <section
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
            gap: 18,
            paddingTop: 44,
            textAlign: 'center',
          }}
        >
          {METRICS.map((m) => (
            <div key={m.label}>
              <div
                style={{
                  fontSize: 42,
                  fontWeight: 350,
                  letterSpacing: '-0.035em',
                  lineHeight: 1,
                  color: v.accent,
                }}
              >
                {m.figure}
              </div>
              <div style={{ fontSize: v.body - 3, color: v.muted, paddingTop: 8 }}>{m.label}</div>
            </div>
          ))}
        </section>

        <blockquote
          style={{
            margin: '56px auto 0',
            maxWidth: '38em',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
        >
          <p
            style={{
              fontSize: v.body + 10,
              fontWeight: 350,
              lineHeight: 1.38,
              letterSpacing: '-0.02em',
              margin: 0,
            }}
          >
            “{QUOTE.text}”
          </p>
          <span style={{ fontSize: v.body - 2, color: v.muted }}>
            {QUOTE.who} · {QUOTE.role}
          </span>
        </blockquote>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'center',
            gap: '12px 32px',
            paddingTop: 48,
          }}
        >
          {CUSTOMERS.map((name) => (
            <span
              key={name}
              style={{ fontSize: v.body - 2, fontWeight: 560, color: blend(v.ink, 0.42, v.paper) }}
            >
              {name}
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}
