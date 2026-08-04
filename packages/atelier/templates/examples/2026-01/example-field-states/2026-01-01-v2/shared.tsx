/**
 * **Copied from v1 and changed in three places.** That is the whole lesson of
 * this round, and it is worth being literal about where:
 *
 *   1. `FieldState` gained `long` and `wrapped`
 *   2. `VALUES` is new — the fixtures that v1 turned out to be missing
 *   3. `HINTS` gained those two, one of them long enough to take two lines
 *
 * Everything else is byte-for-byte v1. Retyping it would have been the single
 * most expensive habit available here, and the diff is the argument for the
 * round: you can see that the component did not change, so whatever v2 shows is
 * the fixtures talking rather than a redesign.
 *
 * The gesture, from the round above this one:
 *
 *   cp .atelier/2026-01/example-field-states/2026-01-01-v1/shared.tsx <new round>/
 */
import { blend, defineControls } from 'atelier'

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

export type FieldState = 'rest' | 'focus' | 'error' | 'off' | 'long' | 'wrapped'

/**
 * The paper the field is drawn on. Named once, so it and a specimen's declared
 * ground cannot drift apart.
 */
export const SURFACE = '#ffffff'

export const SAMPLE = 'rosalind.fell@example.org'

/**
 * The fixtures v1 did not have, and the reason there is a v2 at all.
 *
 * v1's four states were four *modes* of one string that comfortably fits. Every
 * one of them passed. What actually breaks this field is the content: an
 * address longer than the box, and a message longer than its line. An inventory
 * is only ever as good as the values it draws.
 */
const VALUES: Record<FieldState, string> = {
  rest: 'you@company.com',
  focus: SAMPLE,
  error: SAMPLE,
  off: SAMPLE,
  long: 'rosalind.fell-mackworth@procurement.northern-devices.example.org',
  wrapped: 'rosalind.fell@example',
}

const HINTS: Record<FieldState, string> = {
  rest: 'We only use this for receipts.',
  focus: 'We only use this for receipts.',
  error: 'That address is missing an @.',
  off: 'Set by your administrator.',
  long: 'We only use this for receipts.',
  wrapped: 'That address has no domain after the @, so we cannot tell where to send anything.',
}

export function Field({ v, state }: { v: FieldValues; state: FieldState }) {
  const bad = state === 'error' || state === 'wrapped'
  const border = bad ? v.danger : state === 'focus' ? v.accent : v.line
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
      <label style={{ fontSize: v.size - 1, color: v.ink, fontWeight: 550 }}>{v.label}</label>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          padding: `${v.pad}px ${v.pad + 2}px`,
          borderRadius: v.radius,
          border: `1px solid ${border}`,
          // Derived from the ink knob rather than typed, so the disabled fill
          // follows when the palette moves. `blend` is in `atelier`.
          background: disabled ? blend(v.ink, 0.05, SURFACE) : SURFACE,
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
          {VALUES[state]}
        </span>
      </div>

      {v.hint && (
        <span style={{ fontSize: v.size - 2, color: bad ? v.danger : v.muted }}>{HINTS[state]}</span>
      )}
    </div>
  )
}
