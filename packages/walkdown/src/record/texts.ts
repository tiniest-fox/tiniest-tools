/*
 * A text figure's lines, as the page draws them and an annotation counts them: an
 * excerpt's one text, or its before and after drawn as one diff; a case's block; a
 * sketch. Kept free of zod, since the page draws from the same rows `check` counts.
 */

/** One drawn line: the diff's kind, the text, and where it was in each side, from 0. */
export interface TextRow {
  readonly kind: 'context' | 'added' | 'removed'
  readonly text: string
  readonly before: number | null
  readonly after: number | null
}

/** A text's lines. A block scalar's closing newline is not a line the author wrote. */
export const linesOf = (text: string): string[] => text.replace(/\n$/, '').split('\n')

/** A text drawn whole: every line context, numbered as the after side. */
export const plainRows = (text: string): TextRow[] =>
  linesOf(text).map((line, i) => ({ kind: 'context', text: line, before: null, after: i }))

/**
 * Two texts as one diff, line by line: removed lines before the added lines that take their
 * place. Lines match only when they are the same text. A plan whose every line carries a
 * timing then reads as the whole plan removed and the whole plan added, which is what it is.
 */
export function diffRows(before: string, after: string): TextRow[] {
  const a = linesOf(before)
  const b = linesOf(after)
  // Longest common subsequence, from the end, so the walk below goes forward.
  const t: number[][] = Array.from({ length: a.length + 1 }, () =>
    Array.from({ length: b.length + 1 }, () => 0),
  )
  for (let i = a.length - 1; i >= 0; i--) {
    const row = t[i] ?? []
    const next = t[i + 1] ?? []
    for (let j = b.length - 1; j >= 0; j--) {
      row[j] = a[i] === b[j] ? (next[j + 1] ?? 0) + 1 : Math.max(next[j] ?? 0, row[j + 1] ?? 0)
    }
  }
  const out: TextRow[] = []
  let i = 0
  let j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      out.push({ kind: 'context', text: b[j] ?? '', before: i, after: j })
      i += 1
      j += 1
    } else if (j >= b.length || (i < a.length && (t[i + 1]?.[j] ?? 0) >= (t[i]?.[j + 1] ?? 0))) {
      out.push({ kind: 'removed', text: a[i] ?? '', before: i, after: null })
      i += 1
    } else {
      out.push({ kind: 'added', text: b[j] ?? '', before: null, after: j })
      j += 1
    }
  }
  return out
}
