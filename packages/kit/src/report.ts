/*
 * How a tool writes a report for an agent to read: `read`, `check`, `audit`, `brief`, and
 * whatever the next tool prints. The conventions, which every report follows so a reader of
 * one can read another:
 *
 * - **The page.** A blank line, then every line two spaces in, as help is drawn; `formatReport()`
 *   does both, so a report is written flush left and indented once.
 * - **A section** is a line of its own: its title, then what it is, after `·`s. A blank line
 *   comes before it, and its body sits two spaces further in.
 * - **Fields** are labels in a column with values beside them; **tables** have a header row
 *   and columns wide enough for their widest cell; **lists** are `·` items.
 * - **Long text wraps** at the page's width and hangs under its own first word; **cut text**
 *   ends in `…`, so a reader can tell it was cut.
 * - **Problems are diagnostics**: `level  where  message`, errors then warnings then notes, and
 *   a last line summing them up. A tool exits non-zero for an error, never for a warning.
 * - **`--json`** prints the data the text was drawn from, so a script never parses the text.
 */

/** The widest a report's line runs, indent included. */
export const WIDTH = 100

const INDENT = '  '

/**
 * Words wrapped to `width`; a line starting with `— ` hangs its continuations under its words.
 * A line that already fits is returned as it is, spacing and all: a value laid out in columns
 * of its own is not prose to reflow.
 */
export function wrap(text: string, width: number): string[] {
  if (text.length <= width) return [text]
  const hang = text.startsWith('— ') ? '  ' : ''
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).filter((w) => w !== '')) {
    const next = line === '' ? word : `${line} ${word}`
    if (next.length > width && line !== '') {
      lines.push(line)
      line = `${hang}${word}`
    } else {
      line = next
    }
  }
  if (line !== '') lines.push(line)
  return lines
}

/** Text on one line, cut to `max` characters with `…` when it was longer. */
export function short(text: string, max: number): string {
  const one = text.replaceAll(/\s+/g, ' ').trim()
  return one.length > max ? `${one.slice(0, max - 1)}…` : one
}

/**
 * Lines moved `by` spaces right; a blank line stays blank. An entry holding line breaks is
 * several lines, and each of them moves.
 */
export function indent(lines: readonly string[], by = 2): string[] {
  const pad = ' '.repeat(by)
  return lines.flatMap((l) => l.split('\n')).map((l) => (l === '' ? '' : `${pad}${l}`))
}

/**
 * The whole report, for `console.log` to print: a blank line, then every line two spaces in.
 * No newline at the end, since `console.log` adds one.
 */
export function formatReport(lines: readonly string[]): string {
  return `\n${indent(lines, INDENT.length).join('\n')}`
}

/** A section's heading: `title  ·  what · it · is`. */
export function heading(title: string, ...about: readonly (string | null)[]): string {
  const said = about.filter((a): a is string => a !== null && a !== '')
  return said.length === 0 ? title : `${title}  ·  ${said.join(' · ')}`
}

/** A section: a blank line, its heading, and its body two spaces further in. */
export function section(
  title: string,
  about: readonly (string | null)[],
  body: readonly string[],
): string[] {
  return ['', heading(title, ...about), ...indent(body)]
}

/**
 * Labels in a column, values beside them. A value too long for the line wraps under itself,
 * and one with line breaks keeps them.
 */
export function fields(rows: readonly (readonly [string, string])[], width = WIDTH - 4): string[] {
  const column = Math.max(0, ...rows.map(([label]) => label.length)) + 2
  const pad = ' '.repeat(column)
  return rows.flatMap(([label, value]) => {
    const lines = value.split('\n').flatMap((l) => (l === '' ? [''] : wrap(l, width - column)))
    const [first = '', ...rest] = lines
    return [
      `${label.padEnd(column)}${first}`.trimEnd(),
      ...rest.map((l) => (l === '' ? '' : pad + l)),
    ]
  })
}

/** A header row and the rows under it, each column as wide as its widest cell. */
export function table(header: readonly string[], rows: readonly (readonly string[])[]): string[] {
  const widths = header.map((h, i) => Math.max(h.length, ...rows.map((r) => (r[i] ?? '').length)))
  const line = (cells: readonly string[]): string =>
    cells
      .map((c, i) => (i === cells.length - 1 ? c : c.padEnd((widths[i] ?? 0) + 2)))
      .join('')
      .trimEnd()
  return [line(header), ...rows.map(line)]
}

/** `·` items, each wrapping under its own text. */
export function list(items: readonly string[], width = WIDTH - 4): string[] {
  return items.flatMap((item) => {
    const [first = '', ...rest] = wrap(item, width - 2)
    return [`· ${first}`, ...rest.map((l) => `  ${l}`)]
  })
}

/** What a tool found wrong, or worth saying, about what it looked at. */
export interface Diagnostic {
  /** `error` fails the command; `warning` is worth fixing; `note` is worth knowing. */
  readonly level: 'error' | 'warning' | 'note'
  /** Where it is: `row.md:12`, `field/long`, a figure. `null` for the thing as a whole. */
  readonly where: string | null
  readonly message: string
}

const LEVELS: readonly Diagnostic['level'][] = ['error', 'warning', 'note']

const counted = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? '' : 's'}`

/**
 * Each diagnostic on a line, errors first: the level in a column, then where, then what. A
 * message with line breaks keeps them, under its own first line.
 */
export function diagnostics(found: readonly Diagnostic[]): string[] {
  const column = 'warning'.length + 2
  const lines: string[] = []
  for (const level of LEVELS) {
    for (const d of found.filter((f) => f.level === level)) {
      const [first = '', ...rest] = d.message.split('\n')
      lines.push(`${level.padEnd(column)}${d.where === null ? '' : `${d.where}  `}${first}`)
      for (const l of rest) lines.push(l === '' ? '' : ' '.repeat(column) + l)
    }
  }
  return lines
}

/**
 * The line a report ends on: `subject: ok`, or what was found — `2 errors, 1 warning`. `more`
 * says what the count does not, such as what was not checked.
 */
export function summary(subject: string, found: readonly Diagnostic[], more?: string): string {
  const counts = LEVELS.flatMap((level) => {
    const n = found.filter((d) => d.level === level).length
    return n === 0 ? [] : [counted(n, level)]
  })
  const said = counts.length === 0 ? 'ok' : counts.join(', ')
  return `${subject}: ${said}${more === undefined ? '' : ` — ${more}`}`
}

export const failed = (found: readonly Diagnostic[]): boolean =>
  found.some((d) => d.level === 'error')

/**
 * `--json`: the data the report was drawn from, indented, for `console.log` to print. A `Map`
 * is written as an object and a `Set` as an array, where `JSON.stringify` alone would write
 * `{}` for both and lose what they held without a word.
 */
export function json(value: unknown): string {
  return JSON.stringify(
    value,
    (_key, held: unknown) => {
      // `instanceof` narrows to `Map<any, any>`; copying through `unknown` keeps `any` out.
      if (held instanceof Map) {
        const entries: [unknown, unknown][] = [...held.entries()]
        return Object.fromEntries(entries.map(([k, v]) => [String(k), v]))
      }
      if (held instanceof Set) {
        const items: unknown[] = [...held]
        return items
      }
      return held
    },
    2,
  )
}
