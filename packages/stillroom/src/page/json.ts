import type { SyntaxRun } from '../experiment/model.ts'

/*
 * Pretty-printed JSON as lines of runs, worked out on the page. JSON needs no guess and no
 * grammar: a key, a string, a number and a literal are told apart by a pattern, in the hues
 * shiki gives them, so a nested value of any size is coloured as the server colours a snippet
 * without being sent there.
 */

const TOKEN = /("(?:[^"\\]|\\.)*")(\s*:)?|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|\b(true|false|null)\b/g

function lineOf(line: string): SyntaxRun[] {
  const runs: SyntaxRun[] = []
  // Plain text next to plain text is one run, as the server sends it.
  const push = (text: string, hue: string | null): void => {
    const last = runs.at(-1)
    if (hue === null && last !== undefined && last.hue === null) {
      runs[runs.length - 1] = { text: last.text + text, hue: null }
    } else {
      runs.push({ text, hue })
    }
  }
  let at = 0
  for (const m of line.matchAll(TOKEN)) {
    if (m.index > at) push(line.slice(at, m.index), null)
    const [whole, quoted, colon] = m
    if (quoted === undefined) {
      push(whole, 'constant')
    } else {
      push(quoted, colon === undefined ? 'string' : 'tag')
      if (colon !== undefined) push(colon, null)
    }
    at = m.index + whole.length
  }
  if (at < line.length) push(line.slice(at), null)
  return runs
}

export const jsonLines = (text: string): SyntaxRun[][] => text.split('\n').map(lineOf)
