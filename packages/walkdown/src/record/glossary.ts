import { blank, CODE_SPAN, markdownOf, markdownOfHeader, withoutFences } from './refs.ts'
import type { Flow, Payload, Walkdown } from './schema.ts'
import { everyClaim, flowOf } from './walk.ts'

/*
 * The record's terms, and where its prose uses them. A term matches its own words and the
 * aliases its author lists, in any case and as a whole word, never a looser form: common
 * words such as "key" are marked only where an author has claimed them. Where two words
 * could match at one place, the longer wins, so "storage key" is one mark and not "key".
 *
 * `check` warns about a term nothing uses, the view lists where each is used, and the page
 * marks each occurrence, all through this one matcher so the three agree. Zod stays out:
 * the page imports it.
 */

/** The record's terms, beside the root `index.md`. */
export const GLOSSARY_FILE = 'glossary.yaml'

/** One occurrence of a term in a text. */
export interface TermHit {
  readonly index: number
  readonly length: number
  /** The entry's place in the glossary. */
  readonly entry: number
}

/** What a matcher needs of an entry: its words. The view's terms and the schema's both have them. */
interface Worded {
  readonly term: string
  readonly aliases?: readonly string[] | undefined
}

export interface Terms {
  /** How many entries there are. */
  readonly count: number
  /** Every term in plain text, in order, none overlapping. */
  find(text: string): TermHit[]
  /** The entry whose word is the whole of `text`: an inline code span a term names. */
  whole(text: string): number | null
}

// A letter, digit or `_` either side would make a match part of a longer word.
const WORD = String.raw`[\p{L}\p{N}_]`
const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// A term of two words still matches across a line break in the prose.
const key = (s: string): string => s.toLowerCase().replace(/\s+/g, ' ').trim()

/** Every word an entry claims: its term, then its aliases. */
export const wordsOf = (e: Worded): string[] => [e.term, ...(e.aliases ?? [])]

export function termsOf(entries: readonly Worded[]): Terms {
  const words = entries
    .flatMap((e, entry) => wordsOf(e).map((word) => ({ word, entry })))
    .toSorted((a, b) => b.word.length - a.word.length)
  const byWord = new Map<string, number>()
  // A word two entries claim is refused by `check`; unchecked, the first entry keeps it.
  for (const { word, entry } of words.toReversed()) byWord.set(key(word), entry)
  const pattern = words.map(({ word }) => escape(word.trim()).replace(/\s+/g, String.raw`\s+`))
  const re =
    pattern.length === 0
      ? null
      : new RegExp(`(?<!${WORD})(?:${pattern.join('|')})(?!${WORD})`, 'giu')
  return {
    count: entries.length,
    find(text) {
      if (re === null) return []
      return [...text.matchAll(re)].flatMap((m) => {
        const entry = byWord.get(key(m[0]))
        return entry === undefined ? [] : [{ index: m.index, length: m[0].length, entry }]
      })
    },
    whole: (text) => byWord.get(key(text)) ?? null,
  }
}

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
 * claim, and a payload's `does` and outcome on the claim whose flow names it.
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
