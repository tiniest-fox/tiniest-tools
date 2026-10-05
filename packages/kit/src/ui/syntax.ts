/*
 * Syntax colour as data: the hues a code line is coloured in, and the shape the highlighter
 * hands a line over in. Pure, so a page reads it as well as the server that highlights
 * (`highlight.ts`, Node only): the server works out each line's runs once and the page draws
 * them, carrying no grammar.
 *
 * Each hue is a class, `tf-syn-<hue>`, and a colour token, `--tf-color-syntax-<hue>`
 * (`theme.ts`). The token is the same for every tool; which hue a tool draws in which colour
 * is its own, so a tool may point a class at another token in its stylesheet.
 */

/**
 * What a run marks, GitHub Light's hues by their job: a capitalised `name` (a component or
 * type), a `call`, and so on. A run's hue is its place here from 1, 0 being plain ink.
 *
 * `rule` and `hole` are pseudo-code's own (`pseudo.ts`): a rules line's words and a `{…}`
 * hand-wave. They come last because a built page embeds runs as these places, so a hue added
 * anywhere else would recolour every page built before it.
 */
export const SYNTAX_HUES = [
  'keyword',
  'string',
  'constant',
  'tag',
  'name',
  'call',
  'comment',
  'rule',
  'hole',
] as const

export type SyntaxHue = (typeof SYNTAX_HUES)[number]

/**
 * One line's runs, `[length, hue, length, hue, …]`, a hue as its place in `SYNTAX_HUES` from 1
 * and 0 plain. What the runs leave off the line's end is plain. Numbers rather than objects,
 * because a whole file of them crosses the wire and a built page embeds them.
 */
export type Runs = readonly number[]

/** A piece of a line in one hue, null for plain ink. */
export interface Span {
  readonly text: string
  readonly hue: SyntaxHue | null
}

/** The class a hue is drawn by. */
export const synClass = (hue: SyntaxHue): string => `tf-syn-${hue}`

/**
 * A line cut into its runs. `cut` drops that many characters off the front first, for a
 * block drawn with its common indent taken off: the runs are over the line as written.
 * Runs that over-reach the line are clipped; a line with no runs is one plain span.
 */
export function spansOf(text: string, runs: Runs | undefined, cut = 0): Span[] {
  const out: Span[] = []
  let at = 0
  const push = (from: number, to: number, hue: SyntaxHue | null): void => {
    const start = Math.max(from, cut)
    const end = Math.min(to, text.length)
    if (end <= start) return
    const last = out.at(-1)
    // Two pieces of one hue side by side read as one; the page draws fewer nodes.
    if (last !== undefined && last.hue === hue)
      out[out.length - 1] = { text: last.text + text.slice(start, end), hue }
    else out.push({ text: text.slice(start, end), hue })
  }
  for (let i = 0; i + 1 < (runs ?? []).length; i += 2) {
    const end = at + (runs?.[i] ?? 0)
    const n = runs?.[i + 1] ?? 0
    // 0 is plain, and `at(-1)` would read it as the last hue.
    push(at, end, n > 0 ? (SYNTAX_HUES[n - 1] ?? null) : null)
    at = end
  }
  push(at, text.length, null)
  return out
}

/**
 * The runs of every fenced block in a page's markdown, by `fenceKey`, so the page finds a
 * block's colour from what it draws rather than from where the block sits in its text.
 */
export type FenceRuns = Readonly<Record<string, readonly Runs[]>>

/**
 * A fence's key: its language and its text as the parser's `value` gives it, with no newline
 * closing its last line. The key is that value verbatim rather than with a trailing newline
 * trimmed, because a fence whose body ends in a blank line has a value that itself ends in a
 * newline, and trimming it would key the fence on text the page never holds.
 */
export function fenceKey(lang: string, text: string): string {
  return `${lang}\n${text}`
}

/**
 * What a page draws a fence's lines in: the runs the server found for it, or undefined when
 * it found none (no language, one nobody knows, or a page built without them). `className`
 * is the one a markdown renderer gives the block, `language-<lang>`, and `text` the block as
 * it hands it over: the parser's value and one newline after it, which is dropped here, and
 * only one, so a body that ends in a blank line keeps it.
 */
export function fenceRunsOf(
  table: FenceRuns,
  className: string | undefined,
  text: string,
): readonly Runs[] | undefined {
  const lang = /(?:^|\s)language-(\S+)/.exec(className ?? '')?.[1]
  if (lang === undefined) return undefined
  return table[fenceKey(lang, text.endsWith('\n') ? text.slice(0, -1) : text)]
}
