// # The convention's warnings
//
// Where a file breaks the comment convention, as warnings only: longhand is a forgiving
// reader, and the person wants a rule an agent follows rather than a lint that fails. Each
// warning says what the reader will do instead, since every break still draws.

import type { Warning } from './convention.ts'
import { readerOf, readWithWarnings } from './file.ts'

/** `// #region`, the marker the convention does not use. */
const REGION_MARKER = /^\s*(\/\/|\/\*)\s*#(end)?region\b/

/**
 * A file's warnings, in line order. Only TypeScript and CSS are read by the convention, so
 * any other file has none.
 */
export function checkFile(file: string, text: string): Warning[] {
  const reader = readerOf(file)
  if (reader !== 'ts' && reader !== 'css') return []
  const { doc, warnings } = readWithWarnings(file, text)
  const out = [...warnings]
  text.split('\n').forEach((line, i) => {
    if (REGION_MARKER.test(line))
      out.push({
        line: i + 1,
        message: 'a `#region` marker; the convention writes a region as `## Heading`',
      })
  })
  if (doc.kind !== 'convention') return out.toSorted((a, b) => a.line - b.line)
  if (doc.title === null)
    out.push({ line: 1, message: 'no `#` title, so the file is headed by its name' })
  for (const p of doc.parts)
    if (p.t === 'section' && p.head === null)
      out.push({
        line: p.span.from,
        message: `${p.name} has no doc comment, so its section is headed by its name`,
      })
  return out.toSorted((a, b) => a.line - b.line)
}
