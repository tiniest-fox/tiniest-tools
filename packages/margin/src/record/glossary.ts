import { termsOf, wordsOf, type Terms } from '@tiniestfox/kit/glossary'
import type { MarginRecord, Term } from './model.ts'
import { error, type Problem } from './problems.ts'

/*
 * Where the record's prose uses its terms. Which words are terms is the kit's matcher
 * (`@tiniestfox/kit/glossary`); what counts as prose is margin's, and is here. The marked
 * prose is the record's own — the introduction, each group's text, each file's reason, the
 * notes and the concerns — and within it, not a fence, not a link's words, and a code span
 * only when a term is its whole text. The page skips the same things in the tree
 * react-markdown hands it (`page/terms.tsx`), so `check` never warns about a term the page
 * marks. Titles and the pull request's description are never marked: check never fetches the
 * description, and the page and check agree only by leaving it out.
 */

const FENCE = /^ {0,3}(`{3,}|~{3,})/
/** An inline code span, its backticks and all. */
const CODE_SPAN = /(?<!`)(`+)(?!`)[\s\S]*?[^`]\1(?!`)/g
/** A link or an image, whose words the page draws unmarked. */
const LINK = /!?\[([^\]\n]*)\]\([^)\n]*\)/g

// Blanked to spaces, not removed, so words either side never join into one.
const blank = (s: string): string => s.replaceAll(/[^\n]/g, ' ')

/** Markdown with every fenced block's lines blanked. */
function withoutFences(text: string): string {
  let open: string | null = null
  return text
    .split('\n')
    .map((line) => {
      const marker = FENCE.exec(line)?.[1]
      if (open === null) {
        if (marker === undefined) return line
        open = marker
        return blank(line)
      }
      if (marker !== undefined && marker[0] === open[0] && marker.length >= open.length) open = null
      return blank(line)
    })
    .join('\n')
}

/** The entries a piece of markdown uses, once per occurrence, as the page marks them. */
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

/** The record's terms as the matcher reads them. */
export const termsOfRecord = (record: MarginRecord): Terms => termsOf(record.glossary)

/** Each entry with the groups whose prose uses it, and whether the introduction does. */
export function usesOf(record: MarginRecord): Term[] {
  const terms = termsOfRecord(record)
  const groups = record.glossary.map((): string[] => [])
  const intro = new Set(termsInMarkdown(terms, record.text))
  for (const g of record.groups) {
    const texts = [
      g.text,
      ...g.pieces.map((p) => p.reason),
      ...g.notes.map((n) => n.text),
      ...g.concerns.map((c) => c.text),
    ]
    for (const entry of texts.flatMap((t) => termsInMarkdown(terms, t))) {
      const list = groups[entry]
      if (list !== undefined && !list.includes(g.id)) list.push(g.id)
    }
  }
  return record.glossary.map((e, i) => ({
    term: e.term,
    aliases: e.aliases,
    definition: e.definition,
    groups: groups[i] ?? [],
    introduction: intro.has(i),
  }))
}

// The matcher's own sense of one word: any case, runs of space as one.
const key = (s: string): string => s.toLowerCase().replace(/\s+/g, ' ').trim()

/**
 * A word may belong to one entry, or a mark would not know which definition to show: the
 * second claim is an error, so `push` refuses it. A term nothing marks is either misspelt or
 * not needed, but costs nothing to draw, so it is a warning. Both sit in `glossary.yaml`.
 */
export function glossaryProblems(record: MarginRecord): Problem[] {
  const problems: Problem[] = []
  const owner = new Map<string, number>()
  for (const [i, entry] of record.glossary.entries()) {
    for (const [k, word] of wordsOf(entry).entries()) {
      const other = owner.get(key(word))
      if (other === undefined) owner.set(key(word), i)
      else if (other !== i) {
        const first = record.glossary[other]?.term ?? ''
        problems.push(
          error(entry.at[k] ?? null, `"${word}" is already claimed by the term "${first}"`),
        )
      }
    }
  }
  for (const [i, use] of usesOf(record).entries()) {
    if (use.introduction || use.groups.length > 0) continue
    problems.push({
      level: 'warning',
      at: record.glossary[i]?.at[0] ?? null,
      message: `"${use.term}" is never used in the record's prose: correct its words or aliases, or take it out`,
    })
  }
  return problems
}
