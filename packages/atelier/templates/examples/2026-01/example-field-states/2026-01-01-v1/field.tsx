/**
 * An **inventory**: one component under every input it has to survive.
 *
 * This is the example to copy when the thing you are looking at is a part
 * rather than a screen, and the question is *does it hold up everywhere* rather
 * than *which of these do we pick*. Nothing here is being chosen — all four
 * states ship, and the set is the deliverable.
 *
 * Three things make it an inventory rather than a comparison:
 *
 *   1. `frame` is a widget, so each state gets paper at true size instead of
 *      being a speck inside a page-sized screenshot.
 *   2. `specimens` rather than a default export, so each state gets its own
 *      ground and its own caption. Drawing all four inside one default export
 *      would make this a small *page* containing four fields, and none of them
 *      could be judged on a surface of its own — which is exactly what `off`
 *      needs.
 *   3. No `scopes`. Scopes say "this knob belongs to that candidate", and there
 *      are no candidates here — every state is drawn from the same knobs. See
 *      `example-*` studies in this month for the comparison case.
 */
import { defineMeta, defineSpecimens } from 'atelier'
import { Field, fieldControls } from './shared'

export const meta = defineMeta({
  name: 'Field states',
  claim: 'Every state the field has to survive, on its own paper',
  why: 'Error is the state that moves layout, so it is drawn with the hint line present rather than appearing on failure — nothing below the field jumps. Disabled is the one state whose whole argument is the surface under it, so it declares its own ground; the others inherit white. What this set gives up is the transitions between states, which no static exhibit can show and which are a prototype question.',
  frame: { width: 260, ground: '#ffffff' },
})

export const controls = fieldControls

export const specimens = defineSpecimens(controls, {
  rest: {
    claim: 'Empty, with the placeholder carrying the format',
    render: (v) => <Field v={v} state="rest" />,
  },
  focus: {
    name: 'Focused',
    claim: 'A ring outside the border, not a thicker one',
    why: 'A border that grows on focus reflows everything under it by a pixel. The ring is a shadow, so it costs no layout.',
    render: (v) => <Field v={v} state="focus" />,
  },
  error: {
    claim: 'The message takes the hint line it was already holding',
    why: 'The hint and the error are the same line, which is why the hint is on by default here — turn it off and the error still has to appear from somewhere, and that is the layout jump this set exists to catch.',
    render: (v) => <Field v={v} state="error" />,
  },
  off: {
    name: 'Disabled',
    claim: 'A filled box and a dimmed label, on the same paper as the rest',
    why: 'It inherits the set’s ground rather than declaring a darker one. A ground is the design’s opinion about what it sits on, and a disabled field has no opinion an enabled one does not — it sits on whatever every other field sits on. Drawing it on grey would test a surface the app may never have, while hiding the question that matters: whether a grey fill still reads as disabled against the real one.',
    render: (v) => <Field v={v} state="off" />,
  },
})
