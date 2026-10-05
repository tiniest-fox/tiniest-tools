import { SYNTAX_HUES, type Runs, type SyntaxHue } from './syntax.ts'

/*
 * Pseudo-code's colour: the rules-pseudo notation (the `pseudo` skill, `skills/pseudo/`)
 * turned straight into runs (`syntax.ts`), the shape the server hands every other language
 * over in, so a page draws a pseudo block as it draws code.
 *
 * Not a TextMate grammar. A rules line is any line with an indented body that is not a core
 * block, so whether a line is one depends on the line after it, which a grammar reading one
 * line at a time cannot see; the experiment split the work between a grammar and a pass
 * over its tokens, and kept a list of known rule words for editors. This is the one pass,
 * and it finds rules lines by indentation alone. Pure, so a page can run it as well as a
 * server.
 */

/** The language a fence names to be read as pseudo-code. */
export const PSEUDO = 'pseudo'

/** The core keywords that open a block or a statement. */
const HEADS = new Set(['define', 'each', 'while', 'if', 'else', 'return', 'skip'])
/** Words that join a condition, keywords only in an `if` or `while` head. */
const JOINS = new Set(['and', 'or', 'not', 'is'])
const CONSTANTS = new Set(['true', 'false', 'null'])

/** A hue's place in a run, from 1. */
const n = (hue: SyntaxHue): number => SYNTAX_HUES.indexOf(hue) + 1

/** A line that has nothing to say: blank, or only a comment. */
const quiet = (line: string): boolean => /^\s*(?:#.*)?$/.test(line)

const indentOf = (line: string): number => /^\s*/.exec(line)?.[0].length ?? 0

/**
 * Where each line's comment, strings and holes are, which nothing else colours over, and the
 * first comma outside them, which is where a loop head's rules start. A `#` opens a comment
 * only at the line's start or after a space, so `C#` is a word.
 */
function scan(line: string): { hues: number[]; comma: number | null } {
  const hues = Array.from({ length: line.length }, () => 0)
  let comma: number | null = null
  const fill = (from: number, to: number, hue: number): void => {
    for (let k = from; k < to; k += 1) hues[k] = hue
  }
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]
    if (ch === '{' || ch === '"') {
      const end = line.indexOf(ch === '{' ? '}' : '"', i + 1)
      const stop = end === -1 ? line.length : end + 1
      fill(i, stop, ch === '{' ? n('hole') : n('string'))
      i = stop - 1
    } else if (ch === '#' && (i === 0 || /\s/.test(line[i - 1] ?? ''))) {
      fill(i, line.length, n('comment'))
      break
    } else if (ch === ',' && comma === null) comma = i
  }
  return { hues, comma }
}

/**
 * What a line is, by its first words: it decides which of its words are keywords and
 * whether it can be a rules line. A loop (`each x in xs`, `while`) can carry rules after a
 * comma; a condition (`if`, `else if`, `while`) joins with keywords; a `statement` opens no
 * core block, so with a body under it it is a rules line.
 */
interface Head {
  readonly define: boolean
  readonly loop: boolean
  readonly condition: boolean
  readonly statement: boolean
}

function headOf(words: readonly string[]): Head {
  const [first = '', second] = words
  // `each retry` is a handler, so a rules line; a loop is `each x in xs`.
  const loop = (first === 'each' && words.includes('in')) || first === 'while'
  return {
    define: first === 'define',
    loop,
    condition: first === 'if' || first === 'while' || (first === 'else' && second === 'if'),
    statement: !loop && (first === 'each' || !HEADS.has(first)),
  }
}

/** One line's runs, given where its rules start, or null where it has none. */
function lineRuns(line: string, hues: number[], rules: number | null, head: Head): Runs {
  const words = [...line.matchAll(/[A-Za-z_]\w*|\d+(?:\.\d+)?[A-Za-z%]*/g)].filter((m) => {
    const at = m.index
    // Only what starts a word, outside a comment, string or hole.
    return hues[at] === 0 && (at === 0 || !/\w/.test(line[at - 1] ?? ''))
  })
  let seenIn = false
  words.forEach((m, i) => {
    const word = m[0]
    const at = m.index
    const set = (hue: number): void => {
      for (let k = at; k < at + word.length; k += 1) hues[k] = hue
    }
    if (/^\d/.test(word) || CONSTANTS.has(word)) return set(n('constant'))
    if (rules !== null && at >= rules) return set(n('rule'))
    if (i === 0 && HEADS.has(word)) return set(n('keyword'))
    if (head.condition && (word === 'if' || JOINS.has(word))) return set(n('keyword'))
    if (head.loop && word === 'in' && !seenIn) {
      seenIn = true
      return set(n('keyword'))
    }
    if (head.define && i === 1) return set(n('call'))
    if (line[at + word.length] === '(') return set(n('call'))
    return undefined
  })
  const out: number[] = []
  let k = 0
  while (k < hues.length) {
    const hue = hues[k] ?? 0
    let end = k + 1
    while (end < hues.length && hues[end] === hue) end += 1
    out.push(end - k, hue)
    k = end
  }
  // What the runs leave off the end is plain.
  while (out.at(-1) === 0) out.splice(-2, 2)
  return out
}

/**
 * The runs of each line of a pseudo block, split on `\n`. A line is a rules line when the
 * next line with something to say is indented deeper and the line opens no core block; on a
 * loop's head the rules ride after its first comma. A rules line's words are `rule`, but a
 * number, string, hole or comment on it keeps its own hue.
 */
export function pseudoRuns(text: string): Runs[] {
  const lines = text.split('\n')
  return lines.map((line, i) => {
    const { hues, comma } = scan(line)
    const words = [...line.matchAll(/[A-Za-z_]\w*/g)].filter((m) => hues[m.index] === 0)
    const head = headOf(words.map((m) => m[0]))
    const next = quiet(line) ? undefined : lines.slice(i + 1).find((l) => !quiet(l))
    const body = next !== undefined && indentOf(next) > indentOf(line)
    let rules: number | null = null
    if (body && head.statement) rules = indentOf(line)
    else if (body && head.loop && comma !== null) rules = comma + 1
    return lineRuns(line, hues, rules, head)
  })
}
