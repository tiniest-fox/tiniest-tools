import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Hunk } from '../src/git/resolve.ts'
import { syntaxOf } from '../src/html/syntax.ts'
import { readEmbedded } from '../src/record/embed.ts'
import { SYNTAX_HUES } from '../src/record/vocabulary.ts'
import { minimalRecord, ZERO_SHA } from './support.ts'

const hunk = (file: string, lines: string[]): Hunk => ({
  id: `${file}#1`,
  file,
  index: 1,
  header: '@@ -1,3 +1,3 @@',
  oldStart: 1,
  newStart: 1,
  lines,
})

/** Each run of a line as `hue:text`, plain runs left out. */
function words(text: string, runs: readonly number[] | undefined): string[] {
  const out: string[] = []
  let at = 0
  for (let i = 0; i + 1 < (runs ?? []).length; i += 2) {
    const n = runs?.[i] ?? 0
    const hue = runs?.[i + 1] ?? 0
    if (hue > 0) out.push(`${SYNTAX_HUES[hue - 1] ?? '?'}:${text.slice(at, at + n)}`)
    at += n
  }
  return out
}

describe('syntax colour', () => {
  it('colours each line of a hunk by its side, a removed line by the old one', () => {
    const lines = [' const a = `one', '-two`', '+three` // after', ' foo(1)']
    const runs = syntaxOf([hunk('src/a.ts', lines)])['src/a.ts#1']
    assert.ok(runs !== undefined)
    assert.equal(runs.length, lines.length)
    const at = (i: number) => words((lines[i] ?? '').slice(1), runs[i])
    assert.deepEqual(at(0).slice(0, 1), ['keyword:const'])
    // Both sides close the template string opened on the context line above them.
    assert.deepEqual(at(1), ['string:two`'])
    assert.deepEqual(at(2), ['string:three`', 'comment:// after'])
    assert.deepEqual(at(3), ['call:foo', 'constant:1'])
  })

  it('leaves out a file shiki has no grammar for', () => {
    assert.deepEqual(syntaxOf([hunk('notes.nothing', [' plain'])]), {})
  })

  it('reads a page with syntax back, and refuses syntax that is not runs of numbers', () => {
    const base = { record: minimalRecord(ZERO_SHA), hunks: [] }
    const good = readEmbedded({ ...base, syntax: { 'a.ts#1': [[5, 1], []] } })
    assert.deepEqual(good?.syntax, { 'a.ts#1': [[5, 1], []] })
    assert.equal(readEmbedded({ ...base, syntax: { 'a.ts#1': [['5']] } }), null)
    assert.equal(readEmbedded(base)?.syntax, undefined)
  })
})
