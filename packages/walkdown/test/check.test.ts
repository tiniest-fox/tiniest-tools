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

  it('refuses a duplicate id, a dangling note anchor, a dangling exposes row and a missing image', () => {
    const file = withRecord((r) => {
      at(r.items, 1).id = 'one'
      at(r.notes, 0).on = ['nowhere']
      r.exposes = [{ group: 'UI', what: 'x', opens: 'nowhere' }]
      at(r.items, 0).detail = [{ type: 'image', src: 'missing.png', alt: 'a picture' }]
    })
    assert.deepEqual(messages(file), [
      'items[1].id: "one" is also the id of items[0]',
      'exposes[0].opens: no element has the id "nowhere"',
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
