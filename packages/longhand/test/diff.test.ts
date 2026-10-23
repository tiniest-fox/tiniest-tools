import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { piecesOf, proseOf } from '../src/read/chunks.ts'
import { diffDoc } from '../src/read/diff.ts'
import type { Change } from '../src/read/model.ts'
import { fixture } from './support.ts'

/** Swaps one exact piece of text for another, failing if it is not there. */
function edit(text: string, from: string, to: string): string {
  assert.ok(text.includes(from), `the fixture holds ${from}`)
  return text.replace(from, to)
}

const NOW = fixture('overlay.ts')
// The base the working text is compared against: what each change below was made from.
const WAS = [
  [
    ' * Where each row sits. A row that would overlap the one above is pushed down.',
    ' * Where each row sits. A row that would sit on the one above is moved down.',
  ],
  [' * Only the first may rise over the top.', ' * Only the very first may rise over the top.'],
  ['const GUTTER = 24', 'const GUTTER = 20'],
  ['export const hook = () => useState(0)', 'export const hook = () => useState(1)'],
  ['export function bare(): void {}\n\n', ''],
  ['export interface Props {', 'export function gone(): void {}\n\nexport interface Props {'],
].reduce((t, [to, from]) => edit(t, to ?? '', from ?? ''), NOW)

const diff = diffDoc('overlay.ts', WAS, NOW)
const changes = diff.changes ?? []
const section = (name: string): Extract<Change, { t: 'section' }> => {
  const c = changes.find((x) => x.t === 'section' && x.name === name)
  if (c?.t !== 'section') throw new Error(`no change to ${name}`)
  return c
}

describe('a change read as a document', () => {
  it('marks a changed doc comment in chunks: words replaced and words removed', () => {
    const place = section('place')
    assert.equal(place.status, 'changed')
    assert.deepEqual(place.doc.blocks, [
      {
        k: 'para',
        pieces: [
          { k: 'same', s: 'A row that would ' },
          { k: 'swap', s: 'overlap ', was: 'sit on' },
          { k: 'same', s: 'the one above is ' },
          { k: 'swap', s: 'pushed ', was: 'moved' },
          { k: 'same', s: 'down.' },
        ],
      },
      {
        k: 'para',
        pieces: [
          { k: 'same', s: 'Only the ' },
          { k: 'del', was: 'very' },
          { k: 'same', s: 'first may rise over the top.' },
        ],
      },
    ])
    assert.equal(place.head.pieces, null, 'the heading sentence did not change')
    assert.ok(!place.rows.some((r) => r.tone !== null), 'nor did the code')
  })

  it('marks no prose when only the code changed', () => {
    const hook = section('hook')
    assert.equal(hook.head.pieces, null)
    assert.equal(hook.doc.blocks, null)
    assert.deepEqual(
      hook.rows.map((r) => [r.tone, r.text]),
      [
        ['del', 'export const hook = () => useState(1)'],
        ['add', 'export const hook = () => useState(0)'],
      ],
    )
  })

  it('draws a changed constant as an ordinary code diff under its region, never a section', () => {
    assert.ok(!changes.some((c) => c.t === 'section' && c.name === 'GUTTER'))
    const i = changes.findIndex((c) => c.t === 'code')
    const code = changes[i]
    assert.ok(code?.t === 'code')
    assert.deepEqual(
      code.rows.filter((r) => r.tone !== null).map((r) => [r.tone, r.was, r.n]),
      [
        ['del', 13, null],
        ['add', null, 13],
      ],
    )
    const region = changes[i - 1]
    assert.ok(region?.t === 'region')
    assert.equal(region.head.now, 'Layout')
  })

  it('heads each run of changes with its region once', () => {
    assert.deepEqual(
      changes.map((c) =>
        c.t === 'section' ? `${c.t}:${c.name}` : c.t === 'region' ? `region:${c.head.now}` : c.t,
      ),
      [
        'region:Layout',
        'code',
        'section:place',
        'section:bare',
        'region:The view',
        'section:gone',
        'section:hook',
      ],
    )
  })

  it('draws a new section whole, with its notes, and a removed one as removed lines', () => {
    const bare = section('bare')
    assert.equal(bare.status, 'new')
    assert.ok(bare.rows.every((r) => r.tone === 'add'))
    const gone = section('gone')
    assert.equal(gone.status, 'removed')
    assert.deepEqual(
      gone.rows.map((r) => [r.tone, r.text]),
      [['del', 'export function gone(): void {}']],
    )
  })

  it('compares the whole file as code when it is not read by the convention', () => {
    const json = diffDoc('a.json', '{\n  "a": 1\n}', '{\n  "a": 2\n}')
    assert.equal(json.changes, null)
    assert.deepEqual(
      json.rows.map((r) => r.tone),
      [null, 'del', 'add', null],
    )
  })

  it('reads a new file as every section new', () => {
    const fresh = diffDoc('overlay.ts', null, NOW)
    const statuses = (fresh.changes ?? []).flatMap((c) => (c.t === 'section' ? [c.status] : []))
    assert.ok(statuses.length > 0 && statuses.every((s) => s === 'new'))
  })
})

/** A doc comment of two paragraphs, a list and a fence, with one word to change. */
const listDoc = (word: string): string =>
  [
    '/**',
    ' * Places the rows.',
    ' *',
    ` * Each row sits ${word} its first line.`,
    ' *',
    ' * Then:',
    ' *',
    ' * - rows are pushed down',
    ' * - gaps open under the lines',
    ' *',
    ' * ```ts',
    ' * place(rows)',
    ' * ```',
    ' */',
    'export function place(): void {}',
  ].join('\n')

describe('a changed comment keeps its blocks', () => {
  const place = diffDoc('a.ts', listDoc('beside'), listDoc('level with')).changes?.find(
    (c) => c.t === 'section',
  )

  it('marks the changed words inside their own paragraph, and leaves the rest whole', () => {
    assert.ok(place?.t === 'section')
    assert.deepEqual(place.doc.blocks, [
      {
        k: 'para',
        pieces: [
          { k: 'same', s: 'Each row sits ' },
          { k: 'swap', s: 'level with ', was: 'beside' },
          { k: 'same', s: 'its first line.' },
        ],
      },
      { k: 'para', pieces: [{ k: 'same', s: 'Then:' }] },
      {
        k: 'list',
        ordered: false,
        items: [
          [{ k: 'same', s: 'rows are pushed down' }],
          [{ k: 'same', s: 'gaps open under the lines' }],
        ],
      },
      { k: 'whole', md: '```ts\nplace(rows)\n```', change: 'same' },
    ])
  })

  it('marks a list item and a fence that changed, each in its own block', () => {
    const was = '- one\n- two\n\n```ts\na()\n```'
    const now = '- one\n- two, now\n- three\n\n```ts\nb()\n```'
    const blocks = proseOf(now, was).blocks
    assert.deepEqual(blocks, [
      {
        k: 'list',
        ordered: false,
        items: [
          [{ k: 'same', s: 'one' }],
          [{ k: 'swap', s: 'two, now', was: 'two' }],
          [{ k: 'add', s: 'three' }],
        ],
      },
      { k: 'whole', md: '```ts\nb()\n```', change: 'swap' },
    ])
  })

  it('reads a rewrapped paragraph as no change, and a split one as a change', () => {
    assert.equal(proseOf('one two\nthree', 'one\ntwo three').blocks, null)
    assert.notEqual(proseOf('one two\n\nthree', 'one two three').blocks, null)
  })
})

/** Three rules, the second with a comment or none, and the colour it is drawn in. */
const three = (comment: string, colour: string) =>
  `.a {\n  color: red;\n}\n\n${comment}.b {\n  color: ${colour};\n}\n\n.c {\n  color: green;\n}\n`
/** Every toned row of a change, as `tone text`, to say which change holds a line. */
const toned = (c: Change): string[] =>
  c.t === 'section' || c.t === 'code'
    ? c.rows.filter((r) => r.tone !== null).map((r) => `${r.tone} ${r.text.trim()}`)
    : []

describe('a CSS rule whose comment comes or goes', () => {
  const bare = '.a {\n  color: red;\n}\n\n.b {\n  color: blue;\n}\n'
  const commented =
    '.a {\n  color: red;\n}\n\n/* The second rule. Blue. */\n.b {\n  color: blue;\n}\n'

  it('reads a comment added above a rule as that rule’s prose added, not a new rule', () => {
    const got = diffDoc('a.css', bare, commented).changes ?? []
    assert.equal(got.length, 1)
    const b = got[0]
    assert.ok(b?.t === 'section')
    assert.equal(b.status, 'changed')
    assert.deepEqual(b.head.pieces, [{ k: 'add', s: 'The second rule' }])
    assert.deepEqual(b.doc.blocks, [{ k: 'para', pieces: [{ k: 'add', s: 'Blue.' }] }])
    assert.ok(!b.rows.some((r) => r.tone !== null), 'the rule’s code did not change')
  })

  it('reads a comment removed from a rule as that rule’s prose removed', () => {
    const got = diffDoc('a.css', commented, bare).changes ?? []
    assert.equal(got.length, 1)
    const b = got[0]
    assert.ok(b?.t === 'section')
    assert.equal(b.status, 'changed')
    assert.equal(b.name, '.b')
    assert.deepEqual(b.head.pieces, [
      { k: 'same', s: '.b' },
      { k: 'del', was: 'The second rule' },
    ])
    assert.deepEqual(b.doc.blocks, [{ k: 'para', pieces: [{ k: 'del', was: 'Blue.' }] }])
    assert.ok(!b.rows.some((r) => r.tone !== null))
  })

  it('draws a comment removed and the body edited as one change to that rule', () => {
    const got =
      diffDoc('a.css', three('/* The b rule. */\n', 'blue'), three('', 'pink')).changes ?? []
    const b = got.find((c) => c.t === 'section' && c.name === '.b')
    assert.ok(b?.t === 'section')
    assert.equal(b.status, 'changed')
    assert.deepEqual(b.head.pieces, [
      { k: 'same', s: '.b' },
      { k: 'del', was: 'The b rule' },
    ])
    assert.deepEqual(toned(b), ['del color: blue;', 'add color: pink;'])
    assert.deepEqual(
      got.filter((c) => c !== b).flatMap(toned),
      [],
      'no other change carries either line',
    )
  })

  it('draws a comment added and the body edited as one change to that rule', () => {
    const got =
      diffDoc('a.css', three('', 'pink'), three('/* The b rule. */\n', 'blue')).changes ?? []
    const b = got.find((c) => c.t === 'section' && c.name === '.b')
    assert.ok(b?.t === 'section')
    assert.equal(b.status, 'changed')
    assert.deepEqual(b.head.pieces, [{ k: 'add', s: 'The b rule' }])
    assert.deepEqual(toned(b), ['del color: pink;', 'add color: blue;'])
    assert.deepEqual(
      got.filter((c) => c !== b).flatMap(toned),
      [],
      'no other change carries either line',
    )
  })

  it('still draws a TypeScript constant that gains a doc as a plain code diff', () => {
    const was = 'const A = 1\nconst B = 2\n'
    const now = 'const A = 1\n/** The second. */\nconst B = 2\n'
    const got = diffDoc('a.ts', was, now).changes ?? []
    assert.deepEqual(
      got.map((c) => c.t),
      ['code'],
    )
    const code = got[0]
    assert.ok(code?.t === 'code')
    assert.deepEqual(
      code.rows.filter((r) => r.tone !== null).map((r) => [r.tone, r.text]),
      [['add', '/** The second. */']],
    )
  })
})

describe('chunks', () => {
  it('joins two changes either side of a lone glue word into one', () => {
    assert.deepEqual(piecesOf('sit beside lines', 'stack under the lines'), [
      { k: 'swap', s: 'stack under the ', was: 'sit beside' },
      { k: 'same', s: 'lines' },
    ])
  })

  it('marks words added on their own', () => {
    assert.deepEqual(piecesOf('the rows', 'the rows, level'), [
      { k: 'same', s: 'the ' },
      { k: 'swap', s: 'rows, level', was: 'rows' },
    ])
    assert.deepEqual(piecesOf('one two', 'one new two'), [
      { k: 'same', s: 'one ' },
      { k: 'add', s: 'new ' },
      { k: 'same', s: 'two' },
    ])
  })
})

describe('two neighbouring parts edited together', () => {
  /** Each change's toned rows, keyed by what it is: a section's name, or `code`. */
  const byChange = (got: readonly Change[]): Record<string, string[]> =>
    Object.fromEntries(
      got.flatMap((c) =>
        c.t === 'section' || c.t === 'code'
          ? [[c.t === 'section' ? c.name : 'code', toned(c)]]
          : [],
      ),
    )

  it('draws each TypeScript type alias’s removed line under its own section', () => {
    const was = '/** A. */\nexport type A = 1\nexport type B = 2\n'
    const now = '/** A. */\nexport type A = 3\nexport type B = 4\n'
    assert.deepEqual(byChange(diffDoc('a.ts', was, now).changes ?? []), {
      A: ['del export type A = 1', 'add export type A = 3'],
      B: ['del export type B = 2', 'add export type B = 4'],
    })
  })

  it('draws each single-line CSS rule’s removed line under its own section', () => {
    const was = '/* A. */\n.a { color: red; }\n/* B. */\n.b { color: blue; }\n'
    const now = '/* A. */\n.a { color: pink; }\n/* Bee. */\n.b { color: green; }\n'
    assert.deepEqual(byChange(diffDoc('a.css', was, now).changes ?? []), {
      '.a': ['del .a { color: red; }', 'add .a { color: pink; }'],
      '.b': ['del .b { color: blue; }', 'add .b { color: green; }'],
    })
  })

  it('keeps a type alias’s removed last line under its own section beside an edited neighbour', () => {
    const was = '/** A. */\nexport type A =\n  | 1\n  | 2\nexport type B = 1\n'
    const now = '/** A. */\nexport type A =\n  | 1\nexport type B = 2\n'
    assert.deepEqual(byChange(diffDoc('a.ts', was, now).changes ?? []), {
      A: ['del | 2'],
      B: ['del export type B = 1', 'add export type B = 2'],
    })
  })

  it('keeps a CSS rule’s removed last declaration under its own section beside an edited neighbour', () => {
    // A rule always ends on its closing brace, which is kept here, so this pins the result
    // rather than the fallback the alias case above reaches.
    const was = '/* A. */\n.a {\n  color: red;\n  margin: 0;\n}\n/* B. */\n.b { color: blue; }\n'
    const now = '/* A. */\n.a {\n  color: red;\n}\n/* Bee. */\n.b { color: green; }\n'
    assert.deepEqual(byChange(diffDoc('a.css', was, now).changes ?? []), {
      '.a': ['del margin: 0;'],
      '.b': ['del .b { color: blue; }', 'add .b { color: green; }'],
    })
  })
})
