/*
 * A figure's text with its invisible characters made visible, for `whitespace: shown`.
 * Worked out here rather than in the page so `read` prints the same glyphs, counts and
 * marks the page draws.
 *
 * Lines are split after the glyphs and the diff, not before: split first, and a `\r`
 * before a `\n` sits invisibly at the end of its line, which is the one character this
 * mode exists to show.
 */

/** A stretch of one line that draws alike: the record's text, or glyphs standing for it. */
export interface Run {
  readonly text: string
  /** Glyphs standing in for invisible characters, drawn muted. */
  readonly glyph: boolean
  /** Characters the other side of a before-after does not have. */
  readonly changed: boolean
}

export interface ShownText {
  /** The text's length in UTF-8 bytes, as a file holding it would be. */
  readonly bytes: number
  /** A `␊` glyph ends every line but the last, and a text ending in `\n` has no empty last line. */
  readonly lines: readonly (readonly Run[])[]
}

const NAMED: Readonly<Record<string, string>> = {
  ' ': '·',
  '\t': '→',
  '\u007f': '␡',
  '\u00a0': '⍽',
}

/** What a character draws as: its glyph, or null when it is visible as itself. */
function glyphOf(ch: string): string | null {
  const named = NAMED[ch]
  if (named !== undefined) return named
  const code = ch.codePointAt(0) ?? 0
  // C0 controls have their own pictures, ␀ to ␟: `\r` is ␍ and `\n` is ␊.
  if (code < 0x20) return String.fromCodePoint(0x2400 + code)
  // Other spaces and the zero-width format characters have no picture; name them.
  if (/[\p{Z}\p{Cf}]/u.test(ch)) return `⟨U+${code.toString(16).toUpperCase().padStart(4, '0')}⟩`
  return null
}

const bytesOf = (text: string): number => new TextEncoder().encode(text).length

/** A text as drawn with `whitespace: shown`, its code points marked where `changed` says. */
export function showText(text: string, changed: readonly boolean[] = []): ShownText {
  const lines: Run[][] = [[]]
  const chars = Array.from(text)
  chars.forEach((ch, i) => {
    const line = lines.at(-1) ?? []
    const glyph = glyphOf(ch)
    const run: Run = { text: glyph ?? ch, glyph: glyph !== null, changed: changed[i] === true }
    const last = line.at(-1)
    if (last !== undefined && last.glyph === run.glyph && last.changed === run.changed) {
      line[line.length - 1] = { ...last, text: last.text + run.text }
    } else line.push(run)
    if (ch === '\n' && i < chars.length - 1) lines.push([])
  })
  return { bytes: bytesOf(text), lines }
}

/** Both sides of a before-after, each marked where it differs from the other. */
export function showPair(before: string, after: string): readonly [ShownText, ShownText] {
  const a = Array.from(before)
  const b = Array.from(after)
  const [inA, inB] = differing(a, b)
  return [showText(before, inA), showText(after, inB)]
}

/*
 * Past this many cells the table would cost tens of megabytes, so the middle left after
 * trimming the common ends is marked whole. The sides this mode is for differ in a few
 * invisible characters, and trimming leaves almost nothing.
 */
const MAX_CELLS = 4_000_000

/**
 * Which code points of each side are not in a longest common subsequence of the two:
 * the characters removed from `a` and the characters added in `b`.
 */
function differing(a: readonly string[], b: readonly string[]): [boolean[], boolean[]] {
  const inA = a.map(() => false)
  const inB = b.map(() => false)
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  let endA = a.length
  let endB = b.length
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--
    endB--
  }
  const n = endA - start
  const m = endB - start
  if (n * m > MAX_CELLS) {
    for (let i = start; i < endA; i++) inA[i] = true
    for (let j = start; j < endB; j++) inB[j] = true
    return [inA, inB]
  }
  // lcs[i * (m + 1) + j]: the longest common subsequence of the middles from i and j on.
  const w = m + 1
  const lcs = new Uint32Array((n + 1) * w)
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i * w + j] =
        a[start + i] === b[start + j]
          ? (lcs[(i + 1) * w + j + 1] ?? 0) + 1
          : Math.max(lcs[(i + 1) * w + j] ?? 0, lcs[i * w + j + 1] ?? 0)
    }
  }
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[start + i] === b[start + j]) {
      i++
      j++
    } else if ((lcs[(i + 1) * w + j] ?? 0) >= (lcs[i * w + j + 1] ?? 0)) inA[start + i++] = true
    else inB[start + j++] = true
  }
  for (; i < n; i++) inA[start + i] = true
  for (; j < m; j++) inB[start + j] = true
  return [inA, inB]
}
