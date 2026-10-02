import fs from 'node:fs'
import { splitBody } from '@tiniestfox/kit/fences'
import { isText, pathIn } from '../exhibit/files.ts'
import { snippetFence } from './format.ts'
import { rangeHash } from './hash.ts'
import type { How, HowPart, SnippetRange } from './model.ts'
import { parseYaml } from './yaml.ts'

/*
 * A take's `how.md`: markdown in walkdown's style, where prose and plain code blocks carry an
 * outline or pseudocode and a ```` ```yaml snippet ```` fence names lines of the take's real
 * code. The lines are read from the file here, every time the take is read, and never stored:
 * an explanation that pasted its code would go on quoting code the take no longer has.
 *
 * A range carries a hash of the lines it was written against, because a line range keeps
 * pointing at lines 13-14 whatever moves into them: an edit above the range shifts the code
 * under it and the page would go on drawing the wrong lines under the right caption. The hash
 * is the agent's to write, from what `check` prints, rather than stillroom's: nothing here
 * writes to a file the agent owns.
 *
 * The fence scanner is the kit's, the one walkdown's claim files are read with, so a fence
 * quoted inside a longer one, or indented, stays prose in both tools.
 */

export interface HowProblem {
  readonly level: 'error' | 'warning'
  /** The line of `how.md` it is about. */
  readonly line: number
  readonly message: string
}

/** A snippet's `lines`: one line, or `<from>-<to>`. */
function spanOf(lines: number | string): { from: number; to: number } {
  if (typeof lines === 'number') return { from: lines, to: lines }
  const [from = 0, to = from] = lines.split('-').map(Number)
  return { from, to }
}

/** A file's lines as an editor numbers them: a final newline ends the last line, not a new one. */
function linesOf(text: string): string[] {
  const lines = text.split('\n')
  if (lines.at(-1) === '') lines.pop()
  return lines
}

type Say = (message: string, at?: { line?: number; level?: HowProblem['level'] }) => void

function snippetOf(takeDir: string, yaml: string, say: Say): HowPart | null {
  const value = parseYaml(yaml)
  if (!value.ok) {
    // The fence's YAML starts on the line after it, so its line 1 is the fence's line + 1.
    const col = value.col === null ? '' : ` (column ${value.col})`
    say(`snippet: ${value.message}${col}`, value.line === null ? {} : { line: value.line })
    return null
  }
  const parsed = snippetFence.safeParse(value.value)
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const at = issue.path.length === 0 ? '' : `${issue.path.join('.')}: `
      say(`snippet: ${at}${issue.message}`)
    }
    return null
  }
  const { file, ranges } = parsed.data
  const full = pathIn(takeDir, file)
  const readable =
    full !== null && fs.existsSync(full) && fs.statSync(full).isFile() && isText(full)
  if (!readable) {
    say(
      full === null
        ? `snippet: ${file} is outside the take; a snippet draws the take's own code`
        : `snippet: no text file ${file} in the take`,
    )
  }
  const lines = readable ? linesOf(fs.readFileSync(full, 'utf8')) : []
  let last = 0
  const drawn: SnippetRange[] = ranges.map((r) => {
    const { from, to } = spanOf(r.lines)
    if (from < 1 || to < from) say(`snippet: lines ${r.lines} run backwards or from 0`)
    else if (readable && to > lines.length)
      say(`snippet: lines ${r.lines}, but ${file} has ${lines.length}`)
    else if (from <= last) say(`snippet: lines ${r.lines} overlap or come before the range above`)
    else if (readable) hashed(r.lines, r.hash, rangeHash(lines.slice(from - 1, to)), file, say)
    last = Math.max(last, to)
    return { from, to, says: r.says ?? null, lines: lines.slice(from - 1, to) }
  })
  return { kind: 'snippet', file, total: readable ? lines.length : null, ranges: drawn }
}

/** A range's hash against its lines now: missing, or no longer what they hash to. */
function hashed(
  lines: number | string,
  written: string | undefined,
  now: string,
  file: string,
  say: Say,
): void {
  const span = typeof lines === 'number' ? `line ${lines}` : `lines ${lines}`
  if (written === undefined) {
    say(
      `snippet: no hash on ${span}, so nothing notices when ${file} changes there; add hash: "${now}"`,
      { level: 'warning' },
    )
  } else if (written !== now) {
    say(
      `snippet: ${span} of ${file} changed after the range was written: point it at the lines it means, then write hash: "${now}"`,
      { level: 'warning' },
    )
  }
}

/** `how.md` read into its parts, and every problem found, each by its line. */
export function readHow(takeDir: string, text: string): { how: How; problems: HowProblem[] } {
  const problems: HowProblem[] = []
  const parts: HowPart[] = []
  for (const part of splitBody(text.split('\n'), 1)) {
    if (part.kind === 'prose') {
      parts.push({ kind: 'prose', text: part.text })
      continue
    }
    const say: Say = (message, at = {}) => {
      problems.push({ level: at.level ?? 'error', line: part.line + (at.line ?? 0), message })
    }
    if (part.words.length !== 1 || part.words[0] !== 'snippet') {
      say(
        `\`yaml ${part.words.join(' ')}\` names no figure. The one figure in how.md is \`yaml snippet\`; pseudocode goes in a plain code block`,
      )
      continue
    }
    if (!part.closed) {
      say(`nothing closes this snippet fence: it needs a line of ${part.fence}`)
      continue
    }
    const snippet = snippetOf(takeDir, part.yaml, say)
    if (snippet !== null) parts.push(snippet)
  }
  const form = parts.some((p) => p.kind === 'snippet') ? 'snippet' : 'pseudocode'
  return { how: { form, parts }, problems }
}
