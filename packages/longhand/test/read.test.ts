import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { checkFile } from '../src/read/check.ts'
import { readFile } from '../src/read/file.ts'
import { outlineOf } from '../src/read/model.ts'
import { fixture, partsOf, sectionOf } from './support.ts'

describe('TypeScript by the convention', () => {
  const doc = readFile('overlay.ts', fixture('overlay.ts'))

  it('takes the `#` title and each `##` region with the prose under it', () => {
    assert.equal(doc.title, 'The annotated overlay')
    const regions = partsOf(doc).filter((p) => p.t === 'region')
    assert.deepEqual(
      regions.map((r) => [r.text, r.intro]),
      [
        ['Layout', 'How wide each column is, and how the rows sit.'],
        ['The view', ''],
      ],
    )
  })

  it('heads a section by its doc comment’s first sentence, the rest its prose', () => {
    const place = sectionOf(doc, 'place')
    assert.equal(place.head, 'Where each row sits')
    assert.equal(
      place.doc,
      'A row that would overlap the one above is pushed down.\n\nOnly the first may rise over the top.',
    )
    // The doc comment is the heading and prose, not code.
    assert.equal(
      place.code.lines[0]?.text,
      'export function place(notes: readonly number[]): number[] {',
    )
  })

  it('lifts a body comment into a note over the statement after it, and an end-of-line one onto its line', () => {
    const place = sectionOf(doc, 'place')
    assert.deepEqual(
      place.code.notes.map((n) => [n.kind, n.from, n.to, n.md]),
      [
        ['block', 23, 23, 'Each row starts where the last one ended.'],
        ['line', 25, 25, 'never above the floor'],
      ],
    )
    assert.equal(place.code.lines.find((l) => l.n === 25)?.text, '    const t = Math.max(floor, n)')
    assert.ok(
      !place.code.lines.some((l) => l.n === 22),
      'the comment line is lifted out of the code',
    )
  })

  it('runs constants together as one block, each doc beside it, a call-valued const among them', () => {
    const block = partsOf(doc).find((p) => p.t === 'code' && p.constants)
    assert.ok(block?.t === 'code')
    assert.deepEqual(
      block.code.lines.map((l) => l.n),
      [12, 13, 14],
    )
    assert.deepEqual(
      block.code.notes.map((n) => [n.kind, n.from]),
      [
        ['doc', 12],
        ['line', 13],
      ],
    )
  })

  it('gives every function, class, interface and function-valued binding a section, commented or not', () => {
    const sections = partsOf(doc).flatMap((p) =>
      p.t === 'section' ? [[p.name, p.kind, p.head]] : [],
    )
    assert.deepEqual(sections, [
      ['place', 'function', 'Where each row sits'],
      ['sideOf', 'const', null],
      ['bare', 'function', null],
      ['Pointer', 'class', 'A row the reader points at'],
      ['Props', 'interface', null],
      ['hook', 'const', null],
    ])
  })

  it('makes a nested doc comment a margin note, not a section', () => {
    const pointer = sectionOf(doc, 'Pointer')
    assert.deepEqual(
      pointer.code.notes.map((n) => [n.from, n.to, n.md]),
      [
        [40, 40, 'The row lit, or null.'],
        [43, 45, 'Lights a row.'],
      ],
    )
  })

  it('counts offsets in UTF-16 units, so text after non-ASCII lands on its own line', () => {
    const prose = partsOf(doc).find((p) => p.t === 'prose')
    assert.ok(prose?.t === 'prose')
    assert.match(prose.md, /café, naïve, 😀/)
    assert.deepEqual(prose.span, { from: 3, to: 5 })
  })

  it('colours code on the server', () => {
    assert.ok((sectionOf(doc, 'place').code.lines[0]?.runs ?? []).length > 0)
  })

  it('outlines regions and sections, anchored by id', () => {
    assert.deepEqual(outlineOf(doc).slice(0, 3), [
      { level: 2, text: 'Layout', id: 'layout' },
      { level: 3, text: 'Where each row sits', id: 'place' },
      { level: 3, text: 'sideOf', id: 'sideof' },
    ])
  })
})

describe('CSS by the convention', () => {
  const doc = readFile('page.css', fixture('page.css'))

  it('reads `/* # */` as the title and `/* ## */` as a region', () => {
    assert.equal(doc.title, 'The page')
    assert.deepEqual(
      partsOf(doc)
        .filter((p) => p.t === 'region')
        .map((p) => p.text),
      ['Ground', 'Code'],
    )
  })

  it('makes a rule with a comment directly above it a section, and runs uncommented rules together', () => {
    assert.equal(sectionOf(doc, 'body').head, 'The body')
    assert.equal(sectionOf(doc, 'pre').head, 'A code block')
    const code = partsOf(doc).find((p) => p.t === 'code')
    assert.ok(code?.t === 'code')
    assert.deepEqual(
      code.code.lines.map((l) => l.text),
      ['.a {', '  margin: 0;', '}', '.b {', '  padding: 0;', '}'],
    )
  })

  it('notes a comment inside a rule over the declaration after it', () => {
    assert.deepEqual(
      sectionOf(doc, 'pre').code.notes.map((n) => [n.kind, n.from, n.md]),
      [['block', 24, 'The face.']],
    )
    assert.deepEqual(
      sectionOf(doc, 'body').code.notes.map((n) => [n.kind, n.from, n.md]),
      [['line', 9, 'the ink']],
    )
  })
})

describe('a file the convention cannot read', () => {
  it('draws TypeScript that does not parse as numbered code, and `check` says so', () => {
    const text = fixture('broken.ts')
    const doc = readFile('broken.ts', text)
    assert.ok(doc.kind === 'code')
    assert.deepEqual(
      doc.lines.map((l) => l.n),
      [1, 2, 3, 4],
    )
    assert.match(checkFile('broken.ts', text)[0]?.message ?? '', /does not parse/)
  })

  it('draws CSS that does not parse as numbered code', () => {
    assert.equal(readFile('broken.css', fixture('broken.css')).kind, 'code')
  })

  it('draws JSON as numbered, coloured code', () => {
    const doc = readFile('package.json', '{\n  "name": "x"\n}')
    assert.ok(doc.kind === 'code')
    assert.equal(doc.lines.length, 3)
    assert.ok((doc.lines[1]?.runs ?? []).length > 0)
  })
})

describe('markdown', () => {
  it('is one page, titled by its first `#`, outlined by its `##`, its fences coloured', () => {
    const md = '# Notes\n\n## First\n\n```ts\nconst a = 1\n```\n\n## Second\n'
    const doc = readFile('notes.md', md)
    assert.ok(doc.kind === 'markdown')
    assert.equal(doc.title, 'Notes')
    assert.deepEqual(
      outlineOf(doc).map((o) => o.id),
      ['first', 'second'],
    )
    assert.ok(Object.keys(doc.fences).length === 1)
  })
})

describe('check', () => {
  it('warns of a missing title, an uncommented section, a doc a blank line away and `#region`', () => {
    const text = [
      '// #region Old',
      '',
      'export function a(): void {}',
      '',
      '/** About b. */',
      '',
      'export function b(): void {}',
    ].join('\n')
    const got = checkFile('x.ts', text).map((w) => `${w.line} ${w.message}`)
    assert.ok(got.some((w) => w.startsWith('1 a `#region` marker')))
    assert.ok(got.some((w) => w.startsWith('1 no `#` title')))
    assert.ok(got.some((w) => w.startsWith('3 a has no doc comment')))
    assert.ok(got.some((w) => w.startsWith('5 the comment above b is a blank line away')))
  })

  it('says nothing of a file it does not read by the convention', () => {
    assert.deepEqual(checkFile('x.json', '{'), [])
  })
})
