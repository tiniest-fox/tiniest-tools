import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { jsonLines } from '../src/page/json.ts'
import { snippetOf } from '../src/serve/snippet.ts'

const lang = (text: string): string | null => snippetOf(text).lang

describe('snippet', () => {
  it('colours JSON and code, and leaves prose as prose', () => {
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
    const s = snippetOf('def score(rows):\n    return sum(r["f1"] for r in rows) / len(rows)\n')
    assert.equal(s.lines.length, 3)
    assert.ok((s.lines[0] ?? []).some((r) => r.hue !== null))
    assert.deepEqual(snippetOf('Just a sentence about a take.').lines, [])
  })
})

describe('jsonLines', () => {
  it('colours keys, strings and values as shiki does, at any size', () => {
    const lines = jsonLines(
      JSON.stringify({ a: 'x:y', b: [1, true, null], c: 'q'.repeat(9000) }, null, 2),
    )
    assert.deepEqual(lines[1], [
      { text: '  ', hue: null },
      { text: '"a"', hue: 'tag' },
      { text: ': ', hue: null },
      { text: '"x:y"', hue: 'string' },
      { text: ',', hue: null },
    ])
    assert.deepEqual(
      // Pretty-printed, the array holds one value a line.
      lines
        .slice(3, 6)
        .flat()
        .filter((r) => r.hue !== null)
        .map((r) => r.text),
      ['1', 'true', 'null'],
    )
  })
})
