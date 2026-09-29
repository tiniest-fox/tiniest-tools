/**
 * The same inventory, one round later — and the reason to open a second round
 * rather than edit the first.
 *
 * v1 is not wrong and has not been deleted. It is the record of what the set
 * looked like when it held four states, which is what makes it obvious that v2
 * found two more rather than redrawing the field. Rounds accumulate; a study is
 * the sequence, and `atelier list` shows both.
 *
 * What v1 got wrong is a general trap worth stealing: its four specimens were
 * four *modes* of one comfortable string, so all four passed. The states were
 * covered and the content was not. `long` and `wrapped` are the two that
 * actually break the layout, and neither is a state the component knows about
 * — they are values.
 */
import { defineMeta, defineSpecimens } from 'atelier'
import { Field, fieldControls } from './shared'

export const meta = defineMeta({
  name: 'Field states',
  claim: 'The states, the two that are really content, and the one that is really a surface',
  why: 'v1 showed four modes of a string that fits, and every one passed. The value that overflows and the message that wraps are what move this layout, so they are exhibits rather than edge cases mentioned in a comment, and the tinted panel is the surface a set drawn entirely on white never reaches. The set still gives up transitions, which no static exhibit can show; it also declines to draw a success state, on the grounds that a field that has simply been accepted looks exactly like rest.',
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
  long: {
    name: 'Overflowing',
    claim: 'The value is wider than the box, and something has to give',
    why: 'Truncation with an ellipsis is the choice made here, and it is a real cost: the end of an address is where the domain is, so the user cannot check the part that matters most. Wrapping to two lines is the alternative and it moves everything below the field.',
    render: (v) => <Field v={v} state="long" />,
  },
  wrapped: {
    name: 'Error, two lines',
    claim: 'The message that does not fit on the line reserved for it',
    why: 'The one-line error above is what the hint line was sized for. A message that says what is actually wrong usually will not fit, so this is the honest version — and it is the specimen that decides whether the hint line is reserved space or a minimum.',
    render: (v) => <Field v={v} state="wrapped" />,
  },
  off: {
    name: 'Disabled',
    claim: 'A filled box and a dimmed label, on the same paper as the rest',
    why: 'It inherits the set’s ground. A disabled field has no opinion about its surface that an enabled one does not, so declaring a darker one here would test a paper the app may never have — and hide the question that matters, which is whether a grey fill still reads as disabled against the surface it will actually be on.',
    render: (v) => <Field v={v} state="off" />,
  },

  /*
   * The one specimen that does own its ground, and the reason the override
   * exists. Inside a tinted callout the field's own white fill stops being
   * invisible and starts being a shape, and the border that was doing the work
   * on paper has a different job. That is a claim about the surface, so it is
   * declared rather than assumed.
   */
  onPanel: {
    name: 'On a tinted panel',
    claim: 'The white fill becomes a shape once the paper is not white',
    why: 'A field inside an alert or a callout is the common case that a states inventory drawn entirely on white never reaches. What it gives up is honesty about the tint: this one is invented, and the real value belongs to whatever design system the field ends up in.',
    frame: { width: 260, ground: '#eef1f6' },
    render: (v) => <Field v={v} state="rest" />,
  },
})
