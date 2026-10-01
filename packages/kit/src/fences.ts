/*
 * A markdown body, split into prose and figure fences. A figure is a fenced block opened at
 * the very start of its line with `yaml` and a second word, ```` ```yaml flow ````; everything
 * else, other fences included, is prose. Fences are followed as CommonMark does, so a figure
 * only closes on a fence of its own character at least as long as the one that opened it: an
 * excerpt quoting markdown opens with four backticks. A fence indented at all, or inside a
 * list item or a blockquote, is prose — a quoted example of a figure must not become one.
 *
 * Shared because more than one tool embeds figures in markdown this way, and a tool must not
 * import another tool. Which second words mean something is each tool's to say. A line
 * scanner rather than a markdown parser, because only fence boundaries matter here; no Node
 * and no DOM.
 */

export type Part =
  | { readonly kind: 'prose'; readonly text: string; readonly line: number }
  | {
      readonly kind: 'figure'
      /** The words after `yaml` on the opening line. */
      readonly words: readonly string[]
      readonly yaml: string
      /** The line of the opening fence; the YAML starts on the next. */
      readonly line: number
      /** How many of the fence's character closes it, for a message when nothing does. */
      readonly fence: string
      readonly closed: boolean
    }

const OPEN = /^( {0,3})(`{3,}|~{3,})(.*)$/
const CLOSE = /^ {0,3}(`{3,}|~{3,})[ \t]*$/

interface Open {
  readonly marker: string
  readonly figure: { readonly words: readonly string[]; readonly line: number } | null
}

/** `lines` is the body, and `first` the file's number for its first line. */
export function splitBody(lines: readonly string[], first: number): Part[] {
  const parts: Part[] = []
  let prose: { text: string[]; line: number } = { text: [], line: first }
  let figure: string[] = []
  let open: Open | null = null

  const flush = (): void => {
    // Blank lines around prose are the space between blocks, not part of either.
    let start = 0
    while (start < prose.text.length && (prose.text[start] ?? '').trim() === '') start++
    const text = prose.text.slice(start).join('\n').trimEnd()
    if (text !== '') parts.push({ kind: 'prose', text, line: prose.line + start })
  }

  for (const [i, line] of lines.entries()) {
    const n = first + i
    if (open === null) {
      const m = OPEN.exec(line)
      const marker = m?.[2]
      const info = (m?.[3] ?? '').trim()
      // CommonMark: a backtick fence's info string holds no backtick, or it is not a fence.
      if (m === null || marker === undefined || (marker.startsWith('`') && info.includes('`'))) {
        prose.text.push(line)
        continue
      }
      const words = info.split(/\s+/)
      if (m[1] === '' && words[0] === 'yaml' && words.length > 1) {
        flush()
        open = { marker, figure: { words: words.slice(1), line: n } }
        figure = []
        continue
      }
      open = { marker, figure: null }
      prose.text.push(line)
      continue
    }
    const close = CLOSE.exec(line)?.[1]
    const closes =
      close !== undefined && close[0] === open.marker[0] && close.length >= open.marker.length
    if (open.figure === null) {
      prose.text.push(line)
    } else if (closes) {
      parts.push({
        kind: 'figure',
        ...open.figure,
        yaml: figure.join('\n'),
        fence: open.marker,
        closed: true,
      })
      prose = { text: [], line: n + 1 }
    } else {
      figure.push(line)
    }
    if (closes) open = null
  }

  if (open !== null && open.figure !== null) {
    parts.push({
      kind: 'figure',
      ...open.figure,
      yaml: figure.join('\n'),
      fence: open.marker,
      closed: false,
    })
  } else {
    flush()
  }
  return parts
}
