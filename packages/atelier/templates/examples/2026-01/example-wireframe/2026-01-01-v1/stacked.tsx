/**
 * One question on screen at a time.
 *
 * Everything the reader can see is the kit: no `<label>`, no hand-written modal,
 * no tab wiring. What is left in the file is the *structure*, which is what the
 * round is asking about.
 *
 * Note what `step.as` does to this design. At `tabs` or `steps` it is a wizard; at
 * `all` the switcher disappears and every section draws at once, which is very
 * nearly the other design in the round. That is the knob doing its job — the user
 * can walk to the neighbouring answer without anybody opening a v2.
 */
import {
  defineMeta,
  WireBox,
  WireButton,
  WireCheck,
  Wireframe,
  WireField,
  WireNote,
  WireOverlay,
  WirePicker,
  WireSteps,
  type Props,
} from 'atelier'
import { flowControls, SERVICES, SHIPMENT, STEPS } from './shared'

export const meta = defineMeta({
  name: 'Stacked',
  claim: 'One question on screen at a time',
  why: 'A single column and a step strip, so nothing competes and the next action is always the only button. Costs you the overview — you cannot see what you already answered without going back, which is the trade a wizard always makes.',
  minWidth: 720,
})

export const controls = flowControls

export default function Stacked({
  step,
  service,
  insured,
  confirm,
  notes,
}: Props<typeof controls>) {
  const all = step.as === 'all'
  const at = (name: string) => all || step.value === name

  return (
    <Wireframe notes={notes} className="min-h-screen p-8">
      <nav className="wire-border mb-6 flex items-center gap-4 p-3" data-atelier="nav">
        <strong className="mr-auto">Dispatch</strong>
        <a href="#">Shipments</a>
        <a href="#">Account</a>
      </nav>

      <WireSteps of={STEPS} state={step} scope="step" className="mb-4" />

      <div className="mx-auto max-w-xl" data-atelier="column">
        <fieldset>
          <legend>New shipment</legend>

          {at(STEPS.details) && (
            <>
              <WireField label="Customer" value={SHIPMENT.customer} />
              <WireField label="Reference" placeholder="not yet assigned" />
              {/*
               * Service sits on the first step rather than its own, and the reason
               * is the harness rather than the design: `checkTags` reads the DOM,
               * so a declared scope inside a branch that is not currently drawn
               * reads as a scope pointing at nothing. A wizard hides most of
               * itself by definition, so put each scope on the step that opens.
               */}
              <WirePicker of={SERVICES} state={service} scope="service" label="Service" />
              <WireBox label="date picker — not designed yet" />
            </>
          )}

          {at(STEPS.service) && (
            <>
              <WireCheck
                checked={insured}
                knob="insured"
                label="Insure to declared value"
                className="mb-3"
              />
              <WireField label="Notes" placeholder="Anything the driver needs" multiline />
            </>
          )}

          {at(STEPS.review) && (
            <table data-atelier="summary">
              <caption>Review</caption>
              <tbody>
                <tr>
                  <td>Customer</td>
                  <td>{SHIPMENT.customer}</td>
                </tr>
                <tr>
                  <td>Service</td>
                  <td>{service.value}</td>
                </tr>
                <tr>
                  <td>Pieces</td>
                  <td>
                    {SHIPMENT.pieces} × carton, {SHIPMENT.weight} kg
                  </td>
                </tr>
                <tr>
                  <td>Insurance</td>
                  <td>{insured ? 'to declared value' : 'none'}</td>
                </tr>
              </tbody>
            </table>
          )}
        </fieldset>

        {/*
         * Primary, because a wizard's whole argument is that the next action is
         * never in doubt. `emphasis` is a prop rather than a knob: which action
         * leads is a claim this design makes, not a question for the reader.
         */}
        <WireButton emphasis="primary" className="mt-4">
          Continue
        </WireButton>

        <WireNote mark="1">
          Nothing you already answered is on screen. That is the trade — turn Step to see how
          far back a correction has to go, or set it to “all” to see the other design.
        </WireNote>
      </div>

      {/*
       * The overlay states the insurance as well as the service, which is what a
       * confirm step is for — and it is also why `insured` reads as a live knob
       * here at all. A `<dialog>` stays in the design's DOM whether it is open or
       * shut, so anything inside it is on screen for `atelier check`'s sweep even
       * at a step that does not draw the checkbox.
       */}
      <WireOverlay state={confirm} scope="confirm" title="Confirm booking">
        <p>
          {SHIPMENT.customer} — {service.value}
        </p>
        <p>{insured ? 'Insured to declared value' : 'No insurance'}</p>
        <hr />
        <WireButton emphasis="primary">Confirm</WireButton>
      </WireOverlay>
    </Wireframe>
  )
}
