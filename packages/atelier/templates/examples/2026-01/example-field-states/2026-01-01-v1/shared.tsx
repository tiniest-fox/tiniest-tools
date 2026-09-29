/**
 * Everything `field.tsx` draws with, kept out of it.
 *
 * A `shared.tsx` is not a design — `IGNORED_VARIANT` skips it, so it never
 * appears in the round's grid. It is where the *subject* and its *fixtures*
 * live, and splitting them out is what makes a second round cheap: v2 of this
 * study copied this file and changed one function in it.
 *
 * Two things belong here and one does not:
 *
 *   yes — the component under design, and the sample content it draws
 *   yes — a controls fragment, when several designs must share a manifest
 *   no  — anything you want a knob on that only one design needs
 */
import { blend, defineControls } from 'atelier'

/**
 * The manifest, exported so every design in the round spreads the same one.
 *
 * One design here, so this could sit in `field.tsx` — it is out here because
 * the moment a round grows a second candidate, two manifests that have drifted
 * apart make the comparison unfair in a way nothing on screen reveals.
 */
export const fieldControls = defineControls({
  label: { type: 'text', default: 'Work email' },
  ink: { type: 'color', default: '#18181b', label: 'Text' },
  muted: { type: 'color', default: '#71717a', label: 'Secondary text' },
  line: { type: 'color', default: '#d4d4d8', label: 'Border' },
  accent: { type: 'color', default: '#4f46e5' },
  danger: { type: 'color', default: '#dc2626' },
  radius: { type: 'range', min: 0, max: 16, step: 1, unit: 'px', default: 6 },
  size: { type: 'range', min: 12, max: 18, step: 1, unit: 'px', default: 14 },
  pad: { type: 'range', min: 6, max: 18, step: 1, unit: 'px', default: 10 },
  hint: { type: 'toggle', default: true, label: 'Show hint line' },
})

export type FieldValues = {
  label: string
  ink: string
  muted: string
  line: string
  accent: string
  danger: string
  radius: number
  size: number
  pad: number
  hint: boolean
}

export type FieldState = 'rest' | 'focus' | 'error' | 'off'

/**
 * The paper the field is drawn on. Named once, so it and a specimen's declared
 * ground cannot drift apart.
 */
export const SURFACE = '#ffffff'

/**
 * The fixture, and it is chosen rather than typed at random: a long-ish address
 * that nearly fills the box at 260px. A field that only ever holds `a@b.com`
 * passes every review and then clips in production.
 */
export const SAMPLE = 'rosalind.fell@example.org'

/*
 * The error message says something that is true of the value on screen.
 *
 * Every state here draws the same well-formed `SAMPLE` — that is the point of
 * this round, and what v2 exists to argue against — so the message cannot be
 * about syntax. A delivery failure is the honest error for an address that is
 * correctly formed and still wrong, and it costs this round none of its shape.
 * v2 gives the error state its own malformed value instead, which is the fix
 * available once a set has per-state fixtures at all.
 */
const HINTS: Record<FieldState, string> = {
  rest: 'We only use this for receipts.',
  focus: 'We only use this for receipts.',
  error: 'We could not deliver to that address.',
  off: 'Set by your administrator.',
}

export function Field({ v, state }: { v: FieldValues; state: FieldState }) {
  const border = state === 'error' ? v.danger : state === 'focus' ? v.accent : v.line
  const disabled = state === 'off'

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        fontFamily: 'system-ui, sans-serif',
        opacity: disabled ? 0.55 : 1,
      }}
    >
      {/*
        Three bare tags, and none of them is a scope — this manifest has no
        scopes at all, because a field is one thing and its knobs are properties
        of it. They are here purely to be *addressable*: `atelier read --scope
        input` reports what the box actually came out as, per specimen, for a
        fraction of what a picture costs. Tag anything you might want to ask
        about; nothing warns about a tag that never holds a knob.
      */}
      <label data-atelier="label" style={{ fontSize: v.size - 1, color: v.ink, fontWeight: 550 }}>
        {v.label}
      </label>

      <div
        data-atelier="input"
        style={{
          display: 'flex',
          alignItems: 'center',
          padding: `${v.pad}px ${v.pad + 2}px`,
          borderRadius: v.radius,
          border: `1px solid ${border}`,
          // Derived from the ink knob rather than typed, so the disabled fill
          // follows when the palette moves. `blend` is in `atelier`.
          background: disabled ? blend(v.ink, 0.05, SURFACE) : SURFACE,
          // The ring is a second shadow rather than a thicker border, so nothing
          // below the field moves when it takes focus.
          boxShadow: state === 'focus' ? `0 0 0 3px ${v.accent}33` : 'none',
        }}
      >
        <span
          style={{
            fontSize: v.size,
            color: state === 'rest' ? v.muted : v.ink,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {state === 'rest' ? 'you@company.com' : SAMPLE}
        </span>
      </div>

      {v.hint && (
        <span
          data-atelier="hint"
          style={{ fontSize: v.size - 2, color: state === 'error' ? v.danger : v.muted }}
        >
          {HINTS[state]}
        </span>
      )}
    </div>
  )
}
