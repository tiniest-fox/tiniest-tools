import type { ReactNode } from 'react'
import { defineControls, defineMeta, inject, type Props } from 'atelier'
import { __HOST__ } from '__HOST_IMPORT__'
import { __TARGET__ } from '__TARGET_IMPORT__'

/**
 * __NAME__ — a direction for "__PROJECT__".
 *
 * This variant changes `__TARGET__` *inside* the real `__HOST__`. Neither file is
 * copied and neither is edited: `__HOST__` is imported live, so what you see is
 * what the app renders, and `__TARGET__` is imported only so a rule can match on
 * its identity. Everything below `__HOST__` goes through that rule, including the
 * files it reaches through without naming.
 *
 * The three exports are the usual ones — `meta`, `controls`, and the component.
 */
export const meta = defineMeta({
  name: '__NAME__',
  // One line. The position this design takes, not a description of the change.
  claim: 'Say what this design argues for',
  // Two or three sentences, including what it gives up.
  why: 'Replace this with the reasoning behind the design: what it optimises for, and what it deliberately costs you.',
})

export const controls = defineControls({
  // The knobs belong to the thing you are replacing, not to the host. The host
  // is context — if you find yourself adding a knob for it, you are designing a
  // different project.
  radius: { type: 'range', min: 0, max: 24, step: 1, unit: 'px', default: 8 },
  accent: { type: 'color', default: '#4f46e5' },
})

/**
 * Your design. It receives whatever props `__HOST__` was passing to
 * `__TARGET__`, so honour that contract — spread the rest, keep the prop names —
 * or the host will render something plausible and wrong, which is the one
 * failure here that nothing checks for you.
 *
 * Declared at module scope so its identity is stable; the knob values reach it
 * through the closure below.
 */
function __REPLACEMENT__({
  children,
  radius,
  accent,
  ...rest
}: {
  children?: ReactNode
  radius: number
  accent: string
}) {
  return (
    <span
      {...rest}
      style={{ borderRadius: `${radius}px`, border: `1px solid ${accent}`, padding: '8px 14px' }}
    >
      {children}
    </span>
  )
}

export default function Variant({ radius, accent }: Props<typeof controls>) {
  /*
   * In the body, not at module scope — that is what lets the replacement close
   * over the current knob values. The harness keeps the element type stable
   * across renders, so moving a slider updates the design rather than remounting
   * it.
   *
   * A rule is [target, replacement, condition?]. Rules are tried in order and
   * the first match wins, so put narrow ones first.
   *
   *   [__TARGET__, Mine, text('Confirm')]           only the one that says Confirm
   *   [__TARGET__, Mine, when((p) => p['primary'])] only where a prop says so
   *   [__HOST__, around((el) => <div>{el}<Badge /></div>)]   add a layer outside
   *   [__HOST__, inside((tree) => append(tree, <Footer />))] splice into its tree
   *
   * If a rule matches nothing, `atelier shot` says so and writes no PNG.
   */
  inject([[__TARGET__, (p) => <__REPLACEMENT__ {...p} radius={radius} accent={accent} />]])

  // Give the host realistic props: a mockup fed median-length content is how a
  // design passes review and fails in production.
  return <__HOST__ />
}
