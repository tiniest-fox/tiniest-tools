import { append, defineControls, defineMeta, inject, inside, type Props } from 'atelier'
import { __HOST__ } from '__HOST_IMPORT__'

/**
 * __NAME__ — a direction for "__PROJECT__".
 *
 * This variant designs something new and puts it inside the real `__HOST__`.
 * The host is imported live and never copied: you are drawing one part, and
 * everything around it is today's actual component rather than your memory of
 * it. That is the whole reason to design this way — a new footer looks right or
 * wrong *against the card*, and a recreated card cannot tell you which.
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
  // The knobs belong to the thing you are adding, not to the host. The host is
  // context — if you find yourself adding a knob for it, that is a different
  // project.
  gap: { type: 'range', min: 4, max: 32, step: 2, unit: 'px', default: 12 },
  tone: { type: 'color', default: '#71717a' },
})

/** The thing you are designing. Rename it to what it is. */
function __ADDITION__({ gap, tone }: { gap: number; tone: string }) {
  return (
    <div style={{ marginTop: `${gap}px`, color: tone, fontSize: 12 }}>
      Your new part goes here
    </div>
  )
}

export default function Variant({ gap, tone }: Props<typeof controls>) {
  /*
   * `inside` hands you the element tree `__HOST__` returned, so this lands inside
   * its own root rather than as a sibling below it. `append` puts it last;
   * `prepend`, `insertBefore(tree, SomeChild, …)` and `withStyle` are the others.
   *
   * It reaches one component deep — you see what `__HOST__` returned, in which a
   * child component is an element you can target but not look inside. To place
   * something within one of those, decorate that child instead.
   *
   * If the new part belongs *outside* the host — an overlay, a ribbon, a frame —
   * use `around` instead, which wraps rather than splices:
   *
   *   [__HOST__, around((el) => <div style={{ position: 'relative' }}>{el}<Mine /></div>)]
   *
   * If a rule matches nothing, `atelier shot` says so and writes no PNG.
   */
  inject([[__HOST__, inside((tree) => append(tree, <__ADDITION__ gap={gap} tone={tone} />))]])

  // Give the host realistic props: a mockup fed median-length content is how a
  // design passes review and fails in production.
  return <__HOST__ />
}
