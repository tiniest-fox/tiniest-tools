import type { Terms } from '@tiniestfox/kit/glossary'
import { blank, CODE_SPAN, markdownOf, markdownOfHeader, withoutFences } from './refs.ts'
import type { Flow, Payload, Walkdown } from './schema.ts'
import { everyClaim, flowOf, guideFiles } from './walk.ts'

/*
 * Where the record's prose uses its terms. Which words are terms is the kit's matcher
 * (`@tiniestfox/kit/glossary`), shared with every tool that marks a glossary; what counts as
 * prose in a record — not a fence, not a link's words, a code span only when a term is its
 * whole text — is walkdown's, and is here.
 *
 * `check` warns about a term nothing uses, the view lists where each is used, and the page
 * marks each occurrence, all through the one matcher so the three agree. Zod stays out:
 * the page imports it.
 */

/** The record's terms, beside the root `index.md`. */
export const GLOSSARY_FILE = 'glossary.yaml'

const LINK = /!?\[([^\]\n]*)\]\([^)\n]*\)/g

/**
 * The entries a piece of markdown uses, once per occurrence, as the page marks them: not
 * in a fence, not in a link's words, and in a code span only when a term is its whole text.
 */
export function termsInMarkdown(terms: Terms, text: string): number[] {
  const spans: number[] = []
  const prose = withoutFences(text)
    .replaceAll(CODE_SPAN, (span, ticks: string) => {
      const entry = terms.whole(span.slice(ticks.length, -ticks.length).trim())
      if (entry !== null) spans.push(entry)
      return blank(span)
    })
    .replaceAll(LINK, blank)
  return [...spans, ...terms.find(prose).map((h) => h.entry)]
}

/** A piece of a claim's prose that the page marks. */
export interface Prose {
  /** The claim whose page, or whose row, draws it. */
  readonly claim: string
  readonly text: string
  /** Context is words, drawn as written; everything else is markdown, or a title's code. */
  readonly plain: boolean
}

/**
 * Every piece of prose the page marks, by the claim it belongs to, in the record's order:
 * each claim's context, title, line, body and figure text, the header on the central
 * claim, a payload's `does` and outcome on the claim whose flow names it, and a guide's
 * sentence on each file on the concept that lists it.
 */
export function proseOf(record: Walkdown, payloads: Readonly<Record<string, Payload>>): Prose[] {
  const out: Prose[] = []
  const add = (claim: string, text: string, plain = false): void =>
    void out.push({ claim, text, plain })
  for (const { claim } of everyClaim(record)) {
    for (const part of claim.context ?? []) add(claim.id, part, true)
    add(claim.id, claim.title)
    if (claim === record) for (const { text } of markdownOfHeader(record)) add(claim.id, text)
    for (const { text } of markdownOf(claim)) add(claim.id, text)
    for (const text of payloadProse(flowOf(claim)?.flow, payloads)) add(claim.id, text)
  }
  // A guide's line on each file, drawn in the concept that lists it.
  for (const { concept, file } of guideFiles(record)) add(concept, file.says)
  return out
}

/** The `does` and outcome of each payload file a flow names, each file once. */
function payloadProse(
  flow: Flow | undefined,
  payloads: Readonly<Record<string, Payload>>,
): string[] {
  const named = new Set([flow?.payload, ...(flow?.lenses ?? []).map((l) => l.payload)])
  const out: string[] = []
  for (const file of named) {
    const payload = file === undefined ? undefined : payloads[file]
    if (payload === undefined) continue
    for (const stage of payload.stages) if (stage.does !== undefined) out.push(stage.does)
    if (payload.outcome !== undefined) out.push(payload.outcome)
  }
  return out
}

/** Each entry, and the claims whose prose uses it, in the record's order. */
export function usesOf(terms: Terms, prose: readonly Prose[]): string[][] {
  const uses: string[][] = []
  for (let i = 0; i < terms.count; i++) uses.push([])
  for (const p of prose) {
    const hits = p.plain ? terms.find(p.text).map((h) => h.entry) : termsInMarkdown(terms, p.text)
    for (const entry of hits) {
      const list = uses[entry]
      if (list !== undefined && !list.includes(p.claim)) list.push(p.claim)
    }
  }
  return uses
}
