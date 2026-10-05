import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { after, describe, it, mock } from 'node:test'
import { pathToFileURL } from 'node:url'
import YAML from 'yaml'
import { launch } from '../src/audit/launch.ts'
import { buildPage } from '../src/cli/build.ts'
import { checkRecord } from '../src/cli/check.ts'
import { formatProblem } from '../src/record/problems.ts'
import type { FlowView, PayloadView } from '../src/view/model.ts'
import { buildView, keptPlace } from '../src/view/model.ts'
import { foldedText, foldLines } from '../src/view/payload.ts'
import { renderText } from '../src/view/text.ts'
import type { LooseRecord } from './support.ts'
import {
  at,
  FIXTURE_INVENTED,
  fixtureRepo,
  minimalRecord,
  page,
  topPage,
  tmpDir,
  writeRecord,
  ZERO_SHA,
  inPage,
} from './support.ts'

/*
 * Lenses and payloads on a flow: what `check` refuses, what the view model works out, what
 * `read` prints, and what the page does when a lens is picked and a mark is clicked. The
 * page tests need a browser, and skip without one.
 */

/** A top claim whose flow runs `a → b → c`, with a loop `c → a` and a fork `a → d`. */
function flowing(commit: string, flow: Record<string, unknown>): LooseRecord {
  return {
    ...minimalRecord(commit),
    body: [
      {
        type: 'flow',
        steps: ['a', 'b', 'c', 'd'],
        hops: [
          { from: 'a', to: 'b' },
          { from: 'b', to: 'c' },
          { from: 'c', to: 'a', label: 'again' },
          { from: 'a', to: 'd' },
        ],
        ...flow,
      },
    ],
    claims: ['a', 'b', 'c', 'd'].map((id) => ({ id, title: `Step ${id}`, line: 'Does its part.' })),
  }
}

/** `a → b → c → d` with a loop `c → a`, and no fork: a flow with no lenses may draw it. */
const LOOPING = [
  { from: 'a', to: 'b' },
  { from: 'b', to: 'c' },
  { from: 'c', to: 'a', label: 'again' },
  { from: 'c', to: 'd' },
]

/** A top claim whose flow forks at `s` and rejoins at `e`: `s → x → e`, and `s → e`. */
function rejoining(commit: string, flow: Record<string, unknown>): LooseRecord {
  return {
    ...minimalRecord(commit),
    body: [
      {
        type: 'flow',
        steps: ['s', 'x', 'e'],
        hops: [
          { from: 's', to: 'x', label: 'fits' },
          { from: 'x', to: 'e' },
          { from: 's', to: 'e', label: 'too big' },
        ],
        ...flow,
      },
    ],
    claims: ['s', 'x', 'e'].map((id) => ({ id, title: `Step ${id}`, line: 'Does its part.' })),
  }
}

/** A top claim whose flow is a fan: `o` hands its value to `r1`, `r2` and `r3`. */
function fanning(commit: string, flow: Record<string, unknown>): LooseRecord {
  const readers = ['r1', 'r2', 'r3']
  return {
    ...minimalRecord(commit),
    body: [
      {
        type: 'flow',
        steps: ['o', ...readers],
        hops: readers.map((to) => ({ from: 'o', to })),
        ...flow,
      },
    ],
    claims: ['o', ...readers].map((id) => ({ id, title: `Step ${id}`, line: 'Reads it.' })),
  }
}

/** A fan lens over every reader, whose payload reaches `r1` and `r3` only. */
const fanLensed = (lens: Record<string, unknown> = {}) =>
  written(
    fanning(ZERO_SHA, {
      lenses: [{ name: 'two', steps: ['r1', 'r2', 'r3'], payload: 'payloads/p.yaml', ...lens }],
    }),
    { 'payloads/p.yaml': { stages: [{ step: 'r1' }, { step: 'r3' }] } },
  )

/** The record written, with each payload file beside its `index.md`. */
function written(record: LooseRecord, files: Record<string, unknown> = {}): string {
  const folder = writeRecord(tmpDir('lens'), record)
  for (const [name, body] of Object.entries(files)) {
    const file = path.join(folder, name)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, typeof body === 'string' ? body : YAML.stringify(body))
  }
  return folder
}

const errors = (folder: string): string[] =>
  checkRecord(folder)
    .problems.filter((p) => p.level === 'error')
    .map(formatProblem)

const PAYLOAD = {
  input: { value: '`n: 0`', data: { n: 0, seen: [] } },
  stages: [
    { step: 'a', does: 'counts', data: { n: 1, seen: [] } },
    { step: 'b', data: { n: 1, seen: ['b'] } },
    { step: 'c' },
    { step: 'a', does: 'counts again', data: { n: 2, seen: ['b'] } },
  ],
  outcome: 'two passes',
}

const lensed = (payload: unknown = PAYLOAD) =>
  written(
    flowing(ZERO_SHA, {
      lenses: [
        { name: 'round the loop', steps: ['a', 'b', 'c'], payload: 'payloads/loop.yaml' },
        { name: 'straight out', steps: ['a', 'd'] },
      ],
    }),
    { 'payloads/loop.yaml': payload },
  )

function flowOf(folder: string): FlowView {
  const checked = checkRecord(folder)
  assert.ok(checked.ok, JSON.stringify(checked.problems))
  const view = buildView(checked.record, null, Object.fromEntries(checked.payloads))
  const block = topPage(view).body.find((b) => b.kind === 'flow')
  assert.ok(block?.kind === 'flow')
  return block.flow
}

const payloadOf = (flow: FlowView): PayloadView => {
  const p = at(flow.lenses, 0).payload
  assert.ok(p !== null)
  return p
}

/** What `check` says of a reference that names no claim. */
const says = (words: string, id: string) =>
  `"[${words}](#${id})" names no claim in this record: "${id}" is not a claim's id`

describe('lenses and payloads in check', () => {
  it('accepts lenses with a payload, and the invented record’s', () => {
    assert.deepEqual(errors(lensed()), [])
    assert.deepEqual(errors(FIXTURE_INVENTED), [])
  })

  it('names a missing payload file at the field that names it', () => {
    const folder = written(
      flowing(ZERO_SHA, { lenses: [{ name: 'l', steps: ['a'], payload: 'payloads/none.yaml' }] }),
    )
    const [problem = ''] = errors(folder)
    assert.match(problem, /^index\.md:\d+ {2}lenses\[0\]\.payload: no file at payloads\/none\.yaml/)
  })

  it('refuses a payload beside lenses, at the flow’s `payload`', () => {
    const folder = written(
      flowing(ZERO_SHA, {
        payload: 'payloads/loop.yaml',
        lenses: [{ name: 'l', steps: ['a'] }],
      }),
      { 'payloads/loop.yaml': PAYLOAD },
    )
    assert.ok(
      errors(folder).some((e) =>
        /^index\.md:\d+ {2}payload: a flow with `lenses` has no payload of its own/.test(e),
      ),
    )
  })

  it('refuses a lens step that is not a step, and a lens named twice', () => {
    const folder = written(
      flowing(ZERO_SHA, {
        lenses: [
          { name: 'l', steps: ['a', 'x'] },
          { name: 'l', steps: ['a'] },
        ],
      }),
    )
    const found = errors(folder)
    assert.ok(
      found.some((e) => e.includes('lenses[0].steps[1]: "x" is not a step of this flow')),
      found.join('\n'),
    )
    assert.ok(
      found.some((e) => e.includes('lenses[1].name: "l" is already a lens of this flow')),
      found.join('\n'),
    )
  })

  it('refuses a lens hop the flow does not have, one named twice, and one leaving the lens', () => {
    const folder = written(
      flowing(ZERO_SHA, {
        lenses: [
          {
            name: 'l',
            steps: ['a', 'b'],
            hops: [
              { from: 'b', to: 'a' },
              { from: 'a', to: 'b' },
              { from: 'a', to: 'b' },
              { from: 'a', to: 'd' },
            ],
          },
        ],
      }),
    )
    const found = errors(folder).map((e) => e.replace(/^index\.md:\d+ {2}/, ''))
    assert.deepEqual(found, [
      'lenses[0].hops[0]: "b" → "a" is not a hop of this flow',
      'lenses[0].hops[2]: "a" → "b" is already in this lens',
      'lenses[0].hops[3]: "d" is not one of this lens\'s steps',
    ])
  })

  it('refuses a stage whose hop in is not one its lens lists', () => {
    const folder = written(
      rejoining(ZERO_SHA, {
        lenses: [
          {
            name: 'fits',
            steps: ['s', 'x', 'e'],
            hops: [{ from: 's', to: 'x' }],
            payload: 'payloads/p.yaml',
          },
        ],
      }),
      { 'payloads/p.yaml': { stages: [{ step: 's' }, { step: 'x' }, { step: 'e' }] } },
    )
    assert.deepEqual(errors(folder), [
      'payloads/p.yaml:4  stages[2].step: "x" → "e" is not a hop of the lens "fits", which carries this payload',
    ])
  })

  it('on a fan, refuses a lens listing hops that leaves out the hop from the start to a stage', () => {
    assert.deepEqual(errors(fanLensed({ hops: [{ from: 'o', to: 'r1' }] })), [
      'payloads/p.yaml:3  stages[1].step: "o" → "r3" is not a hop of the lens "two", which carries this payload',
    ])
    const both = [
      { from: 'o', to: 'r1' },
      { from: 'o', to: 'r3' },
    ]
    assert.deepEqual(errors(fanLensed({ hops: both })), [])
  })

  it('refuses a stage outside its lens, at its line in the payload file', () => {
    const payload = { stages: [{ step: 'a' }, { step: 'd' }] }
    const found = errors(lensed(payload))
    assert.deepEqual(found, [
      'payloads/loop.yaml:3  stages[1].step: "d" is not in the lens "round the loop", which carries this payload',
    ])
  })

  it('refuses a stage no hop from an earlier stage reaches', () => {
    const payload = { stages: [{ step: 'a' }, { step: 'c' }] }
    const found = errors(lensed(payload))
    assert.equal(found.length, 1)
    assert.match(
      at(found, 0),
      /^payloads\/loop\.yaml:3 {2}stages\[1\]\.step: no hop from an earlier stage’s step reaches "c"/,
    )
  })

  it('names a reference to no claim in a payload file, at its field’s line there', () => {
    const payload = [
      'input:',
      '  value: from [nowhere](#no.input)',
      'stages:',
      '  - step: a',
      '    does: counts, as [step b](#b) says and [gone](#no.does) does not',
      '    value: see [it](#no.value)',
      '  - step: b',
      'outcome: ends at [the end](#no.outcome)',
      '',
    ].join('\n')
    assert.deepEqual(errors(lensed(payload)), [
      `payloads/loop.yaml:2  input.value: ${says('nowhere', 'no.input')}`,
      `payloads/loop.yaml:5  stages[0].does: ${says('gone', 'no.does')}`,
      `payloads/loop.yaml:6  stages[0].value: ${says('it', 'no.value')}`,
      `payloads/loop.yaml:8  outcome: ${says('the end', 'no.outcome')}`,
    ])
  })

  it('checks a payload file two lenses name once', () => {
    const folder = written(
      flowing(ZERO_SHA, {
        lenses: [
          { name: 'one', steps: ['a', 'b'], payload: 'payloads/p.yaml' },
          { name: 'two', steps: ['a', 'b', 'c'], payload: 'payloads/p.yaml' },
        ],
      }),
      { 'payloads/p.yaml': { stages: [{ step: 'a', does: '[x](#no.such)' }] } },
    )
    assert.equal(errors(folder).filter((e) => e.includes('no.such')).length, 1)
  })

  it('names a payload file’s own fields at their lines', () => {
    const found = errors(lensed('stages:\n  - step: a\n    note: extra\n'))
    assert.deepEqual(found, ['payloads/loop.yaml:3  stages[0].note: not a field here'])
  })

  it('takes a payload on a flow with no lenses, over the whole flow', () => {
    // No fork: a flow that forks has lenses.
    const folder = written(flowing(ZERO_SHA, { hops: LOOPING, payload: 'payloads/loop.yaml' }), {
      'payloads/loop.yaml': { stages: [{ step: 'a' }, { step: 'b' }] },
    })
    assert.deepEqual(errors(folder), [])
    const flow = flowOf(folder)
    assert.equal(flow.named, false)
    assert.equal(at(flow.lenses, 0).name, null)
    assert.deepEqual(
      payloadOf(flow).stages.map((s) => s.from),
      ['in', 0],
    )
  })
})

describe('lenses and payloads in the view model', () => {
  it('lights a lens’s hops, puts START at its first step and END where no lit hop leaves', () => {
    const flow = flowOf(lensed())
    const loop = at(flow.lenses, 0)
    const straight = at(flow.lenses, 1)
    assert.deepEqual(loop.steps, ['a', 'b', 'c'])
    assert.equal(loop.start, 'a')
    // `c` leaves by the loop back to `a`, which is lit, so the loop has no end.
    assert.deepEqual(loop.ends, [])
    assert.deepEqual([...straight.hops], ['a\nd'])
    assert.deepEqual(straight.ends, ['d'])
  })

  it('lights the hops a lens lists, else its payload’s, else those with both ends lit', () => {
    const folder = written(
      rejoining(ZERO_SHA, {
        lenses: [
          { name: 'listed', steps: ['s', 'x', 'e'], hops: [{ from: 's', to: 'x' }] },
          { name: 'carried', steps: ['s', 'x', 'e'], payload: 'payloads/p.yaml' },
          // Lighting `s`, `x` and `e` by their ends would take both ways out of `s`, which
          // `check` refuses; the side not through `x` lights by its ends alone.
          { name: 'both ends', steps: ['s', 'e'] },
        ],
      }),
      { 'payloads/p.yaml': { stages: [{ step: 's' }, { step: 'x' }, { step: 'e' }] } },
    )
    const flow = flowOf(folder)
    const [listed, carried, both] = [0, 1, 2].map((i) => at(flow.lenses, i))
    assert.deepEqual([...(listed?.hops ?? [])], ['s\nx'])
    // A step no lit hop leaves ends the lens, so the listed lens ends at `x` and at `e`.
    assert.deepEqual(listed?.ends, ['x', 'e'])
    assert.deepEqual([...(carried?.hops ?? [])], ['s\nx', 'x\ne'])
    assert.deepEqual([...(both?.hops ?? [])], ['s\ne'])
  })

  it('takes no hop in from the start for a lens past it: its payload enters at its first stage', () => {
    const past = (lens: Record<string, unknown>) =>
      written(
        rejoining(ZERO_SHA, {
          lenses: [{ name: 'from x', steps: ['x', 'e'], payload: 'payloads/p.yaml', ...lens }],
        }),
        { 'payloads/p.yaml': { stages: [{ step: 'x' }, { step: 'e' }] } },
      )
    const listed = past({ hops: [{ from: 'x', to: 'e' }] })
    assert.deepEqual(errors(listed), [])
    const carried = past({})
    assert.deepEqual(errors(carried), [])
    // `s` is faded, so no hop out of it is lit, listed or carried.
    for (const folder of [listed, carried]) {
      const lens = at(flowOf(folder).lenses, 0)
      assert.deepEqual([...lens.hops], ['x\ne'])
      assert.equal(lens.start, 'x')
      assert.deepEqual(lens.ends, ['e'])
    }
  })

  it('lights a fan lens’s hops from the start to each reader its payload reaches, and no other', () => {
    const lens = at(flowOf(fanLensed()).lenses, 0)
    // `r2` is lit, but the payload never reaches it, so the hop to it stays faded.
    assert.deepEqual(lens.steps, ['o', 'r1', 'r2', 'r3'])
    assert.deepEqual([...lens.hops], ['o\nr1', 'o\nr3'])
  })

  it('lights every hop of the whole flow’s lens, whatever its payload takes', () => {
    const folder = written(flowing(ZERO_SHA, { hops: LOOPING, payload: 'payloads/p.yaml' }), {
      'payloads/p.yaml': { stages: [{ step: 'a' }, { step: 'b' }] },
    })
    assert.equal(at(flowOf(folder).lenses, 0).hops.size, 4)
  })

  it('diffs each stage against the one it came from, and counts passes round a loop', () => {
    const p = payloadOf(flowOf(lensed()))
    assert.deepEqual(
      p.stages.map((s) => [s.step, s.pass, s.from, s.diff.kind]),
      [
        ['a', 1, 'in', 'changed'],
        ['b', 1, 0, 'changed'],
        ['c', 1, 1, 'unchanged'],
        ['a', 2, 2, 'changed'],
      ],
    )
    assert.equal(p.input?.diff.kind, 'whole')
  })

  it('diffs a fan’s readers against the input, since no reader hands the value on', () => {
    const fan = flowOf(fanLensed())
    assert.equal(fan.shape, 'fan')
    assert.equal(at(fan.lenses, 0).start, null)
    assert.deepEqual(
      payloadOf(fan).stages.map((s) => s.from),
      ['in', 'in'],
    )
  })

  it('lights a fan’s start under every lens, even one that names a single reader', () => {
    const checked = checkRecord(FIXTURE_INVENTED)
    assert.ok(checked.ok)
    const view = buildView(checked.record, null, Object.fromEntries(checked.payloads))
    const block = page(view, 'readers').body.find((b) => b.kind === 'flow')
    assert.ok(block?.kind === 'flow')
    assert.deepEqual(at(block.flow.lenses, 1).steps, ["envelope.type = 'stuck'", 'readers.notify'])
  })
})

/** A payload scored at `a` as a table, the scores changed at `b`, and `c` passing it on. */
const SCORED = {
  stages: [
    {
      step: 'a',
      table: {
        columns: ['candidate', 'score', 'kept'],
        rows: [
          ['answer 1', 0.88, 'kept'],
          ['chunk 1', 0.2, 'dropped'],
        ],
      },
    },
    {
      step: 'b',
      table: {
        columns: ['candidate', 'score', 'kept'],
        rows: [
          ['answer 1', 0.88, 'kept'],
          ['chunk 1', 0.6, 'kept'],
        ],
      },
    },
    { step: 'c' },
  ],
}

describe('a payload stage written as a table', () => {
  it('draws a row per candidate and a column per score, each cell against the table before', () => {
    const p = payloadOf(flowOf(lensed(SCORED)))
    const first = at(p.stages, 0)
    assert.deepEqual(first.table, {
      heading: 'candidate',
      columns: [
        { name: 'score', numeric: true },
        { name: 'kept', numeric: false },
      ],
      // Nothing before it to differ from, so nothing is marked.
      rows: [
        {
          name: 'answer 1',
          cells: [
            { text: '0.88', changed: false },
            { text: 'kept', changed: false },
          ],
        },
        {
          name: 'chunk 1',
          cells: [
            { text: '0.2', changed: false },
            { text: 'dropped', changed: false },
          ],
        },
      ],
    })
    assert.deepEqual(
      at(p.stages, 1).table?.rows.map((r) => r.cells.map((c) => c.changed)),
      [
        [false, false],
        [true, true],
      ],
    )
    // A table is the stage's payload: there is no data beside it to call unchanged.
    assert.equal(first.diff.kind, 'none')
    assert.equal(at(p.stages, 2).table, null)
  })

  it('prints the same table in `read`, what changed in ⟦ ⟧', () => {
    const checked = checkRecord(lensed(SCORED))
    assert.ok(checked.ok)
    const text = renderText(buildView(checked.record, null, Object.fromEntries(checked.payloads)))
    assert.ok(
      text.includes(
        inPage(
          [
            '    payload · after step 3',
            '      table, what changed in ⟦ ⟧',
            '        | candidate | score | kept |',
            '        | answer 1 | 0.88 | kept |',
            '        | chunk 1 | ⟦0.6⟧ | ⟦kept⟧ |',
          ].join('\n'),
        ),
      ),
      text,
    )
  })

  it('refuses a table beside `data`, a row of the wrong width, and a row or column twice', () => {
    const table = {
      columns: ['candidate', 'score', 'score'],
      rows: [
        ['a', 1],
        ['a', 1, 2],
      ],
    }
    const found = errors(lensed({ stages: [{ step: 'a', data: { n: 1 }, table }] }))
    assert.deepEqual(
      found.map((e) => e.replace(/^payloads\/loop\.yaml:\d+ {2}/, '')),
      [
        'stages[0].table: a stage has `data` or a `table`, not both',
        'stages[0].table.columns[2]: column "score" is written twice',
        'stages[0].table.rows[0]: this row has 2 cells, and the table has 3 columns',
        'stages[0].table.rows[1]: row "a" is written twice',
      ],
    )
  })
})

/** A lens over `steps`, with nothing else lit. */
const lens = (steps: string[]) => ({
  name: null,
  steps,
  hops: new Set<string>(),
  start: null,
  ends: [],
  payload: null,
  again: new Map(),
})

describe('switching lenses', () => {
  const exact = lens(['score', 'applies?', 'exact'])
  const near = lens(['score', 'applies?', 'kept?', 'near'])

  it('leaves a reader past the shared steps where the two lenses part', () => {
    assert.equal(keptPlace(exact, near, 'exact'), 'kept?')
    assert.equal(keptPlace(near, exact, 'near'), 'exact')
  })

  it('leaves a reader still among the shared steps where they are', () => {
    assert.equal(keptPlace(exact, near, 'applies?'), 'applies?')
  })

  it('starts over at the top when the lenses share no first step, or nothing is being read', () => {
    assert.equal(keptPlace(exact, lens(['other', 'exact']), 'exact'), null)
    assert.equal(keptPlace(exact, near, null), null)
  })
})

describe('lenses and payloads in read', () => {
  it('prints each lens, START and END, and its payload as the lens’s column reads it', () => {
    const flow = flowOf(lensed())
    const checked = checkRecord(lensed())
    assert.ok(checked.ok)
    const text = renderText(buildView(checked.record, null, Object.fromEntries(checked.payloads)))
    assert.ok(text.includes('Flow · 4 steps · 2 lenses · branching, drawn as Split'), text)
    assert.ok(
      text.includes(
        '  Lens round the loop (picked on open) · steps 1, 3, 4 · hops 1 → 3, 3 → 4, 4 → 1 · START step 1 · payload',
      ),
      text,
    )
    assert.ok(
      text.includes('  Lens straight out · steps 1, 2 · hops 1 → 2 · START step 1 · END step 2'),
      text,
    )
    // The lens's column as one list: START and the input, each step with its stage, the step
    // the loop comes round to as a back-line with its stage, then OUT. No pass is named.
    assert.ok(text.includes(inPage('Payload · lens round the loop\n  START\n')), text)
    assert.ok(text.includes(inPage('  Step 4  c\n    payload · after step 4\n')), text)
    assert.ok(text.includes(inPage('  Step 1  a  ↑\n    payload · after step 1\n')), text)
    assert.ok(!/pass \d/.test(text), text)
    assert.ok(text.includes('      payload unchanged by this step'), text)
    assert.ok(text.includes('  OUT · two passes'), text)
    // The lines `read` prints for a stage are the view model's own fold of its diff.
    const stage = at(payloadOf(flow).stages, 1)
    assert.ok(stage.diff.kind === 'changed')
    const folded = foldLines(stage.diff.lines).map((l) =>
      'skipped' in l
        ? `      ${foldedText(l)}`
        : `      ${l.mark === 'add' ? '+' : l.mark === 'del' ? '-' : ' '} ${l.text}`,
    )
    const block = [`  Step 3  b`, `    payload · after step 3`, ...folded].join('\n')
    assert.ok(text.includes(inPage(block)), `${block}\n---\n${text}`)
  })

  it('prints START and END among the steps of a flow with no lenses', () => {
    const checked = checkRecord(written(flowing(ZERO_SHA, { hops: LOOPING })))
    assert.ok(checked.ok, JSON.stringify(checked.problems))
    const text = renderText(buildView(checked.record, null, {}))
    assert.ok(text.includes('  START → step 1\n'), text)
    assert.ok(/Step 4 of 4 {2}d[^\n]*\n {8}→ END\n/.test(text), text)
  })

  it('folds a long run of unchanged lines into its count, keeping two either side', () => {
    const lines = Array.from({ length: 12 }, (_, i) => ({
      text: `l${i}`,
      mark: i === 6 ? ('add' as const) : ('same' as const),
    }))
    const folded = foldLines(lines)
    assert.deepEqual(
      folded.map((l) => ('skipped' in l ? foldedText(l) : l.text)),
      ['⋯ 4 unchanged lines', 'l4', 'l5', 'l6', 'l7', 'l8', '⋯ 3 unchanged lines'],
    )
  })
})

const browser = await launch().catch(() => null)
const skip = browser === null ? 'no browser launches: npx playwright install chromium' : false
after(async () => {
  await browser?.close()
})

/** The lensed flow built as a page; `under`, markdown under the flow to scroll into. */
function builtLensed(under: string[] = []): string {
  const { repo, commit } = fixtureRepo()
  const dir = tmpDir('lens-page')
  const flowed = flowing(commit, {
    lenses: [
      { name: 'round the loop', steps: ['a', 'b', 'c'], payload: 'payloads/loop.yaml' },
      { name: 'straight out', steps: ['a', 'd'] },
    ],
  })
  const record = { ...flowed, body: [...(flowed.body ?? []), ...under] }
  const folder = writeRecord(dir, record)
  fs.mkdirSync(path.join(folder, 'payloads'))
  fs.writeFileSync(path.join(folder, 'payloads', 'loop.yaml'), YAML.stringify(PAYLOAD))
  const out = path.join(dir, 'page.html')
  const log = mock.method(console, 'log', () => undefined)
  try {
    buildPage({ record: folder, repo, out })
  } finally {
    log.mock.restore()
  }
  return out
}

describe('lenses and payloads on the page', () => {
  it(
    'draws only the picked lens’s steps, each stage under its row, and the loop as one list',
    { skip },
    async () => {
      if (browser === null) throw new Error('unreachable: the test is skipped')
      const tab = await browser.newPage({ viewport: { width: 1280, height: 900 } })
      try {
        await tab.goto(pathToFileURL(builtLensed()).href)
        await tab.locator('[data-map]').waitFor()
        const opacity = async (id: string) =>
          Number(
            await tab.evaluate(
              `getComputedStyle(document.querySelector('[data-map] [data-station="${id}"]')).opacity`,
            ),
          )
        assert.equal(await opacity('a'), 1)
        assert.ok((await opacity('d')) < 0.5)
        const column = async () =>
          tab.evaluate(
            `[...document.querySelectorAll('article[data-step]')].map((e) => e.dataset.step).join(' ')`,
          )
        assert.equal(await column(), 'a b c')
        // Every stage under its step, the input under START, and nothing opens a sheet.
        assert.equal(await tab.locator('[data-stage]').count(), 5)
        assert.equal(await tab.locator('[data-payload-mark], [data-payload-sheet]').count(), 0)
        assert.match(
          await tab.locator('article[data-step="c"]').innerText(),
          /payload unchanged by this step/,
        )
        // Round the loop the column reads on with nothing between the runs: `a` again is a
        // back-line, and no pass is named anywhere.
        assert.equal(await tab.locator('[data-back-ref="a"]').count(), 1)
        assert.equal(await tab.locator('[data-pass-head], [data-pass-tag]').count(), 0)
        assert.doesNotMatch(await tab.locator('[data-flow]').innerText(), /pass \d/)
        assert.match(await tab.locator('[data-outcome]').innerText(), /two passes/)
        // Read into the second run, the map lights only it: `b` fades, and the hop back is coral.
        await tab.evaluate(
          `window.scrollBy({ top: document.querySelector('[data-back-ref="a"]').getBoundingClientRect().top - innerHeight * 0.33 + 4 })`,
        )
        await tab.waitForFunction(
          `Number(getComputedStyle(document.querySelector('[data-map] [data-station="b"]')).opacity) < 0.5`,
        )
        assert.equal(await opacity('a'), 1)
        assert.equal(
          await tab
            .locator('[data-map] [data-hop][data-from="c"][data-to="a"][data-tone="hot"]')
            .count(),
          1,
        )
        await tab.getByRole('button', { name: 'straight out' }).click()
        assert.equal(await column(), 'a d')
        assert.equal(await tab.locator('[data-stage], [data-back-ref]').count(), 0)
        assert.ok((await opacity('b')) < 0.5)
        assert.equal(await opacity('d'), 1)
      } finally {
        await tab.close()
      }
    },
  )

  it('leaves nothing behind when the lens already picked is picked again', { skip }, async () => {
    if (browser === null) throw new Error('unreachable: the test is skipped')
    const tab = await browser.newPage({ viewport: { width: 1280, height: 600 } })
    try {
      const room = Array.from({ length: 12 }, (_, i) => `A paragraph under the flow, ${i}.`)
      await tab.goto(pathToFileURL(builtLensed(room)).href)
      await tab.locator('[data-map]').waitFor()
      const top = async (id: string) =>
        Number(
          await tab.evaluate(
            `document.querySelector('article[data-step="${id}"]').getBoundingClientRect().top`,
          ),
        )
      const line = 600 * 0.33
      // The reader is at `a`, which both lenses share, and picks the lens already picked.
      await tab.evaluate(`window.scrollBy({ top: ${(await top('a')) - line + 20} })`)
      const y = Number(await tab.evaluate('window.scrollY'))
      await tab.getByRole('button', { name: 'round the loop' }).click()
      assert.equal(Number(await tab.evaluate('window.scrollY')), y)
      /*
       * A link to `d` switches the lens itself, and the page takes the reader to it. A pick
       * left behind by the click would also scroll `a` to the line, the instant scroll a
       * lens switch makes. Scroll events come once a frame, so the calls are what is seen.
       */
      await tab.evaluate(`{
        const by = window.scrollBy.bind(window)
        window.instant = 0
        window.scrollBy = (o) => {
          if (o?.behavior === 'instant') window.instant++
          by(o)
        }
      }`)
      await tab.evaluate(`window.location.hash = 'd'`)
      await tab.locator('article[data-step="d"]').waitFor()
      await tab.waitForTimeout(600)
      assert.equal(await tab.evaluate('window.instant'), 0)
      assert.ok(Math.abs((await top('d')) - (line - 8)) < 2)
    } finally {
      await tab.close()
    }
  })

  it(
    'leaves a reader past the shared first step at the step where the lenses part',
    { skip },
    async () => {
      if (browser === null) throw new Error('unreachable: the test is skipped')
      const tab = await browser.newPage({ viewport: { width: 1280, height: 600 } })
      try {
        // Room under the flow, so `d` can be scrolled to the reading line.
        const room = Array.from({ length: 12 }, (_, i) => `A paragraph under the flow, ${i}.`)
        await tab.goto(pathToFileURL(builtLensed(room)).href)
        await tab.locator('[data-map]').waitFor()
        const top = async (id: string) =>
          Number(
            await tab.evaluate(
              `document.querySelector('article[data-step="${id}"]').getBoundingClientRect().top`,
            ),
          )
        const line = 600 * 0.33
        // Read on to `c`, past `a`, the one step the two lenses share.
        await tab.evaluate(`window.scrollBy({ top: ${(await top('c')) - line + 8} })`)
        assert.ok((await top('a')) < line)
        await tab.getByRole('button', { name: 'straight out' }).click()
        await tab.locator('article[data-step="d"]').waitFor()
        // `d` is where the reader is left, just over the reading line, not back at `a`.
        const d = await top('d')
        assert.ok(Math.abs(d - (line - 8)) < 2, `d at ${d}, the line at ${line}`)
      } finally {
        await tab.close()
      }
    },
  )
})
