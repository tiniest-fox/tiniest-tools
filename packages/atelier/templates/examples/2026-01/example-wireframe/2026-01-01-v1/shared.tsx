/**
 * A wireframe round: two information architectures, one treatment.
 *
 * **This is the round type the kit exists for, and the example is the argument
 * for it.** Both designs wear the same skin, hold the same knobs and print the
 * same copy — so nothing on screen is arguing about type, colour or spacing, and
 * the only thing the reader can react to is where the work goes. That is the
 * case where sharing the chrome is the *control* rather than the flattening
 * `example-marketing` warns about: there, the treatment was the whole question
 * and three candidates sharing a button shared an answer. Here the treatment is
 * deliberately held still.
 *
 * Read the two together. They are the same round type seen from opposite sides,
 * and which one you are in is the first thing to decide.
 *
 * The fixtures are awkward in three places on purpose — a customer that is a
 * full legal entity, a reference not assigned yet, and one option twice the
 * length of its neighbours. **A wireframe strips style, never content.** That is
 * not a stylistic preference: NN/g's finding is that the content inspires
 * feedback rather than the container, and Balsamiq's own published line is to
 * strip visual polish and keep the copy. Grey boxes where the words go is the
 * mistake the whole practice warns about.
 */
import { defineControls, wireNotes, wireOverlay, wirePicker, wireSteps } from 'atelier'

export const STEPS = { details: 'Details', service: 'Service', review: 'Review' }

/** One option is deliberately long. A picker sized to the short one is a picker
 * that breaks the first time somebody ships internationally. */
export const SERVICES = {
  standard: 'Standard — 5 to 7 days',
  express: 'Express — next day before 10:30',
  freight: 'Palletised freight, kerbside, booked two-hour window',
}

export const SHIPMENT = {
  customer: 'Northgate Facilities Management (Holdings) Ltd',
  reference: '',
  weight: 148,
  pieces: 3,
}

/**
 * One manifest, spread by both designs, so the panel is identical and no
 * candidate wins by being set up more carefully.
 *
 * Every knob here is an **interaction** rather than a value, which is unusual and
 * is the point of a wireframe round: the question is whether the flow works, so
 * the panel holds the things you would otherwise have to click. `useTweak` is
 * what keeps the click and the knob one state — see `SKILL.md`, "A design can
 * write a knob back". No design here holds any state of its own.
 */
export const flowControls = defineControls({
  // The one knob the kit contributes globally. Everything else it could offer is
  // either treatment, which a wireframe holds still, or already the chrome's job.
  ...wireNotes(),

  /*
   * Three fragments, each carrying a structural question alongside its state.
   * `step.as` asks whether this is a tab strip, a wizard, an accordion or one long
   * page; `service.as` asks whether three options want a dropdown; `confirm.as`
   * asks where the interruption lives. Every one of those would otherwise cost a
   * new round, which is the trade a knob exists to avoid.
   *
   * They are scopes because the manifest is one level deep and the state and the
   * shape belong together — `useTweak('confirm.open')` reaches into it.
   */
  ...wireSteps('step', STEPS),
  ...wirePicker('service', SERVICES),
  ...wireOverlay('confirm'),

  // State, like the fragments' spines: what the form holds, not how it is built.
  insured: { type: 'toggle', label: 'Insured', state: true, default: false },
})
