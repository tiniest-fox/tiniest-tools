import fs from 'node:fs'
import { highlight, languageOf } from '@tiniestfox/kit/ui/highlight'
import { spansOf } from '@tiniestfox/kit/ui/syntax'
import type { HighlightedFile, SyntaxRun } from '../experiment/model.ts'
import { linesOf } from '../experiment/method.ts'

/*
 * A file of the take as lines of runs, each run with its syntax hue, worked out here rather
 * than in the page so the page carries no grammars. The highlighter is the kit's; its runs are
 * turned into `{text, hue}` here, so the page draws what it is sent. A file in a language shiki
 * does not know, a CSV for one, is lines of plain ink.
 */

/** The most of a file the page is sent: its start, which is where its shape is. */
const HEAD = 1 << 20

/** Lines of a file of the take as runs, in the language its name says; plain ink otherwise. */
export function syntaxOf(rel: string, lines: readonly string[]): SyntaxRun[][] {
  const lang = languageOf(rel)
  const runs = lang === null ? null : highlight(lines.join('\n'), lang)
  return lines.map((text, i) =>
    text === '' ? [] : spansOf(text, runs?.[i]).map((s) => ({ text: s.text, hue: s.hue })),
  )
}

/** A text file's lines as runs, its start only when it is large. */
export function highlightedOf(file: string, rel: string): HighlightedFile {
  const size = fs.statSync(file).size
  if (size <= HEAD) {
    return { path: rel, lines: syntaxOf(rel, linesOf(fs.readFileSync(file, 'utf8'))), cut: null }
  }
  const fd = fs.openSync(file, 'r')
  try {
    const buf = Buffer.alloc(HEAD)
    fs.readSync(fd, buf, 0, HEAD, 0)
    // The last line is only part of one, so it is left off with the rest.
    const lines = linesOf(buf.toString('utf8')).slice(0, -1)
    return { path: rel, lines: syntaxOf(rel, lines), cut: size - HEAD }
  } finally {
    fs.closeSync(fd)
  }
}
