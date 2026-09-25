import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { checkRecord } from '../src/cli/check.ts'
import { formatProblem } from '../src/record/problems.ts'
import type { LooseRecord } from './support.ts'
import { at, FIXTURE_78, minimalRecord, tmpDir, writeRecord, ZERO_SHA } from './support.ts'

const messages = (file: string): string[] => {
  const checked = checkRecord(file)
  return checked.problems.filter((p) => p.level === 'error').map(formatProblem)
}

const withRecord = (edit: (r: LooseRecord) => void): string => {
  const record = minimalRecord(ZERO_SHA)
  edit(record)
  return writeRecord(tmpDir('check'), record)
}

const third = {
  id: 'three',
  title: 'Stage three',
  kind: 'sections',
  items: [{ id: 'three.a', title: 'c' }],
}

describe('check', () => {
  it('accepts the #78 fixture', () => {
    const checked = checkRecord(FIXTURE_78)
    assert.equal(checked.ok, true)
    assert.deepEqual(checked.problems, [])
  })

  it('accepts the minimal record', () => {
    assert.deepEqual(messages(withRecord(() => {})), [])
  })

  it('refuses a schema spine and names the field', () => {
    const file = withRecord((r) => {
      at(r.items, 0).kind = 'schema'
    })
    assert.deepEqual(messages(file), [
      'items[0].kind: schema is not supported yet; use sections for changed data shapes',
    ])
  })

  it('refuses axes and `when`, and names each field', () => {
    const file = withRecord((r) => {
      r.axes = { provider: ['claude', 'codex'] }
      at(r.items, 1).when = { provider: 'codex' }
    })
    const got = messages(file)
    assert.ok(
      got.some((m) => m.startsWith('axes: axes are not supported yet')),
      got.join('\n'),
    )
    assert.ok(
      got.some((m) => m.startsWith('items[1].when: axes are not supported yet')),
      got.join('\n'),
    )
  })

  it('refuses a flow that forks, and names the edges field and the fork', () => {
    const file = withRecord((r) => {
      r.items.push(third)
      r.edges = [
        ['one', 'two'],
        ['one', 'three'],
      ]
    })
    assert.deepEqual(messages(file), [
      'edges: the flow forks at "one" (edges to "two" and "three"); a branching flow is not supported yet',
    ])
  })

  it('refuses a flow that joins', () => {
    const file = withRecord((r) => {
      r.items.push(third)
      r.edges = [
        ['one', 'three'],
        ['two', 'three'],
      ]
    })
    const got = messages(file)
    assert.equal(got.length, 1)
    assert.match(at(got, 0), /^edges: the flow joins at "three"/)
  })

  it('accepts edges that draw the straight line, and refuses ones that skip a child', () => {
    const line = withRecord((r) => {
      r.edges = [['one', 'two']]
    })
    assert.deepEqual(messages(line), [])
    const loose = withRecord((r) => {
      r.items.push(third)
      r.edges = [['one', 'two']]
    })
    assert.deepEqual(messages(loose), [
      'edges: the flow has 2 starting points ("one", "three"); a straight line has one',
    ])
    const cycle = withRecord((r) => {
      r.items.push(third)
      r.edges = [
        ['one', 'two'],
        ['two', 'one'],
      ]
    })
    assert.deepEqual(messages(cycle), [
      'edges: the edges do not reach "one", "two"; a straight line passes through every child',
    ])
  })

  it('names a field the schema rejects', () => {
    const file = withRecord((r) => {
      at(at(r.items, 0).items ?? [], 0).detail = [{ type: 'diagram' }]
      r.commit = 'abc'
    })
    const got = messages(file)
    assert.ok(
      got.some((m) => m.startsWith('items[0].items[0].detail[0].type:')),
      got.join('\n'),
    )
    assert.ok(
      got.some((m) => m.startsWith('commit: ')),
      got.join('\n'),
    )
  })

  it('accepts a before-after, an excerpt or a table as a figure, and refuses an image or hunks by name', () => {
    const side = { text: 'x', where: 'y' }
    const drawn = withRecord((r) => {
      at(r.items, 0).figure = { type: 'before-after', before: side, after: side }
      at(r.items, 1).figure = { type: 'excerpt', src: 'captured', where: 'y', text: 'x' }
      r.figure = { type: 'table', columns: ['a'], rows: [['x']], caption: 'c' }
    })
    assert.deepEqual(messages(drawn), [])
    const refused = withRecord((r) => {
      at(r.items, 0).figure = { type: 'image', src: 'a.png', alt: 'a picture' }
      at(r.items, 1).figure = { type: 'hunks', refs: ['a.txt#1'] }
    })
    assert.deepEqual(messages(refused), [
      'items[0].figure: a figure holding `image` is not supported yet; put it in `detail`, or use a `before-after`, an `excerpt` or a `table`',
      'items[1].figure: a figure holding `hunks` is not supported yet; put it in `detail`, or use a `before-after`, an `excerpt` or a `table`',
    ])
    const prose = withRecord((r) => {
      at(r.items, 0).figure = { type: 'prose', text: 'x' }
    })
    assert.ok(
      messages(prose).some((m) => m.startsWith('items[0].figure.type:')),
      messages(prose).join('\n'),
    )
  })

  it('names `here`, `read`, `tag` and `marks` as unknown fields', () => {
    const side = { text: 'x', where: 'y' }
    const file = withRecord((r) => {
      at(r.items, 0).here = 'the value at this point'
      at(r.items, 1).detail = [
        { type: 'excerpt', src: 'captured', where: 'y', text: 'x', read: ['x'], tag: 'before' },
        { type: 'before-after', before: side, after: side, marks: [] },
      ]
    })
    assert.deepEqual(messages(file).toSorted(), [
      'items[0].here: not a field here',
      'items[1].detail[0].read: not a field here',
      'items[1].detail[0].tag: not a field here',
      'items[1].detail[1].marks: not a field here',
    ])
  })

  it('names `headline`, `exposes` and `pages` as unknown fields, at any depth', () => {
    const record = minimalRecord(ZERO_SHA)
    const [one, two] = record.items
    assert.ok(one !== undefined && two !== undefined)
    const file = writeRecord(tmpDir('check'), {
      ...record,
      headline: { before: 'was', after: 'is' },
      items: [
        { ...one, exposes: [{ group: 'UI', what: 'Nothing.', none: true }] },
        {
          ...two,
          items: [
            { id: 'two.a', title: 'Step b', pages: [{ id: 'p', title: 'A page', blocks: [] }] },
          ],
        },
      ],
    })
    assert.deepEqual(messages(file).toSorted(), [
      'headline: not a field here',
      'items[0].exposes: not a field here',
      'items[1].items[0].pages: not a field here',
    ])
  })

  it('names a note’s old per-kind fields as unknown, and refuses a note with no body', () => {
    const file = withRecord((r) => {
      r.notes = [
        { id: 'd', kind: 'decision', on: [], title: 't', body: 'b', chosen: 'x' },
        { id: 'dr', kind: 'drift', on: [], title: 't', body: 'b', plan: 'x' },
        { id: 'o', kind: 'open', on: [], title: 't', body: 'b', settles: 'x' },
        { id: 'i', kind: 'info', on: [], title: 't' },
      ]
    })
    assert.deepEqual(messages(file), [
      'notes[0].chosen: not a field here',
      'notes[1].plan: not a field here',
      'notes[2].settles: not a field here',
      'notes[3].body: Invalid input: expected string, received undefined',
    ])
  })

  it('refuses a before-after whose sides are bare text', () => {
    const file = withRecord((r) => {
      at(r.items, 0).detail = [{ type: 'before-after', before: 'x', after: 'y', where: 'z' }]
    })
    const got = messages(file)
    assert.ok(got.includes('items[0].detail[0].where: not a field here'), got.join('\n'))
    assert.ok(
      got.some((m) => m.startsWith('items[0].detail[0].before:')),
      got.join('\n'),
    )
  })

  it('refuses a duplicate id, a dangling note anchor and a missing image', () => {
    const file = withRecord((r) => {
      at(r.items, 1).id = 'one'
      at(r.notes, 0).on = ['nowhere']
      at(r.items, 0).detail = [{ type: 'image', src: 'missing.png', alt: 'a picture' }]
    })
    assert.deepEqual(messages(file), [
      'items[1].id: "one" is also the id of items[0]',
      'items[0].detail[0].src: no file at missing.png (relative to the record)',
      'notes[0].on: no element has the id "nowhere"',
    ])
  })

  it('refuses items without a kind, and a hunk id that slices backwards', () => {
    const file = withRecord((r) => {
      delete at(r.items, 0).kind
      at(at(r.items, 1).items ?? [], 0).hunks = ['a.txt#2:5-3']
    })
    assert.deepEqual(messages(file), [
      'items[0].kind: an element with items says how they are laid out',
      'items[1].items[0].hunks: "a.txt#2:5-3" slices backwards',
    ])
  })
})
