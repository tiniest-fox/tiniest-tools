import assert from 'node:assert/strict'
import { it } from 'node:test'
import { splitBody } from '../src/fences.ts'

it('splits prose from figure fences, and leaves plain and indented fences as prose', () => {
  const body = [
    'Intro.',
    '',
    '```',
    'plain code',
    '```',
    '```yaml snippet',
    'file: a.mjs',
    '```',
    '    ```yaml snippet',
    '    indented',
    '    ```',
    '````yaml table',
    '```',
  ]
  const parts = splitBody(body, 1)
  assert.deepEqual(
    parts.map((p) =>
      p.kind === 'prose' ? ['prose', p.line] : [p.words.join(' '), p.line, p.closed],
    ),
    [
      ['prose', 1],
      ['snippet', 6, true],
      ['prose', 9],
      ['table', 12, false],
    ],
  )
  assert.equal(parts[1]?.kind === 'figure' ? parts[1].yaml : null, 'file: a.mjs')
})
