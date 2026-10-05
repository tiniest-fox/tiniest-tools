import { createRequire } from 'node:module'
import path from 'node:path'
import type { HighlighterCore, LanguageRegistration } from '@shikijs/core'
import { createHighlighterCoreSync } from '@shikijs/core'
import { createJavaScriptRegexEngine } from '@shikijs/engine-javascript'
import { languageAliasNames, languageNames } from '@shikijs/langs'
import githubLight from '@shikijs/themes/github-light-default'
import { PSEUDO, pseudoRuns } from './pseudo.ts'
import { SYNTAX_HUES, type Runs, type SyntaxHue } from './syntax.ts'

/*
 * Syntax colour worked out on the server, never in the browser. Shiki's grammars for the
 * languages one walkdown record touched were 2 MB of script minified, and every page would
 * carry them whatever its code was written in; done here, a page carries only the runs of
 * each line it draws (`syntax.ts`), and any language shiki knows costs it nothing more. The
 * page colours the runs from the theme's tokens, so light, dark and whatever the theme says
 * next need no rehighlighting.
 *
 * The scopes are GitHub Light's (`github-light-default`), read back from the colour it gives
 * each run: that colour is only a name for the hue here, never drawn.
 *
 * Node only, unlike the rest of `ui/`: a browser has no `require`. A tool that highlights
 * depends on the shiki packages itself, from the workspace catalog, because a published tool
 * carries this file compiled in its own `dist/kit/` and the grammars are `require`d from
 * there.
 */

/** GitHub Light's hue for each syntax hue. Anything else is plain ink. */
const HUE_OF: Readonly<Record<string, SyntaxHue>> = {
  '#cf222e': 'keyword',
  '#0a3069': 'string',
  '#0550ae': 'constant',
  '#116329': 'tag',
  '#953800': 'name',
  '#8250df': 'call',
  '#6e7781': 'comment',
}

const THEME = 'github-light-default'
const require = createRequire(import.meta.url)
const KNOWN = new Set<string>([...languageNames, ...languageAliasNames])

/** Whether shiki has a grammar by this name or alias, or it names pseudo-code (`pseudo.ts`). */
export const isLanguage = (name: string): boolean => name === PSEUDO || KNOWN.has(name)

/**
 * The grammar a file is written in, by its extension or, for `Dockerfile` and the like, its
 * name. Null when shiki has none, and the file draws plain.
 */
export function languageOf(file: string): string | null {
  const base = path.basename(file).toLowerCase()
  const ext = path.extname(base).slice(1)
  if (ext !== '' && isLanguage(ext)) return ext
  return KNOWN.has(base) ? base : null
}

/** What `@shikijs/langs/<name>` exports: the grammar and those it embeds. */
const isGrammars = (v: unknown): v is { default: LanguageRegistration[] } =>
  typeof v === 'object' &&
  v !== null &&
  'default' in v &&
  Array.isArray(v.default) &&
  v.default.every((l: unknown) => typeof l === 'object' && l !== null && 'name' in l)

let highlighter: HighlighterCore | null = null
const loaded = new Map<string, string>()

/*
 * Synchronous, so a caller that builds a page stays so: the JavaScript engine needs no
 * WebAssembly, and a grammar is `require`d, which Node does for ES modules from 22.12. A
 * grammar is loaded the first time a text needs it and kept for the process.
 */
function load(lang: string): { hl: HighlighterCore; name: string } | null {
  if (!KNOWN.has(lang)) return null
  highlighter ??= createHighlighterCoreSync({
    themes: [githubLight],
    langs: [],
    // Forgiving: a grammar pattern the engine cannot translate is skipped, not fatal.
    engine: createJavaScriptRegexEngine({ forgiving: true }),
  })
  const known = loaded.get(lang)
  if (known !== undefined) return { hl: highlighter, name: known }
  const mod: unknown = require(`@shikijs/langs/${lang}`)
  if (!isGrammars(mod)) throw new Error(`kit: @shikijs/langs/${lang} is not a grammar`)
  highlighter.loadLanguageSync(mod.default)
  // The text's own grammar is the one named for the alias; the rest are what it embeds.
  const own = mod.default.find((l) => l.name === lang || (l.aliases ?? []).includes(lang))
  const name = own?.name ?? mod.default.at(-1)?.name ?? lang
  loaded.set(lang, name)
  return { hl: highlighter, name }
}

/** A line's tokens as runs. Two runs of one hue in a row are one run. */
function runsOf(tokens: readonly { content: string; color?: string }[]): number[] {
  const out: number[] = []
  let plain = 0
  for (const t of tokens) {
    const hue = HUE_OF[(t.color ?? '').toLowerCase()]
    if (hue === undefined) {
      plain += t.content.length
      continue
    }
    if (plain > 0) out.push(plain, 0)
    plain = 0
    const n = SYNTAX_HUES.indexOf(hue) + 1
    if (out.at(-1) === n) out[out.length - 2] = (out.at(-2) ?? 0) + t.content.length
    else out.push(t.content.length, n)
  }
  return out
}

/**
 * The runs of each line of `text`, split on `\n`, in the grammar `lang` names (a shiki name
 * or alias, as `languageOf` gives one, or `pseudo`). The text is highlighted whole, so a
 * string or comment open across lines stays one. Null when shiki has no such grammar.
 */
export function highlight(text: string, lang: string): Runs[] | null {
  if (lang === PSEUDO) return pseudoRuns(text)
  const got = load(lang)
  if (got === null) return null
  const lines = got.hl.codeToTokensBase(text, { lang: got.name, theme: THEME })
  // Shiki gives a line per `\n`-separated line; pad in case a grammar drops a trailing empty one.
  const want = text.split('\n').length
  const out = lines.map(runsOf)
  while (out.length < want) out.push([])
  return out
}
