/**
 * Toggle — *a switch, on the label line.*
 *
 * A switch says the change happens now; a checkbox says it happens when you
 * submit. Every change in this panel is immediate, which settles it. What the
 * switch costs is a vocabulary: it never says what its two states are called, so
 * off and never-set look identical. It sits on the label line rather than under
 * it, because a boolean has no value to read out and the row would otherwise be
 * half empty.
 *
 * Settled in `.atelier/2026-07/tweak-inputs/v1/toggle.tsx`.
 */

export function Switch({ on, onChange }: { on: boolean; onChange: (next: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      className="at-switch"
      data-on={on || undefined}
      onClick={() => onChange(!on)}
    >
      <span className="at-switch__thumb" />
    </button>
  )
}
