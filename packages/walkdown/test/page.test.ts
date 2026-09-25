import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { codeSpans, sourceLines, sourceSpans } from '../src/page/source.ts'

describe('the page’s text', () => {
  it('draws backtick spans in a title as code, and nothing else', () => {
    assert.deepEqual(codeSpans('`# This step` and the **instruction**'), [
      { kind: 'code', text: '# This step' },
      { kind: 'text', text: ' and the **instruction**' },
    ])
  })

  it('leaves an unmatched backtick as text', () => {
    assert.deepEqual(codeSpans('a `b` c `d'), [
      { kind: 'text', text: 'a ' },
      { kind: 'code', text: 'b' },
      { kind: 'text', text: ' c `d' },
    ])
  })

  it('keeps the marks of bold and code in figure source', () => {
    assert.deepEqual(sourceSpans('**Later entries win** over `auto`'), [
      { kind: 'bold', text: '**Later entries win**' },
      { kind: 'text', text: ' over ' },
      { kind: 'code', text: '`auto`' },
    ])
  })

  it('tells headings, list items, elisions and blanks apart in markdown source', () => {
    const lines = sourceLines('# This step\n\n- **stated** — x\n[guidance, then the plan]\nplain')
    assert.deepEqual(
      lines.map((l) => l.kind),
      ['heading', 'blank', 'item', 'elided', 'plain'],
    )
    assert.deepEqual(lines[0], { kind: 'heading', marks: '#', text: 'This step' })
  })

  it('reads a JSON figure by its keys, with no markdown in it', () => {
    const lines = sourceLines('{ "agent": "ui-prototype",\n  "note": "# not a heading" }')
    assert.deepEqual(lines, [
      { kind: 'key', lead: '{ ', key: '"agent"', rest: ': "ui-prototype",' },
      { kind: 'key', lead: '  ', key: '"note"', rest: ': "# not a heading" }' },
    ])
    assert.equal(sourceLines('[…]').at(0)?.kind, 'elided')
  })
})
