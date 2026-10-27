// # A file, read by its name
//
// A file to a document, by its name. TypeScript and CSS are read by the comment convention,
// markdown is drawn as a page, and everything else, JSON among it, as numbered, coloured
// lines. A TypeScript or CSS file that does not parse is drawn as lines too, and `check`
// says so.

import path from 'node:path'
import { fenceSyntax } from '@tiniestfox/kit/ui/fence-syntax'
import { highlight, languageOf } from '@tiniestfox/kit/ui/highlight'
import type { Runs } from '@tiniestfox/kit/ui/syntax'
import type { Warning } from './convention.ts'
import { readCss } from './css.ts'
import type { Doc, Line } from './model.ts'
import { readTs, tsLang } from './ts.ts'

/** How a file is read, by its extension. */
export function readerOf(file: string): 'ts' | 'css' | 'markdown' | 'code' {
  const ext = path.extname(file).toLowerCase()
  if (['.ts', '.tsx', '.mts', '.cts'].includes(ext)) return 'ts'
  if (ext === '.css') return 'css'
  if (ext === '.md' || ext === '.markdown') return 'markdown'
  return 'code'
}

/** The colour of each line, in the grammar the file's name says; null draws it in ink. */
export function colourOf(file: string, text: string): Runs[] | null {
  const reader = readerOf(file)
  const lang = reader === 'ts' ? tsLang(file) : languageOf(file)
  return lang === null ? null : highlight(text, lang)
}

/** A file as numbered lines. */
export function linesOf(text: string, runs: readonly Runs[] | null): Line[] {
  return text.split('\n').map((t, i) => ({ n: i + 1, text: t, runs: runs?.[i] ?? null }))
}

/** A markdown file's title: its first `#` heading outside a fence. */
function markdownTitle(md: string): string | null {
  let fence = false
  for (const line of md.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence
    const h = fence ? null : /^#\s+(.+?)\s*#*\s*$/.exec(line)
    if (h?.[1] !== undefined) return h[1]
  }
  return null
}

/** The colour of the fences in a document's prose. */
function withFences(doc: Doc): Doc {
  if (doc.kind !== 'convention') return doc
  const texts = doc.parts.flatMap((p) =>
    p.t === 'prose'
      ? [p.md]
      : p.t === 'region'
        ? [p.intro]
        : p.t === 'section'
          ? [p.doc, ...p.code.notes.map((n) => n.md)]
          : p.code.notes.map((n) => n.md),
  )
  return { ...doc, fences: fenceSyntax(texts) }
}

/** A file as a document, and where it breaks the convention. */
export function readWithWarnings(file: string, text: string): { doc: Doc; warnings: Warning[] } {
  const reader = readerOf(file)
  if (reader === 'markdown')
    return {
      doc: {
        kind: 'markdown',
        path: file,
        title: markdownTitle(text),
        md: text,
        fences: fenceSyntax([text]),
      },
      warnings: [],
    }
  const runs = colourOf(file, text)
  const plain: Doc = { kind: 'code', path: file, title: null, lines: linesOf(text, runs) }
  if (reader === 'code') return { doc: plain, warnings: [] }
  const read = reader === 'ts' ? readTs(file, text, runs) : readCss(file, text, runs)
  if (read === null)
    return {
      doc: plain,
      warnings: [{ line: 1, message: 'does not parse, so it is drawn as plain code' }],
    }
  return { doc: withFences(read.doc), warnings: [...read.warnings] }
}

/** A file as a document. */
export function readFile(file: string, text: string): Doc {
  return readWithWarnings(file, text).doc
}
