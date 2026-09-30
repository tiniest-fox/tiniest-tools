import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { checkRecord } from '../src/cli/check.ts'
import { hunksOf } from '../src/git/hunks.ts'
import { namedHunks } from '../src/html/page.ts'
import { CODE_STATION_W, layoutMap, STATION, stationHeight } from '../src/page/map.ts'
import { coverage } from '../src/record/coverage.ts'
import { loadRecord } from '../src/record/load.ts'
import { formatProblem } from '../src/record/problems.ts'
import type { BodyBlock, FlowView, View } from '../src/view/model.ts'
import { buildView } from '../src/view/model.ts'
import { renderText } from '../src/view/text.ts'
import type { LooseClaim, LooseRecord } from './support.ts'
import {
  at,
  fixtureRepo,
  minimalRecord,
  page,
  tmpDir,
  writeRecord,
  ZERO_SHA,
  inPage,
} from './support.ts'

/*
 * The three code forms: a snippet, an annotated snippet and a flow step's code. `a.txt#1`
 * in the fixture repository is eight lines: `a line 2` to `a line 4`, `-a line 5`,
 * `+a line 5 changed`, then `a line 6` to `a line 8`.
 */

const errors = (folder: string): string[] =>
  checkRecord(folder)
    .problems.filter((p) => p.level === 'error')
    .map(formatProblem)

/** A claim `c` whose body is `body`, with supporting claims `x`, `y` and `z`. */
function coded(body: unknown[]): LooseClaim {
  return {
    id: 'c',
    title: 'Code',
    line: 'Shows code.',
    body,
    claims: ['x', 'y', 'z'].map((id) => ({ id, title: id.toUpperCase(), line: `Why ${id}.` })),
  }
}

const withClaim = (claim: LooseClaim, commit = ZERO_SHA): string => {
  const record: LooseRecord = minimalRecord(commit)
  record.claims.push(claim)
  return writeRecord(tmpDir('code'), record)
}

const snippet = (fields: Record<string, unknown>) => ({ type: 'snippet', ...fields })
const flow = (fields: Record<string, unknown>) => ({ type: 'flow', steps: ['x', 'y'], ...fields })

function viewWith(claim: LooseClaim): View {
  const { repo, commit } = fixtureRepo()
  const loaded = loadRecord(withClaim(claim, commit))
  assert.ok(loaded.ok)
  return buildView(loaded.record, hunksOf(repo, commit).hunks, {})
}

const snippetOn = (view: View): Extract<BodyBlock, { kind: 'snippet' }> => {
  const b = page(view, 'c').body.find((x) => x.kind === 'snippet')
  assert.ok(b?.kind === 'snippet')
  return b
}

const flowOn = (view: View): FlowView => {
  const b = page(view, 'c').body.find((x) => x.kind === 'flow')
  assert.ok(b?.kind === 'flow')
  return b.flow
}

describe('check, on code', () => {
  it('accepts a snippet of several ranges, one annotated, and a flow step’s code with key lines', () => {
    const folder = withClaim(
      coded([
        snippet({ code: ['a.txt#1:1-2,5-6', 'new.txt#1'] }),
        snippet({ code: ['a.txt#1:1-3,5'], annotations: [{ lines: '1-2', claim: 'z' }] }),
        flow({ code: { x: { lines: ['a.txt#2:1-4'], key: ['a.txt#2:2-3'] } } }),
      ]),
    )
    assert.deepEqual(errors(folder), [])
  })

  it('refuses ranges that run backwards, touch, or go back', () => {
    const folder = withClaim(
      coded([snippet({ code: ['a.txt#1:3-1', 'a.txt#1:1-2,3', 'a.txt#1:4,2'] })]),
    )
    assert.deepEqual(
      errors(folder).map((e) => e.replace(/^\S+\s+/, '')),
      [
        'code[0]: "a.txt#1:3-1" slices backwards at 3-1',
        'code[1]: "a.txt#1:1-2,3": 3 does not come after the range before it with a line left out between, so there is nothing for ⋯ to stand for',
        'code[2]: "a.txt#1:4,2": 2 does not come after the range before it with a line left out between, so there is nothing for ⋯ to stand for',
      ],
    )
  })

  it('refuses annotations on two ids, outside the slice, and naming a claim that is not free', () => {
    const folder = withClaim(
      coded([
        flow({}),
        snippet({ code: ['a.txt#1', 'a.txt#2'], annotations: [{ lines: 1, claim: 'z' }] }),
        snippet({
          code: ['a.txt#1:1-2,5'],
          annotations: [
            { lines: '2-3', claim: 'x' },
            { lines: 5, claim: 'z' },
            { lines: '3-2', claim: 'nope' },
          ],
        }),
      ]),
    )
    assert.deepEqual(
      errors(folder).map((e) => e.replace(/^\S+\s+/, '')),
      [
        'code: a snippet with `annotations` shows one hunk id, so each annotation’s lines are in it',
        'annotations[0].lines: 2-3 is not all inside the slice "a.txt#1:1-2,5"',
        'annotations[0].claim: "x" is already in this claim\'s flow',
        'annotations[1].claim: "z" is already an annotation',
        'annotations[2].lines: 3-2 runs backwards',
        'annotations[2].claim: "nope" is not one of this claim\'s supporting claims',
      ],
    )
  })

  it('refuses code for a step the flow does not have, and key lines outside the step’s lines', () => {
    const folder = withClaim(
      coded([
        flow({
          code: {
            z: { lines: ['a.txt#1'] },
            x: { lines: ['a.txt#1:1-3'], key: ['a.txt#2:1', 'a.txt#1:4'] },
          },
        }),
      ]),
    )
    assert.deepEqual(
      errors(folder).map((e) => e.replace(/^\S+\s+/, '')),
      [
        'code.z: "z" is not a step of this flow',
        "code.x.key[0]: a.txt#2 is not a hunk this step's `lines` name",
        'code.x.key[1]: "a.txt#1:4" is not all inside this step\'s `lines`',
      ],
    )
  })

  it('accepts step code of key lines alone, and refuses step code that names neither', () => {
    const folder = withClaim(coded([flow({ code: { x: { key: ['a.txt#1:5'] }, y: {} } })]))
    assert.deepEqual(
      errors(folder).map((e) => e.replace(/^\S+\s+/, '')),
      ['code.y: step code names its `lines`, its `key` lines or both'],
    )
  })

  it('resolves every code form against the commit, and counts it as naming its hunk', () => {
    const { repo, commit } = fixtureRepo()
    const folder = withClaim(
      coded([
        snippet({ code: ['new.txt#1', 'a.txt#1:1-99'] }),
        snippet({ code: ['src/b.txt#1'], annotations: [{ lines: 40, claim: 'z' }] }),
        flow({ code: { x: { lines: ['gone.txt#7'] } } }),
      ]),
      commit,
    )
    const loaded = loadRecord(folder)
    assert.ok(loaded.ok)
    const problems = coverage(loaded.record, loaded.sources, hunksOf(repo, commit))
    assert.deepEqual(
      problems
        .filter((p) => p.level === 'error')
        .map((p) => formatProblem(p).replace(/^\S+\s+/, '')),
      [
        'code[1]: a.txt#1 has 8 lines; the slice 1-99 is outside them',
        'code.x.lines[0]: no hunk gone.txt#7 in this commit',
        'annotations[0].lines: src/b.txt#1 has 4 lines; 40 is outside them',
      ],
    )
    const warned = problems.filter((p) => p.level === 'warning').map(formatProblem)
    assert.ok(!warned.some((w) => w.includes('new.txt#1')), 'a snippet names its hunk')
    assert.ok(!warned.some((w) => w.includes('src/b.txt#1')), 'an annotated snippet names its hunk')
  })
})

describe('the view, on code', () => {
  it('cuts a snippet into runs, numbered as the file numbers them', () => {
    const s = snippetOn(viewWith(coded([snippet({ code: ['a.txt#1:1-2,4-5'] })])))
    const h = at(s.code, 0)
    assert.ok(h.state === 'read')
    assert.deepEqual(
      h.runs.map((run) => run.map((l) => [l.at, l.kind, l.old, l.new])),
      [
        [
          [1, 'context', 2, 2],
          [2, 'context', 3, 3],
        ],
        [
          [4, 'removed', 5, null],
          [5, 'added', null, 5],
        ],
      ],
    )
  })

  it('draws an annotation’s claim beside the code, tagged with its file lines, and in reading order', () => {
    const view = viewWith(
      coded([
        snippet({
          code: ['a.txt#1:1-3,5'],
          annotations: [
            { lines: 5, claim: 'z' },
            { lines: '1-2', claim: 'y' },
          ],
        }),
      ]),
    )
    const s = snippetOn(view)
    assert.deepEqual(
      s.annotations.map((a) => [a.row.id, a.tag]),
      [
        ['y', 'L2–3'],
        ['z', 'L5'],
      ],
    )
    const c = page(view, 'c')
    assert.deepEqual(
      c.rows.map((r) => r.id),
      ['x'],
    )
    // x, y and z are leaves, with no page: the order shows in `read`, which lists the rows.
    assert.equal(c.flowed, false)
  })

  it('draws and reads a snippet’s annotations in the order of their lines, not the order written', () => {
    const claim = coded([
      snippet({
        code: ['a.txt#1:1-3,5'],
        annotations: [
          { lines: 5, claim: 'z' },
          { lines: '1-2', claim: 'y' },
        ],
      }),
    ])
    // Code gives each a page of its own, so the reading order shows in prev and next.
    for (const c of claim.claims ?? []) c.code = ['a.txt#2']
    const view = viewWith(claim)
    assert.deepEqual(
      snippetOn(view).annotations.map((a) => [a.row.id, a.from]),
      [
        ['y', 1],
        ['z', 5],
      ],
    )
    assert.equal(page(view, 'y').next?.page, 'z')
    assert.equal(page(view, 'z').next?.page, 'x')
  })

  it('orders annotations on the same first line by where they end, then as written, whatever their kind', () => {
    const claim = coded([
      snippet({
        code: ['a.txt#1'],
        annotations: [
          { lines: '4-6', claim: 'x' },
          { lines: 4, claim: 'y' },
          { lines: 4, claim: 'z' },
        ],
      }),
    ])
    const [x, y] = claim.claims ?? []
    if (x !== undefined) x.kind = 'risk'
    if (y !== undefined) y.kind = 'tradeoff'
    assert.deepEqual(
      snippetOn(viewWith(claim)).annotations.map((a) => a.row.id),
      ['y', 'z', 'x'],
    )
  })

  it('reads the annotated claims before the rows, when each has a page', () => {
    const claim = coded([snippet({ code: ['a.txt#1'], annotations: [{ lines: 1, claim: 'z' }] })])
    // Code makes each a claim with a page of its own, not a leaf.
    for (const c of claim.claims ?? []) c.code = ['a.txt#2']
    const view = viewWith(claim)
    assert.equal(page(view, 'z').next?.page, 'x')
    assert.equal(page(view, 'x').prev?.page, 'z')
  })

  it('gives a step its code and key lines, and leaves a step with none null', () => {
    const f = flowOn(
      viewWith(coded([flow({ code: { y: { lines: ['a.txt#1:1-5'], key: ['a.txt#1:5'] } } })])),
    )
    assert.equal(at(f.steps, 0).code, null)
    const code = at(f.steps, 1).code
    assert.ok(code !== null)
    assert.equal(code.lines.length, 1)
    const key = at(code.key, 0)
    assert.ok(key.state === 'read')
    assert.deepEqual(
      key.runs.flat().map((l) => l.text),
      ['a line 5 changed'],
    )
  })

  it('draws key lines written alone wherever the whole code would be', () => {
    const f = flowOn(viewWith(coded([flow({ code: { y: { key: ['a.txt#1:5'] } } })])))
    const code = at(f.steps, 1).code
    assert.ok(code !== null)
    assert.deepEqual(code.lines, code.key)
    const line = at(code.lines, 0)
    assert.ok(line.state === 'read')
    assert.deepEqual(
      line.runs.flat().map((l) => l.text),
      ['a line 5 changed'],
    )
  })
})

describe('read, on code', () => {
  it('prints a snippet as it opens, with ⋯ between runs and each annotation’s row', () => {
    const text = renderText(
      viewWith(
        coded([snippet({ code: ['a.txt#1:1-2,4-6'], annotations: [{ lines: 5, claim: 'z' }] })]),
      ),
    )
    const from = text.indexOf('Snippet')
    assert.equal(
      text.slice(from, text.indexOf('\n\n', from)),
      inPage(
        [
          'Snippet · annotated, 1 annotation beside the code',
          '  Code · a.txt L2–6 · diff +1 −1',
          '    2   a line 2',
          '    3   a line 3',
          '        ⋯',
          '    5 + a line 5 changed',
          '    6   a line 6',
          '  L5  z  Z — Why z.',
        ].join('\n'),
      ),
    )
  })

  it('prints a step’s code under it, its key lines marked ▸', () => {
    const text = renderText(
      viewWith(coded([flow({ code: { y: { lines: ['a.txt#1:3-6'], key: ['a.txt#1:5'] } } })])),
    )
    assert.ok(
      text.includes(
        inPage(
          [
            '    code, the station’s key lines marked ▸',
            '      Code · a.txt L4–6 · diff +1 −1',
            '          4   a line 4',
            '        ▸ 5 + a line 5 changed',
            '          6   a line 6',
          ].join('\n'),
        ),
      ),
      text,
    )
  })
})

describe('read, on key lines alone', () => {
  it('prints them as the step’s code, with nothing marked', () => {
    const text = renderText(viewWith(coded([flow({ code: { y: { key: ['a.txt#1:5'] } } })])))
    assert.ok(
      text.includes(
        inPage(
          ['    code', '      Code · a.txt L5 · diff +1 −0', '        5 + a line 5 changed'].join(
            '\n',
          ),
        ),
      ),
      text,
    )
  })
})

describe('the map, with code', () => {
  it('widens every station and grows the ones with key lines to hold them', () => {
    const claim = coded([
      {
        type: 'flow',
        steps: ['x', 'y', 'z'],
        hops: [
          { from: 'x', to: 'y' },
          { from: 'x', to: 'z' },
        ],
        code: { y: { lines: ['a.txt#1'], key: ['a.txt#1:1-2,5'] } },
      },
    ])
    const f = flowOn(viewWith(claim))
    const map = layoutMap(f)
    const by = new Map(map.stations.map((s) => [s.id, s]))
    const y = by.get('y')
    const z = by.get('z')
    assert.ok(y !== undefined && z !== undefined)
    assert.ok(map.stations.every((s) => s.w === CODE_STATION_W))
    assert.equal(z.h, STATION.h)
    // Head and rule, then three lines and a ⋯ between two runs.
    assert.equal(y.h, 61 + 11 + 4 * 15 + 2)
    assert.equal(y.h, stationHeight(at(f.steps, 1).code?.key ?? [], CODE_STATION_W))
  })

  it('keeps the plain station when no step names key lines', () => {
    const f = flowOn(viewWith(coded([flow({ code: { x: { lines: ['a.txt#1'] } } })])))
    assert.ok(layoutMap(f).stations.every((s) => s.w === STATION.w && s.h === STATION.h))
  })
})

describe('build, on code', () => {
  it('embeds the hunks a snippet and a step’s code name, and no others', () => {
    const { repo, commit } = fixtureRepo()
    const claim = coded([
      snippet({ code: ['new.txt#1'] }),
      flow({ code: { x: { lines: ['src/b.txt#1'] }, y: { key: ['gone.txt#1'] } } }),
    ])
    const loaded = loadRecord(withClaim(claim, commit))
    assert.ok(loaded.ok)
    assert.deepEqual(
      namedHunks(loaded.record, hunksOf(repo, commit).hunks).map((h) => h.id),
      ['a.txt#1', 'a.txt#2', 'gone.txt#1', 'new.txt#1', 'src/b.txt#1'],
    )
  })
})
