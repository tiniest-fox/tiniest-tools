import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { checkRecord } from '../src/cli/check.ts'
import { formatProblem } from '../src/record/problems.ts'
import type { LooseClaim, LooseRecord } from './support.ts'
import {
  at,
  FIXTURE_78,
  FIXTURE_INVENTED,
  minimalRecord,
  tmpDir,
  writeRecord,
  ZERO_SHA,
} from './support.ts'

const messages = (file: string): string[] => {
  const checked = checkRecord(file)
  return checked.problems.filter((p) => p.level === 'error').map(formatProblem)
}

const withRecord = (edit: (r: LooseRecord) => void): string => {
  const record = minimalRecord(ZERO_SHA)
  edit(record)
  return writeRecord(tmpDir('check'), record)
}

/** A claim whose body is a flow over steps `a`, `b`, `c` and whose `d` sits outside it. */
function flowing(flow: Record<string, unknown>): LooseClaim {
  return {
    id: 'f',
    title: 'A flow',
    line: 'Steps.',
    body: ['Some words first.', { type: 'flow', ...flow }],
    claims: ['a', 'b', 'c', 'd'].map((id) => ({ id, title: id, line: id })),
  }
}

const withFlow = (flow: Record<string, unknown>): string[] =>
  messages(withRecord((r) => r.claims.push(flowing(flow))))

describe('check', () => {
  it('accepts the #78 fixture and the invented branching record', () => {
    for (const file of [FIXTURE_78, FIXTURE_INVENTED]) {
      const checked = checkRecord(file)
      assert.equal(checked.ok, true, file)
      assert.deepEqual(checked.problems, [], file)
    }
  })

  it('accepts the minimal record', () => {
    assert.deepEqual(messages(withRecord(() => {})), [])
  })

  it('names every field the old format had as not a field here, at any depth', () => {
    const file = writeRecord(tmpDir('check'), {
      ...minimalRecord(ZERO_SHA),
      kind: 'flow',
      axes: { provider: ['claude'] },
      claims: [
        {
          id: 'one',
          title: 'One',
          line: 'One.',
          detail: [{ type: 'prose', text: 'x' }],
          figure: { type: 'table', columns: ['a'], rows: [] },
          hunks: ['a.txt#1'],
          edges: [['x', 'y']],
          when: { provider: 'claude' },
          items: [{ id: 'one.a', title: 'A' }],
        },
      ],
    })
    assert.deepEqual(messages(file).toSorted(), [
      'axes: not a field here',
      'claims[0].detail: not a field here',
      'claims[0].edges: not a field here',
      'claims[0].figure: not a field here',
      'claims[0].hunks: not a field here',
      'claims[0].items: not a field here',
      'claims[0].when: not a field here',
      'kind: not a field here',
    ])
  })

  it('names `here`, `read`, `tag` and `marks` as unknown fields inside a body', () => {
    const side = { text: 'x', where: 'y' }
    const file = withRecord((r) => {
      at(r.claims, 1).body = [
        { type: 'excerpt', src: 'captured', where: 'y', text: 'x', read: ['x'], tag: 'before' },
        { type: 'before-after', before: side, after: side, marks: [] },
      ]
    })
    assert.deepEqual(messages(file).toSorted(), [
      'claims[1].body[0].read: not a field here',
      'claims[1].body[0].tag: not a field here',
      'claims[1].body[1].marks: not a field here',
    ])
  })

  it('names a block that is neither markdown nor a figure, and a figure type that does not exist', () => {
    const file = withRecord((r) => {
      at(r.claims, 0).body = [{ type: 'prose', text: 'x' }, 3]
      r.commit = 'abc'
    })
    const got = messages(file)
    assert.ok(
      got.some((m) => m.startsWith('claims[0].body[0].type: Invalid discriminator value')),
      got.join('\n'),
    )
    assert.ok(
      got.includes('claims[0].body[1]: a block is a markdown string, or a figure with a `type`'),
      got.join('\n'),
    )
    assert.ok(
      got.some((m) => m.startsWith('commit: ')),
      got.join('\n'),
    )
  })

  it('accepts every figure in a body, a string as markdown, and an image that exists', () => {
    const side = { text: 'x', where: 'y' }
    const dir = tmpDir('check')
    fs.writeFileSync(path.join(dir, 'a.png'), 'png')
    const record = minimalRecord(ZERO_SHA)
    at(record.claims, 0).body = [
      'Markdown **here**.',
      { type: 'before-after', before: side, after: side, how: 'h' },
      { type: 'excerpt', src: 'derived', where: 'y', text: 'x' },
      { type: 'table', columns: ['a'], rows: [['x']], caption: 'c' },
      { type: 'image', src: 'a.png', alt: 'a picture' },
    ]
    assert.deepEqual(messages(writeRecord(dir, record)), [])
  })

  it('refuses the old notes, a claim with no line, a kind that is not one, and a typed central claim', () => {
    const file = withRecord((r) => {
      r.notes = [{ id: 'd', kind: 'decision', on: [], title: 't', body: 'b' }]
      delete at(r.claims, 0).line
      at(r.claims, 1).kind = 'decision'
      r.kind = 'risk'
    })
    assert.deepEqual(messages(file).toSorted(), [
      'claims[0].line: Invalid input: expected string, received undefined',
      'claims[1].kind: Invalid option: expected one of "tradeoff"|"open"|"risk"|"breaking"|"measured"',
      'kind: not a field here',
      'notes: not a field here',
    ])
  })

  it('accepts every kind on a claim at any depth, with whatever a plain claim holds', () => {
    const file = withRecord((r) => {
      at(r.claims, 0).kind = 'tradeoff'
      at(r.claims, 1).kind = 'measured'
      at(r.claims, 1).body = ['What was run.', { type: 'table', columns: ['a'], rows: [['1']] }]
      for (const [i, kind] of ['open', 'breaking'].entries())
        at(r.claims, 1).claims?.push({ id: `k${i}`, kind, title: kind, line: kind })
    })
    assert.deepEqual(messages(file), [])
  })

  it('refuses a before-after whose sides are bare text', () => {
    const file = withRecord((r) => {
      at(r.claims, 0).body = [{ type: 'before-after', before: 'x', after: 'y', where: 'z' }]
    })
    const got = messages(file)
    assert.ok(got.includes('claims[0].body[0].where: not a field here'), got.join('\n'))
    assert.ok(
      got.some((m) => m.startsWith('claims[0].body[0].before:')),
      got.join('\n'),
    )
  })

  it('refuses a duplicate id, a missing image and a backwards slice', () => {
    const file = withRecord((r) => {
      at(r.claims, 1).id = 'one'
      at(r.claims, 0).body = [{ type: 'image', src: 'missing.png', alt: 'a picture' }]
      at(at(r.claims, 1).claims ?? [], 0).code = ['a.txt#2:5-3']
    })
    assert.deepEqual(messages(file), [
      'claims[1].id: "one" is also the id of claims[0]',
      'claims[0].body[0].src: no file at missing.png (relative to the record)',
      'claims[1].claims[0].code: "a.txt#2:5-3" slices backwards',
    ])
  })
})

describe('check, on a flow', () => {
  it('accepts a flow with no hops, a fork, a join and a loop', () => {
    assert.deepEqual(withFlow({ steps: ['a', 'b', 'c'] }), [])
    assert.deepEqual(
      withFlow({
        steps: ['a', 'b', 'c', 'd'],
        hops: [
          { from: 'a', to: 'b', label: 'yes' },
          { from: 'a', to: 'c', label: 'no' },
          { from: 'b', to: 'd' },
          { from: 'c', to: 'd' },
          { from: 'd', to: 'a', label: 'again' },
        ],
      }),
      [],
    )
  })

  it('refuses a step that is not one of this claim’s supporting claims, or is named twice', () => {
    assert.deepEqual(withFlow({ steps: ['a', 'one', 'b', 'a'] }), [
      'claims[2].body[1].steps[1]: "one" is not one of this claim\'s supporting claims',
      'claims[2].body[1].steps[3]: "a" is already a step',
    ])
  })

  it('refuses fewer than two steps', () => {
    const got = withFlow({ steps: ['a'] })
    assert.equal(got.length, 1)
    assert.match(at(got, 0), /^claims\[2\]\.body\[1\]\.steps: Too small/)
  })

  it('refuses a hop end that is not a step, a hop to itself, and a hop written twice', () => {
    assert.deepEqual(
      withFlow({
        steps: ['a', 'b'],
        hops: [
          { from: 'a', to: 'd' },
          { from: 'a', to: 'b' },
          { from: 'b', to: 'b' },
          { from: 'a', to: 'b' },
        ],
      }),
      [
        'claims[2].body[1].hops[0].to: "d" is not a step of this flow',
        'claims[2].body[1].hops[2]: a hop from "b" to itself',
        'claims[2].body[1].hops[3]: the hop from "a" to "b" is written twice',
      ],
    )
  })

  it('refuses a step no walk from the start reaches', () => {
    assert.deepEqual(
      withFlow({
        steps: ['a', 'b', 'c'],
        hops: [
          { from: 'a', to: 'b' },
          { from: 'c', to: 'b' },
        ],
      }),
      ['claims[2].body[1].hops: no hop from the start, "a", reaches "c"'],
    )
  })

  it('refuses two flows on one claim', () => {
    const file = withRecord((r) => {
      const f = flowing({ steps: ['a', 'b'] })
      f.body?.push({ type: 'flow', steps: ['c', 'd'] })
      r.claims.push(f)
    })
    assert.deepEqual(messages(file), [
      "claims[2].body[2]: a claim has at most one flow, and body[1] is this one's",
    ])
  })
})
