import { diffArrays } from 'diff'
import type { Piece, Text } from './model.ts'

/*
 * A changed comment read as its new text, each changed run of words a chunk of its own, as
 * the diff round chose (`.atelier/2026-10/doc-view/2026-10-22-final/diff-v4.tsx`): words
 * added, words replaced with the old ones kept for hover, and words removed, which take no
 * room. The person asked for it "by chunk not by sentence".
 */

/** One word with the space after it, so a run of changed words is one run of text. */
const words = (s: string): string[] => `${s.replace(/\s+/g, ' ').trim()} `.split(/(?<=\s)(?=\S)/)

/**
 * A short word that does not split two changes either side of it: "stack under the lines"
 * for "sit beside lines" is one chunk, not two.
 */
const GLUE = /^(the|a|an|of|to|and|or|in|on|is|it|by|so|as)\s*$/i

type Run = { k: 'same' | 'add' | 'del'; s: string }

function runsOf(was: string, now: string): Run[] {
  const runs: Run[] = []
  for (const part of diffArrays(words(was), words(now))) {
    const k = part.added ? 'add' : part.removed ? 'del' : 'same'
    const s = part.value.join('')
    const last = runs.at(-1)
    if (last?.k === k) last.s += s
    else runs.push({ k, s })
  }
  // A lone glue word between two changes joins them: removed and added again.
  return runs.flatMap((r, i): Run[] => {
    const before = runs[i - 1]
    const after = runs[i + 1]
    const glue = r.k === 'same' && GLUE.test(r.s) && before !== undefined && after !== undefined
    return glue && before.k !== 'same' && after.k !== 'same'
      ? [
          { k: 'del', s: r.s },
          { k: 'add', s: r.s },
        ]
      : [r]
  })
}

/** The new text in pieces: unchanged runs, and a chunk for each changed run between them. */
export function piecesOf(was: string, now: string): Piece[] {
  const out: Piece[] = []
  let del = ''
  let add = ''
  const flush = () => {
    if (del !== '' && add !== '') out.push({ k: 'swap', s: add, was: del.trim() })
    else if (add !== '') out.push({ k: 'add', s: add })
    else if (del !== '') out.push({ k: 'del', was: del.trim() })
    del = ''
    add = ''
  }
  for (const r of runsOf(was, now)) {
    if (r.k === 'del') del += r.s
    else if (r.k === 'add') add += r.s
    else {
      flush()
      out.push({ k: 'same', s: r.s })
    }
  }
  flush()
  // The text ends in the space every word carries; the last piece gives it back.
  const last = out.at(-1)
  if (last !== undefined && last.k !== 'del') out[out.length - 1] = { ...last, s: last.s.trimEnd() }
  return out
}

/** A heading or prose in a change: its pieces against the old text, when it changed. */
export function textOf(now: string, was: string | null): Text {
  const same = was === null || was.replace(/\s+/g, ' ').trim() === now.replace(/\s+/g, ' ').trim()
  return { now, pieces: same ? null : piecesOf(was, now) }
}
