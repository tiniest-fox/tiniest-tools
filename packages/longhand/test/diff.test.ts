import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { piecesOf } from '../src/read/chunks.ts'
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
    assert.deepEqual(place.doc.pieces, [
      { k: 'same', s: 'A row that would ' },
      { k: 'swap', s: 'overlap ', was: 'sit on' },
      { k: 'same', s: 'the one above is ' },
      { k: 'swap', s: 'pushed ', was: 'moved' },
      { k: 'same', s: 'down. Only the ' },
      { k: 'del', was: 'very' },
      { k: 'same', s: 'first may rise over the top.' },
    ])
    assert.equal(place.head.pieces, null, 'the heading sentence did not change')
    assert.ok(!place.rows.some((r) => r.tone !== null), 'nor did the code')
  })

  it('marks no prose when only the code changed', () => {
    const hook = section('hook')
    assert.equal(hook.head.pieces, null)
    assert.equal(hook.doc.pieces, null)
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
