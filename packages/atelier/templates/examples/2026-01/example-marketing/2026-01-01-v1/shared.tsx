/**
 * The brief, and nothing else.
 *
 * **What belongs in a `shared.tsx` is the content and the manifest — not the
 * chrome.** The first draft of this example exported a `Shell`, an `Actions`
 * and a `Screenshot`, and all three candidates came out looking like the same
 * page with the sections in a different order. That is the correct instinct for
 * comparing *one variable* — a palette study holds the layout still so colour
 * is the only thing moving — and exactly the wrong one here, where the
 * treatment is the whole question. Three candidates that share a button share
 * an answer.
 *
 * So: same copy, same facts, same knobs. Everything you can see is the
 * candidate's own.
 *
 * The fixtures are awkward in three places on purpose — a customer name that is
 * a full legal entity, a metric with no figure yet, and one feature body twice
 * the length of its neighbours. Content that is all median length is how a
 * design passes review and fails in production.
 */
import { defineControls } from 'atelier'

/**
 * The nav, as an options map rather than a list.
 *
 * The keys are what the knob stores; the values are what the page prints. That
 * split is the one thing to know about `useTweak`: it writes the option's
 * **name** — `setSection('pricing')` — while the prop carries whatever `pricing`
 * resolved to. A design cannot read its own prop back as a name, which is why
 * the map is exported and the designs iterate it rather than hard-coding three
 * spans.
 */
export const NAV = { product: 'Product', pricing: 'Pricing', docs: 'Docs' }

/** System-safe stacks. No webfont loads, so these resolve or fall back cleanly. */
export const FACES = {
  oldStyle: `'Iowan Old Style', 'Palatino Linotype', Palatino, P052, Georgia, serif`,
  transitional: `Charter, 'Bitstream Charter', 'Sitka Text', Cambria, Georgia, serif`,
  grotesque: `Inter, 'Helvetica Neue', 'Arial Nova', 'Nimbus Sans', Arial, sans-serif`,
  humanist: `Avenir, 'Avenir Next LT Pro', Montserrat, Corbel, 'URW Gothic', sans-serif`,
  mono: `ui-monospace, 'Cascadia Code', 'Source Code Pro', Menlo, Consolas, monospace`,
}

/**
 * One manifest shape, per-candidate defaults.
 *
 * Every design spreads this, so the panel offers the same knobs everywhere and
 * no candidate wins by being set up more carefully. But a broadsheet wants
 * cream paper and 64px display where a terminal wants near-black and 40px, and
 * a shared *default* would force one of them to open wrong. Passing the
 * defaults in keeps the comparison fair without flattening the candidates —
 * the same move `typeControls` makes in this repo's own `chrome-type` study.
 */
export function pageControls(d: {
  paper: string
  ink: string
  muted: string
  accent: string
  display: number
  weight: number
  tracking: number
  radius: number
  measure?: number
}) {
  return defineControls({
    measure: { type: 'range', min: 760, max: 1240, step: 20, unit: 'px', default: d.measure ?? 1080, label: 'Content width' },
    body: { type: 'range', min: 13, max: 20, step: 1, unit: 'px', default: 16, label: 'Body size' },
    paper: { type: 'color', default: d.paper, label: 'Background' },
    ink: { type: 'color', default: d.ink, label: 'Text' },
    muted: { type: 'color', default: d.muted, label: 'Secondary text' },
    accent: { type: 'color', default: d.accent },
    radius: { type: 'range', min: 0, max: 28, step: 1, unit: 'px', default: d.radius },

    // A scope: the headline needs its own answers to size and weight, because
    // the body's would be meaningless at display scale.
    display: {
      size: { type: 'range', min: 30, max: 92, step: 1, unit: 'px', default: d.display },
      weight: { type: 'range', min: 300, max: 800, step: 50, default: d.weight },
      tracking: { type: 'range', min: -0.055, max: 0.02, step: 0.005, unit: 'em', default: d.tracking },
    },

    /*
     * A second scope, and the clearer case for one: the nav paints two things
     * that need different answers to the same question. The item you are on and
     * the items you are not are both "nav colour", and one value cannot serve
     * both — which is the whole test for whether something deserves a scope
     * rather than another word in front of a root knob.
     *
     * `section` sits in here too, because which item is lit is a fact about the
     * nav and nothing else on the page reads it. It is `state` rather than a
     * decision: the copied JSON leaves it out, and the panel marks it as the one
     * knob in here that says where you are rather than what the nav looks like.
     */
    nav: {
      section: { type: 'enum', options: NAV, default: 'product', label: 'Active item', state: true },
      active: { type: 'color', default: d.ink, label: 'Active colour' },
      rest: { type: 'color', default: d.muted, label: 'Other items' },
    },
  })
}

export type PageValues = {
  measure: number
  body: number
  paper: string
  ink: string
  muted: string
  accent: string
  radius: number
  display: { size: number; weight: number; tracking: number }
  nav: { section: string; active: string; rest: string }
}

export const PRODUCT = 'Ravelin'

export const CLAIM = 'Every reconciliation, closed the same day'
export const SUB =
  'Ravelin matches settlements against your ledger as they land, and shows you only the ones that did not.'

export const FEATURES = [
  {
    title: 'Same-day matching',
    // The long one. A layout that only survives three equal paragraphs does not
    // survive the first week of real copy.
    body: 'Settlements are matched as they arrive rather than in an overnight batch, so a break is something you find on the day it happened and can still ask someone about, not a line item you inherit at month end with nobody left who remembers the trade.',
  },
  { title: 'Breaks, not noise', body: 'Matched rows never surface. What is left is the work.' },
  { title: 'Audit from the row', body: 'Every match keeps the inputs that produced it.' },
]

export const METRICS = [
  { figure: '4.2m', label: 'settlements matched last quarter' },
  { figure: '0.3%', label: 'break rate across all customers' },
  // The empty case. A metric strip only ever drawn with three figures in it will
  // break the first time someone ships a new one.
  { figure: '—', label: 'median time to close (from April)' },
]

export const CUSTOMERS = [
  'Halloway',
  'Ridge & Pike',
  // Legal names do not fit logo strips. This is the one that finds out.
  'Northern Devices Procurement Group',
  'Casta',
  'Emmerdown Partners',
]

export const QUOTE = {
  text: 'We stopped keeping the reconciliation spreadsheet the week we turned it on. Nobody has asked for it back.',
  who: 'Priya Raghunathan',
  role: 'Financial Controller, Ridge & Pike',
}

/** Rows for a screenshot stand-in. Deliberately abstract — never a fake UI. */
export const ROWS = [0.92, 0.64, 0.78, 0.45, 0.7, 0.38, 0.86, 0.52, 0.73, 0.41, 0.8, 0.6, 0.34]
