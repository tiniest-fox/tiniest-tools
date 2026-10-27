import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { compact, matched, recentAfter, search, treeOf } from '../src/page/files.ts'
import { idsOf, outlineOf } from '../src/page/outline.ts'
import { diffDoc } from '../src/read/diff.ts'
import { readFile } from '../src/read/file.ts'
import { fixture } from './support.ts'

/*
 * The browser's pure parts: the Kind Index outline read from a document and from a change, and
 * the jump box's search and the drawer's tree.
 */

const NO_REGIONS = `/** A column's width. */
const WIDTH = 560

/** A row. */
export interface Row {
  readonly n: number
}

/** Places the rows. */
export function place(rows: Row[]): number[] {
  return rows.map((r) => r.n)
}

export type Rows = Row[]
`

describe('the outline', () => {
  it('heads entries by region, in file order, each with its doc sentence', () => {
    const groups = outlineOf({ doc: readFile('overlay.ts', fixture('overlay.ts')) })
    assert.deepEqual(
      groups.map((g) => [g.title, g.region, g.entries.map((e) => `${e.kind} ${e.name}`)]),
      [
        [
          'Layout',
          true,
          ['constants 3 constants', 'function place', 'const sideOf', 'function bare'],
        ],
        ['The view', true, ['class Pointer', 'interface Props', 'const hook']],
      ],
    )
    const place = groups[0]?.entries.find((e) => e.name === 'place')
    assert.equal(place?.gloss, 'Where each row sits')
    assert.equal(groups[0]?.intro, 'How wide each column is, and how the rows sit.')
    // A block of constants jumps nowhere; every heading does.
    assert.equal(groups[0].entries[0]?.id, null)
    assert.ok(idsOf(groups).includes('layout'))
  })

  it('groups a file with no regions by kind', () => {
    const groups = outlineOf({ doc: readFile('row.ts', NO_REGIONS) })
    assert.deepEqual(
      groups.map((g) => [g.title, g.region, g.entries.map((e) => e.name)]),
      [
        ['Types', false, ['Row', 'Rows']],
        ['Functions', false, ['place']],
        ['Constants', false, ['1 constant']],
      ],
    )
    assert.equal(groups[0]?.entries[1]?.gloss, null)
  })

  it('lists only what a change shows, each with its status and kind', () => {
    const now = NO_REGIONS.replace('Places the rows.', 'Places every row.')
    const groups = outlineOf({ diff: diffDoc('row.ts', NO_REGIONS, now) })
    assert.deepEqual(
      groups.map((g) => g.entries.map((e) => [e.name, e.kind, e.status])),
      [[['place', 'function', 'changed']]],
    )
  })
})

describe('finding a file', () => {
  const files = [
    'packages/kit/src/ui/annotated.tsx',
    'packages/longhand/src/read/diff.ts',
    'README.md',
  ]

  it('ranks a file name holding the query whole first', () => {
    assert.deepEqual(search('diff', files), ['packages/longhand/src/read/diff.ts'])
    assert.equal(search('ann', files)[0], 'packages/kit/src/ui/annotated.tsx')
    assert.deepEqual(search('', files), [])
  })

  it('marks the matched characters in runs', () => {
    assert.deepEqual(matched('README.md', 'rme'), [
      { text: 'R', hit: true },
      { text: 'EAD', hit: false },
      { text: 'ME', hit: true },
      { text: '.md', hit: false },
    ])
  })

  it('draws a chain of single folders as one row', () => {
    const root = treeOf(files)
    const packages = root.children[0]
    assert.ok(packages !== undefined)
    assert.equal(packages.name, 'packages')
    const kit = packages.children.find((c) => c.name === 'kit')
    assert.ok(kit !== undefined)
    assert.equal(compact(kit).label, 'kit/src/ui')
    assert.equal(root.children.at(-1)?.name, 'README.md')
  })

  it('keeps the file just left at the top of the recent files, never the open one', () => {
    assert.deepEqual(recentAfter(['b', 'c'], 'a', 'c'), ['a', 'b'])
    assert.deepEqual(recentAfter(['b'], null, 'a'), ['b'])
  })
})
