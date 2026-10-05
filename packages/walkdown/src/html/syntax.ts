import { fenceSyntax } from '@tiniestfox/kit/ui/fence-syntax'
import { highlight, isLanguage, languageOf } from '@tiniestfox/kit/ui/highlight'
import type { FenceRuns, Runs } from '@tiniestfox/kit/ui/syntax'
import type { Hunk } from '../git/resolve.ts'
import type { Syntax } from '../record/embed.ts'
import { textKey } from '../record/embed.ts'
import { proseOf } from '../record/glossary.ts'
import type { Payload, Walkdown } from '../record/schema.ts'
import { linesOf } from '../record/texts.ts'
import { everyClaim } from '../record/walk.ts'

/*
 * Syntax colour for the hunks and quoted texts a page embeds, worked out here when the page
 * is built, not in the browser: the kit's highlighter (`@tiniestfox/kit/ui/highlight`) runs
 * shiki, so a page carries only the runs of each line it draws, never a grammar. What is
 * walkdown's own is which texts a record colours and how a hunk's two sides are read.
 */

/**
 * Each line's runs, in the hunk's order. Each side is highlighted whole, the lines before
 * the change and after it, so a string or comment open across lines stays one: a context
 * line takes the new side's runs, a removed line the old side's.
 */
function hunkSyntax(h: Hunk, lang: string): Runs[] {
  const side = (drop: string) => {
    const lines = h.lines.filter((l) => !l.startsWith(drop))
    return highlight(lines.map((l) => l.slice(1)).join('\n'), lang) ?? []
  }
  const now = side('-')
  const was = side('+')
  let n = 0
  let o = 0
  return h.lines.map((l) => {
    if (l.startsWith('-')) return was[o++] ?? []
    if (!l.startsWith('+')) o += 1
    return now[n++] ?? []
  })
}

/** The runs of every hunk whose file shiki has a grammar for, by hunk id. */
export function syntaxOf(hunks: readonly Hunk[]): Syntax {
  const out: Record<string, readonly (readonly number[])[]> = {}
  for (const h of hunks) {
    const lang = languageOf(h.file)
    if (lang !== null) out[h.id] = hunkSyntax(h, lang)
  }
  return out
}

/**
 * The runs of every quoted text a record gives a `lang`, by `textKey`: an excerpt's text or
 * its before and after, a before-after's sides, a case block's text, and a sketch's text, which
 * is pseudo-code whatever notation it was written in. Each side of a pair is coloured whole,
 * as a hunk's sides are; the page picks a diff row's runs from its side. `check` has refused a
 * language shiki does not know.
 */
export function textSyntaxOf(record: Walkdown): Syntax {
  const out: Record<string, readonly (readonly number[])[]> = {}
  const add = (key: string, text: string | undefined, named: string | undefined): void => {
    if (named === undefined || text === undefined || !isLanguage(named)) return
    // A whole text at once, line by line, so a string open across lines stays one.
    const runs = highlight(linesOf(text).join('\n'), named)
    if (runs !== null) out[key] = runs
  }
  for (const { claim } of everyClaim(record)) {
    for (const [b, block] of (claim.body ?? []).entries()) {
      if (typeof block === 'string') continue
      const key = (part: string) => textKey(claim.id, b, part)
      if (block.type === 'excerpt') {
        add(key('text'), block.text, block.lang)
        add(key('before'), block.before, block.lang)
        add(key('after'), block.after, block.lang)
      }
      if (block.type === 'before-after') {
        add(key('before'), block.before.text, block.lang)
        add(key('after'), block.after.text, block.lang)
      }
      if (block.type === 'cases') {
        block.cases.forEach((c, i) =>
          c.blocks.forEach((t, k) => add(key(`cases.${i}.${k}`), t.text, t.lang)),
        )
      }
      // A sketch written to the textbook convention before the notation still draws: the
      // tokenizer finds less in it, and nothing in it is refused.
      if (block.type === 'sketch') add(key('text'), block.text, 'pseudo')
    }
  }
  return out
}

/**
 * The runs of every fence in the record's markdown, by `fenceKey`: a claim's line and body,
 * a figure's captions and cells, the header, a payload's prose. The page finds a fence's
 * colour from its language and text as react-markdown hands them over.
 */
export function fenceSyntaxOf(
  record: Walkdown,
  payloads: Readonly<Record<string, Payload>>,
): FenceRuns {
  return fenceSyntax(
    proseOf(record, payloads)
      .filter((p) => !p.plain)
      .map((p) => p.text),
  )
}
