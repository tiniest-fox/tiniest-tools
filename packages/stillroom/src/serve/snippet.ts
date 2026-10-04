import hljs from 'highlight.js/lib/core'
import bash from 'highlight.js/lib/languages/bash'
import css from 'highlight.js/lib/languages/css'
import javascript from 'highlight.js/lib/languages/javascript'
import python from 'highlight.js/lib/languages/python'
import sql from 'highlight.js/lib/languages/sql'
import typescript from 'highlight.js/lib/languages/typescript'
import xml from 'highlight.js/lib/languages/xml'
import yaml from 'highlight.js/lib/languages/yaml'
import { highlight } from '@tiniestfox/kit/ui/highlight'
import { spansOf } from '@tiniestfox/kit/ui/syntax'
import type { Snippet } from '../experiment/model.ts'

/*
 * A value from an opened row, coloured when it is code. Shiki colours only a language it is
 * told, so highlight.js guesses it, among the languages a cell plausibly holds, and shiki
 * then colours it as Method colours a file, so a snippet and a file share their hues. JSON
 * is known by parsing rather than guessed. Markdown is left off the list: prose with an
 * asterisk in it is still prose, and a guess that boxes prose as code is worse than none.
 */

/** highlight.js's name for each language it may guess, and shiki's for the same. */
const LANGUAGES = {
  javascript: { grammar: javascript, shiki: 'javascript' },
  typescript: { grammar: typescript, shiki: 'typescript' },
  python: { grammar: python, shiki: 'python' },
  sql: { grammar: sql, shiki: 'sql' },
  bash: { grammar: bash, shiki: 'bash' },
  yaml: { grammar: yaml, shiki: 'yaml' },
  xml: { grammar: xml, shiki: 'html' },
  css: { grammar: css, shiki: 'css' },
} as const

for (const [name, l] of Object.entries(LANGUAGES)) hljs.registerLanguage(name, l.grammar)

/**
 * How sure highlight.js must be before a value is code. Its relevance counts the keywords
 * and shapes it matched; a one-line snippet scores 4 or 5, so the bar is low, and prose is
 * kept out by its shape instead (`proseLike`), because a sentence with "select from" in it
 * scores higher than a line of TypeScript.
 */
const SURE = 4

/**
 * Whether the text reads as sentences: it ends as one does, and nearly all of it is words.
 * Code ends in a bracket, a semicolon or a name, and spends far more of itself on symbols.
 */
function proseLike(text: string): boolean {
  const t = text.trim()
  if (!/[.!?]["'’)]?$/.test(t)) return false
  const words = t.match(/[\p{L}\s,'’-]/gu)?.length ?? 0
  return words / t.length > 0.85
}

const shikiOf = (name: string | undefined): string | null =>
  Object.entries(LANGUAGES).find(([n]) => n === name)?.[1].shiki ?? null

/** The language a value is in, or `null` for prose. */
function languageOfValue(text: string): string | null {
  try {
    const value: unknown = JSON.parse(text)
    if (typeof value === 'object' && value !== null) return 'json'
  } catch {
    // Not JSON: guessed below.
  }
  if (proseLike(text)) return null
  const guess = hljs.highlightAuto(text, Object.keys(LANGUAGES))
  return guess.relevance >= SURE ? shikiOf(guess.language) : null
}

export function snippetOf(text: string): Snippet {
  const lang = languageOfValue(text)
  if (lang === null) return { lang: null, lines: [] }
  const lines = text.split('\n')
  const runs = highlight(text, lang)
  return {
    lang,
    lines: lines.map((line, i) =>
      line === '' ? [] : spansOf(line, runs?.[i]).map((s) => ({ text: s.text, hue: s.hue })),
    ),
  }
}
