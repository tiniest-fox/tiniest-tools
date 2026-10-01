/*
 * A glossary's matcher: which words are terms, and where a text uses them. A term matches
 * its own words and the aliases its author lists, in any case and as a whole word, never a
 * looser form: common words such as "key" are marked only where an author has claimed them.
 * Where two words could match at one place, the longer wins, so "storage key" is one mark
 * and not "key".
 *
 * Shared because more than one tool marks a glossary's terms in prose, and a tool must not
 * import another tool. Plain text only: what counts as prose in a tool's format — a fence, a
 * link's words, a code span — is the tool's to skip before it asks. No Node and no DOM, so a
 * page and a command run the same matcher and agree.
 */

/** One occurrence of a term in a text. */
export interface TermHit {
  readonly index: number
  readonly length: number
  /** The entry's place in the glossary. */
  readonly entry: number
}

/** What a matcher needs of an entry: its words. */
export interface Worded {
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
  // A word two entries claim is a tool's `check` to refuse; unchecked, the first entry keeps it.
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
