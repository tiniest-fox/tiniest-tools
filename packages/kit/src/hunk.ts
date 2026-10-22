/*
 * A diff's hunks as data, and the parser that reads them out of a unified diff. Pure, so a
 * page that draws hunks can import the type without reaching `diff.ts`, which runs git.
 */

/** One hunk of a diff. */
export interface Hunk {
  /** `path#n`: the file, then the hunk's 1-based number within that file's diff. */
  readonly id: string
  readonly file: string
  readonly index: number
  /** The `@@ -a,b +c,d @@ context` line, verbatim. */
  readonly header: string
  readonly oldStart: number
  readonly newStart: number
  /** The body lines with their ` `, `+` or `-` prefix. */
  readonly lines: readonly string[]
}

/** A file's text as lines, without the empty string a final newline leaves after a split. */
export function linesOf(text: string): string[] {
  const lines = text.split('\n')
  if (lines.at(-1) === '') lines.pop()
  return lines
}

/*
 * A unified diff, taken apart: the file each hunk belongs to and the order of hunks within
 * it. Binary files have no hunks and are skipped; a deleted file keeps its old path, since
 * the new one is /dev/null.
 *
 * A hunk's body is read by the counts in its header, not by its first characters: a removed
 * line `-- note` prints as `--- note`, which outside a body would be a file's header.
 */
export function parseUnified(patch: string): Hunk[] {
  const hunks: Hunk[] = []
  let file: string | null = null
  let index = 0
  let current: { header: string; oldStart: number; newStart: number; lines: string[] } | null = null
  /** Old-side and new-side lines the current hunk's header says are still to come. */
  let oldLeft = 0
  let newLeft = 0

  const flush = (): void => {
    if (current === null || file === null) return
    index += 1
    hunks.push({ id: `${file}#${index}`, file, index, ...current })
    current = null
  }

  for (const line of patch.split('\n')) {
    if (current !== null && (oldLeft > 0 || newLeft > 0)) {
      if (line.startsWith('-')) oldLeft -= 1
      else if (line.startsWith('+')) newLeft -= 1
      else if (line.startsWith(' ') || line === '') {
        // An empty line inside a body is a context line whose leading space was stripped.
        oldLeft -= 1
        newLeft -= 1
      } else continue
      current.lines.push(line === '' ? ' ' : line)
      continue
    }
    if (line.startsWith('diff --git ')) {
      flush()
      file = null
      index = 0
      continue
    }
    if (line.startsWith('+++ ')) {
      const named = line.slice(4)
      if (named !== '/dev/null') file = named.replace(/^b\//, '')
      continue
    }
    if (line.startsWith('--- ')) {
      const named = line.slice(4)
      if (named !== '/dev/null' && file === null) file = named.replace(/^a\//, '')
      continue
    }
    const at = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line)
    if (at !== null) {
      flush()
      current = { header: line, oldStart: Number(at[1]), newStart: Number(at[3]), lines: [] }
      oldLeft = at[2] === undefined ? 1 : Number(at[2])
      newLeft = at[4] === undefined ? 1 : Number(at[4])
    }
    // Anything else between hunks — `index`, mode lines, `\ No newline at end of file`,
    // which is a marker and not code — is not a line of any hunk.
  }
  flush()
  return hunks
}
