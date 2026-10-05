import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import { unified } from 'unified'
import { highlight } from './highlight.ts'
import { fenceKey, type FenceRuns, type Runs } from './syntax.ts'

/*
 * Syntax colour for the code fences in a page's markdown, worked out on the server as a
 * file's is (`highlight.ts`), so the page draws them in colour and carries no grammar. The
 * page finds a fence's runs by its language and text (`fenceRunsOf` in `syntax.ts`), which
 * needs nothing threaded through the renderer to say where in the text a block sat.
 *
 * The fences are found by the parser the page draws with, remark with GitHub's extensions,
 * as react-markdown runs it, so the two sides agree on what is a fence. `fences.ts` would
 * not do: it takes an indented fence, or one in a list item, as prose on purpose, and the
 * page still draws those as code.
 *
 * Node only, like `highlight.ts`. A tool that calls this depends on `unified`, `remark-parse`
 * and `remark-gfm` itself, from the workspace catalog, for the reason it depends on shiki.
 */

const parser = unified().use(remarkParse).use(remarkGfm)

interface Fence {
  readonly lang: string
  readonly value: string
}

/** Every fence with a language in a markdown tree, in document order. */
function fencesIn(node: unknown, out: Fence[]): Fence[] {
  if (typeof node !== 'object' || node === null) return out
  if ('type' in node && node.type === 'code') {
    const lang = 'lang' in node && typeof node.lang === 'string' ? node.lang : ''
    const value = 'value' in node && typeof node.value === 'string' ? node.value : ''
    if (lang !== '') out.push({ lang, value })
  }
  if ('children' in node && Array.isArray(node.children))
    for (const child of node.children) fencesIn(child, out)
  return out
}

/**
 * The runs of every fence in `texts` whose language the highlighter knows, by `fenceKey`.
 * One table for a whole page: the same fence in two places is one entry.
 */
export function fenceSyntax(texts: Iterable<string>): FenceRuns {
  const out: Record<string, readonly Runs[]> = {}
  for (const text of texts) {
    if (!text.includes('```') && !text.includes('~~~')) continue
    for (const { lang, value } of fencesIn(parser.parse(text), [])) {
      const key = fenceKey(lang, value)
      if (key in out) continue
      const runs = highlight(value, lang)
      if (runs !== null) out[key] = runs
    }
  }
  return out
}
