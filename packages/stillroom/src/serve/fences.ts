import { fenceSyntax } from '@tiniestfox/kit/ui/fence-syntax'
import type { FenceRuns } from '@tiniestfox/kit/ui/syntax'

/*
 * The colour of every code fence the page draws in prose, worked out here because the page
 * carries no grammar. The page finds a fence's runs by its language and text (the kit's
 * `fenceRunsOf`), so what it is sent is one table, not a place for each fence.
 *
 * The table is built over every string the page is sent rather than over a list of the
 * fields that hold markdown: an aim, a note, a verdict, a glossary entry, a card's text, and
 * whichever the format adds next. A list would go quietly stale the day a field was added,
 * leaving that field's fences plain, while a string with no fence in it costs a substring
 * search and nothing more (`fenceSyntax` parses only text that has one).
 */

/** Every string in a value of plain objects and arrays, in no promised order. */
function stringsIn(v: unknown, out: string[]): string[] {
  if (typeof v === 'string') out.push(v)
  else if (Array.isArray(v)) for (const x of v) stringsIn(x, out)
  else if (typeof v === 'object' && v !== null) for (const x of Object.values(v)) stringsIn(x, out)
  return out
}

/** The runs of every fence in the strings these values hold. */
export function fencesOf(...values: readonly unknown[]): FenceRuns {
  return fenceSyntax(stringsIn(values, []))
}
