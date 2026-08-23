/**
 * Everything at once, with a running summary beside it.
 *
 * Same kit, same copy, same knobs as `stacked.tsx`. The switcher is still here and
 * still drives the same knob — but every section is drawn regardless, so `step`
 * means *where you are* rather than *what exists*. That difference is the round.
 */
import {
  defineMeta,
  WireAsk,
  WireBox,
  WireButton,
  WireCheck,
  WireDevice,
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
  name: 'Split',
  claim: 'The whole booking, with the total always visible',
  why: 'One long form beside a summary that never leaves, so nothing is hidden and the consequence of each field is on screen as you fill it. Costs you focus — the first impression is of a lot to do, and on a narrow screen the summary has to go somewhere.',
  minWidth: 1024,
})

export const controls = flowControls

export default function Split({
  step,
  service,
  insured,
  confirm,
  notes,
}: Props<typeof controls>) {
  return (
    <Wireframe notes={notes} className="min-h-screen p-8">
      <nav className="wire-border mb-6 flex items-center gap-4 p-3" data-atelier="nav">
        <strong className="mr-auto">Dispatch</strong>
        <a href="#">Shipments</a>
        <a href="#">Account</a>
      </nav>

      <WireSteps of={STEPS} state={step} scope="step" className="mb-4" />

      <div className="grid grid-cols-[1fr_20rem] gap-6" data-atelier="split">
        <fieldset data-atelier="form">
          <legend>New shipment</legend>
          <WireField label="Customer" value={SHIPMENT.customer} />
          <WireField label="Reference" placeholder="not yet assigned" />
          <WirePicker of={SERVICES} state={service} scope="service" label="Service" />
          <WireCheck
            checked={insured}
            knob="insured"
            label="Insure to declared value"
            className="mb-3"
          />
          <WireField label="Notes" placeholder="Anything the driver needs" multiline />
          <WireBox label="date picker — not designed yet" />
          <WireNote mark="1">
            Every field is on one page deliberately. The argument against is that the first
            impression is of a lot to do — which is what this round is for.
          </WireNote>
        </fieldset>

        <WireAsk label="the question: does the summary have to be visible the whole time?">
          <aside data-atelier="summary">
            <div className="wire-border p-3">
              <strong>Summary</strong>
              <hr />
              <p>{SHIPMENT.customer}</p>
              <p>{service.value}</p>
              <p>
                {SHIPMENT.pieces} × carton · {SHIPMENT.weight} kg
              </p>
              <p>{insured ? 'Insured to declared value' : 'No insurance'}</p>
              <WireButton emphasis="primary" className="mt-3 w-full">
                Book shipment
              </WireButton>
            </div>

            {/*
             * A device frame is for putting two contexts side by side on one page.
             * It is not how you view a design at phone width — the chrome's own
             * viewport presets do that, in a real iframe where media queries fire.
             */}
            <WireDevice kind="phone" width={220} caption="on a phone" className="mt-4">
              <p className="p-2">{SHIPMENT.customer}</p>
              <WireBox label="summary — collapses to a sheet" />
            </WireDevice>
          </aside>
        </WireAsk>
      </div>

      <WireOverlay state={confirm} scope="confirm" title="Confirm booking">
        <p>
          {SHIPMENT.customer} — {service.value}
        </p>
        <hr />
        <WireButton emphasis="primary">Confirm</WireButton>
      </WireOverlay>
    </Wireframe>
  )
}
