import fs from 'node:fs'
import { splitBody } from '@tiniestfox/kit/fences'
import { parse as parseYaml } from 'yaml'
import { isText, pathIn } from '../exhibit/files.ts'
import { snippetFence } from './format.ts'
import type { How, HowPart, SnippetRange } from './model.ts'

/*
 * A take's `how.md`: markdown in walkdown's style, where prose and plain code blocks carry an
 * outline or pseudocode and a ```` ```yaml snippet ```` fence names lines of the take's real
 * code. The lines are read from the file here, every time the take is read, and never stored:
 * an explanation that pasted its code would go on quoting code the take no longer has.
 *
 * The fence scanner is the kit's, the one walkdown's claim files are read with, so a fence
 * quoted inside a longer one, or indented, stays prose in both tools.
 */

export interface HowProblem {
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

function snippetOf(takeDir: string, yaml: string, say: (message: string) => void): HowPart | null {
  let value: unknown
  try {
    value = parseYaml(yaml)
  } catch (err) {
    say(err instanceof Error ? (err.message.split('\n')[0] ?? '') : 'unreadable YAML')
    return null
  }
  const parsed = snippetFence.safeParse(value)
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
    last = Math.max(last, to)
    return { from, to, says: r.says ?? null, lines: lines.slice(from - 1, to) }
  })
  return { kind: 'snippet', file, total: readable ? lines.length : null, ranges: drawn }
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
    const say = (message: string): void => {
      problems.push({ line: part.line, message })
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
