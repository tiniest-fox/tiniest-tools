import fs from 'node:fs'
import type { HighlightedFile, SyntaxRun } from '../experiment/model.ts'
import { linesOf } from '../experiment/method.ts'

/*
 * A file of the take as lines of runs, each run with its syntax hue, worked out here rather
 * than in the page so the page carries no grammars. The highlighter is the kit's, which turns
 * a file's text into this shape; until it is wired in, each line is one run of plain ink, so
 * the route answers in its final shape and the page draws it uncoloured.
 */

/** The most of a file the page is sent: its start, which is where its shape is. */
const HEAD = 1 << 20

const plain = (lines: readonly string[]): SyntaxRun[][] =>
  lines.map((text) => (text === '' ? [] : [{ text, hue: null }]))

/** A text file's lines as runs, its start only when it is large. */
export function highlightedOf(file: string, rel: string): HighlightedFile {
  const size = fs.statSync(file).size
  if (size <= HEAD) {
    return { path: rel, lines: plain(linesOf(fs.readFileSync(file, 'utf8'))), cut: null }
  }
  const fd = fs.openSync(file, 'r')
  try {
    const buf = Buffer.alloc(HEAD)
    fs.readSync(fd, buf, 0, HEAD, 0)
    // The last line is only part of one, so it is left off with the rest.
    const lines = linesOf(buf.toString('utf8')).slice(0, -1)
    return { path: rel, lines: plain(lines), cut: size - HEAD }
  } finally {
    fs.closeSync(fd)
  }
}
