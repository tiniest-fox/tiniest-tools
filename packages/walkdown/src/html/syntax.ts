import { createRequire } from 'node:module'
import path from 'node:path'
import type { HighlighterCore, LanguageRegistration } from '@shikijs/core'
import { createHighlighterCoreSync } from '@shikijs/core'
import { createJavaScriptRegexEngine } from '@shikijs/engine-javascript'
import { languageAliasNames, languageNames } from '@shikijs/langs'
import githubLight from '@shikijs/themes/github-light-default'
import type { Hunk } from '../git/resolve.ts'
import type { Syntax } from '../record/embed.ts'
import { textKey } from '../record/embed.ts'
import type { Walkdown } from '../record/schema.ts'
import { linesOf } from '../record/texts.ts'
import { everyClaim } from '../record/walk.ts'
import { SYNTAX_HUES } from '../record/vocabulary.ts'

/*
 * Syntax colour for the hunks a page embeds, worked out here when the page is built, not in
 * the browser. Shiki's grammars for the languages #4864 alone touches are 2 MB of script
 * minified, and every page would carry them whatever its code was written in; done here, a
 * page carries only a class per run of each line it draws, and any language shiki knows
 * costs it nothing more. The page colours the classes from the theme's tokens, so light,
 * dark and whatever the theme says next need no rebuild.
 *
 * The scopes are GitHub Light's (`github-light-default`), read back from the colour it gives
 * each run: that colour is only a name for the hue here, never drawn.
 */

/** GitHub Light's hue for each of the page's syntax classes. Anything else is plain ink. */
const HUE_OF: Readonly<Record<string, (typeof SYNTAX_HUES)[number]>> = {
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

/**
 * The grammar a file is written in, by its extension or, for `Dockerfile` and the like, its
 * name. Null when shiki has none, and the file draws plain.
 */
function languageOf(file: string): string | null {
  const base = path.basename(file).toLowerCase()
  const ext = path.extname(base).slice(1)
  if (ext !== '' && KNOWN.has(ext)) return ext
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
const loaded = new Map<string, string | null>()

/*
 * Synchronous, so `build` stays so: the JavaScript engine needs no WebAssembly, and a
 * grammar is `require`d, which Node does for ES modules from 22.12. A grammar is loaded the
 * first time a file needs it and kept for the process.
 */
function load(lang: string): string | null {
  const known = loaded.get(lang)
  if (known !== undefined) return known
  highlighter ??= createHighlighterCoreSync({
    themes: [githubLight],
    langs: [],
    // Forgiving: a grammar pattern the engine cannot translate is skipped, not fatal.
    engine: createJavaScriptRegexEngine({ forgiving: true }),
  })
  const mod: unknown = require(`@shikijs/langs/${lang}`)
  if (!isGrammars(mod)) throw new Error(`walkdown: @shikijs/langs/${lang} is not a grammar`)
  highlighter.loadLanguageSync(mod.default)
  // The file's own grammar is the one named for the alias; the rest are what it embeds.
  const own = mod.default.find((l) => l.name === lang || (l.aliases ?? []).includes(lang))
  const name = own?.name ?? mod.default.at(-1)?.name ?? null
  loaded.set(lang, name)
  return name
}

/** `[length, hue, …]` over a line's runs, a hue as its place in `SYNTAX_HUES` from 1. */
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
    // Two runs of one hue in a row are one run.
    if (out.at(-1) === n) out[out.length - 2] = (out.at(-2) ?? 0) + t.content.length
    else out.push(t.content.length, n)
  }
  return out
}

/**
 * Each line's runs, in the hunk's order. Each side is highlighted whole, the lines before
 * the change and after it, so a string or comment open across lines stays one: a context
 * line takes the new side's runs, a removed line the old side's.
 */
function hunkSyntax(h: Hunk, lang: string): (readonly number[])[] {
  const side = (drop: string) => {
    const lines = h.lines.filter((l) => !l.startsWith(drop))
    const tokens =
      highlighter?.codeToTokensBase(lines.map((l) => l.slice(1)).join('\n'), {
        lang,
        theme: THEME,
      }) ?? []
    return tokens.map(runsOf)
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
    const ext = languageOf(h.file)
    const lang = ext === null ? null : load(ext)
    if (lang !== null) out[h.id] = hunkSyntax(h, lang)
  }
  return out
}

/** A whole text's runs, line by line, so a string open across lines stays one. */
function textRuns(text: string, lang: string): (readonly number[])[] {
  const tokens =
    highlighter?.codeToTokensBase(linesOf(text).join('\n'), { lang, theme: THEME }) ?? []
  return tokens.map(runsOf)
}

/**
 * The runs of every quoted text a record gives a `lang`, by `textKey`: an excerpt's text or
 * its before and after, a before-after's sides, a case block's text. Each side of a pair is
 * coloured whole, as a hunk's sides are; the page picks a diff row's runs from its side.
 * `check` has refused a language shiki does not know.
 */
export function textSyntaxOf(record: Walkdown): Syntax {
  const out: Record<string, readonly (readonly number[])[]> = {}
  const add = (key: string, text: string | undefined, named: string | undefined): void => {
    const lang = named === undefined || text === undefined || !KNOWN.has(named) ? null : load(named)
    if (lang !== null && text !== undefined) out[key] = textRuns(text, lang)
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
    }
  }
  return out
}
