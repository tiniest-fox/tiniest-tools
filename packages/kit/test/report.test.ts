import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  diagnostics,
  type Diagnostic,
  failed,
  fields,
  heading,
  json,
  list,
  formatReport,
  section,
  short,
  summary,
  table,
  wrap,
} from '../src/report.ts'

describe('layout', () => {
  it('prints a page a blank line down and two spaces in, keeping blank lines blank', () => {
    assert.equal(formatReport(['a', '', 'b']), '\n  a\n\n  b')
    assert.equal(formatReport(['a\nb']), '\n  a\n  b')
  })

  it('heads a section with what it is, and sets its body in', () => {
    assert.equal(heading('field', '7 specimens', null, 'widget'), 'field  ·  7 specimens · widget')
    assert.equal(heading('field'), 'field')
    assert.deepEqual(section('notes', [], ['one']), ['', 'notes', '  one'])
  })

  it('lines labels up and wraps a long value under itself', () => {
    const lines = fields(
      [
        ['Why', 'short'],
        ['Before', 'word '.repeat(30)],
      ],
      40,
    )
    assert.equal(lines[0], 'Why     short')
    assert.ok(lines.length > 2)
    assert.ok(lines.slice(1).every((l) => l.length <= 40))
    assert.match(lines[2] ?? '', /^ {8}word/)
  })

  it('sizes a table to its widest cells', () => {
    assert.deepEqual(
      table(
        ['name', 'box', 'notes'],
        [
          ['rest', '260×92', 'fine'],
          ['wrapped', '1×1', ''],
        ],
      ),
      ['name     box     notes', 'rest     260×92  fine', 'wrapped  1×1'],
    )
  })

  it('bullets a list with ·, and cuts text with …', () => {
    assert.deepEqual(wrap('a  b', 10), ['a  b'])
    assert.deepEqual(list(['one', 'two']), ['· one', '· two'])
    assert.equal(short('We only  use this for receipts.', 16), 'We only use thi…')
    assert.equal(short('short', 16), 'short')
    assert.deepEqual(wrap('— a b c', 3), ['— a', '  b', '  c'])
  })
})

describe('diagnostics', () => {
  const found: Diagnostic[] = [
    { level: 'warning', where: 'field/long', message: 'clipped' },
    { level: 'error', where: 'row.md:2', message: 'titel: not a field here' },
    { level: 'note', where: null, message: 'two lines\nof it' },
  ]

  it('prints errors, then warnings, then notes, with the level in a column', () => {
    assert.deepEqual(diagnostics(found), [
      'error    row.md:2  titel: not a field here',
      'warning  field/long  clipped',
      'note     two lines',
      '         of it',
    ])
  })

  it('writes maps and sets as JSON can hold them', () => {
    assert.equal(
      json({ m: new Map([['a', 1]]), s: new Set([2]) }),
      '{\n  "m": {\n    "a": 1\n  },\n  "s": [\n    2\n  ]\n}',
    )
  })

  it('sums them up, and fails only on an error', () => {
    assert.equal(summary('r', found), 'r: 1 error, 1 warning, 1 note')
    assert.equal(summary('r', [], 'coverage not checked'), 'r: ok — coverage not checked')
    assert.equal(failed(found), true)
    assert.equal(failed(found.filter((d) => d.level !== 'error')), false)
  })
})
