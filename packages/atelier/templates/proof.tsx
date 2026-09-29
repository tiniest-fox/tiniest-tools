import { defineMeta } from 'atelier'
__IMPORT_LINE__

/**
 * __NAME__ — a proof, not a study.
 *
 * A look at a component the source tree already has. It is imported live, so
 * what you are looking at is today's component rather than a copy of it, and
 * this file exists only until you have your answer. Delete it then: nothing
 * here is dated, nothing is committed, and nothing about it is a record.
 *
 * If what you find is "this needs redesigning", stop and open a study —
 * `atelier new <name>`. A proof has no claim and no argument, so a redesign
 * done here leaves no trace of why anything changed.
 *
 * **`frame: 'fit'` is the only thing declared, and it means "do not tell me".**
 * This is laid out at the full viewport and the picture is cropped to what it
 * painted — so a small thing comes back small and a full-width row comes back
 * full width, with no number written here. The viewport is the Viewport cell in
 * the gallery and `--width` on `atelier shot`.
 *
 * It cannot invent a container. If the component takes its width from the pane
 * holding it, give it that pane — see the next paragraph.
 *
 * **The default export takes no props.** That is the one rule this file has. The
 * frame hands a design its knob values as props, and with no `controls` that is
 * an empty object. So a file re-exporting the component directly gets every prop
 * `undefined` — and keeps drawing, with nothing printed, a picture of something
 * that is not your component. See `notes/2026-07/silent-failure.md`.
 *
 * **Reproduce the container, not just the component.** A component often draws
 * itself and almost none of its own layout — the grid it sits in, its padding,
 * the rule between it and its neighbour are frequently in the *parent's*
 * selectors, keyed to a class it never mentions. Find the one call site that
 * renders it and copy the element it sits inside, class name and all.
 */
export const meta = defineMeta({ frame: 'fit' })

export default function Proof() {
  // Realistic props: the longest string it has to survive and the empty case,
  // read off __COMPONENT__'s own props type rather than guessed.
  return <__COMPONENT__ />
}
