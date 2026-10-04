import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { snippetOf } from '../src/serve/snippet.ts'

const lang = (text: string): string | null => snippetOf(text).lang

describe('snippet', () => {
  it('colours JSON and code, and leaves prose as prose', () => {
    assert.equal(lang('{\n  "a": 1,\n  "b": [true, null]\n}'), 'json')
    assert.equal(
      lang('def score(rows):\n    return sum(r["f1"] for r in rows) / len(rows)'),
      'python',
    )
    assert.equal(
      lang('export const isKnown = (name: string): boolean => KNOWN.has(name)'),
      'typescript',
    )
    assert.equal(lang('SELECT id, count(*) FROM calls WHERE status = 200 GROUP BY id'), 'sql')
    // "select from" and "null" are SQL's words; the sentence around them is still prose.
    assert.equal(
      lang(
        'Returns true if the select from the table is not null, and false for every other case.',
      ),
      null,
    )
  })

  it('gives a line of runs for each line of a coloured value', () => {
    const s = snippetOf('{\n  "a": 1\n}')
    assert.equal(s.lines.length, 3)
    assert.ok((s.lines[1] ?? []).some((r) => r.hue !== null))
    assert.deepEqual(snippetOf('Just a sentence about a take.').lines, [])
  })
})
