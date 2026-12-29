import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type {
  ExperimentView,
  Measure,
  Run,
  StageView,
  StoredRecord,
  TakeView,
} from '../src/experiment/model.ts'
import { indexRows } from '../src/page/lookups.ts'
import { NO_ARCHIVE } from '../src/serve/archive.ts'
import { hrefOf, parseRoute } from '../src/page/route.ts'
import {
  bandOf,
  benchOf,
  deltaOf,
  measureBar,
  measureText,
  noneKeptText,
  stagesOf,
  stripOf,
  timeSpanOf,
} from '../src/page/stages.ts'

const pass = (value: number, of: number): Measure => ({ label: 'flagged', kind: 'pass', value, of })
const yielded = (value: number): Measure => ({ label: 'flagged', kind: 'yield', value, of: null })
const score = (value: number): Measure => ({ label: 'F1', kind: 'score', value, of: null })
const time = (value: number): Measure => ({ label: 'cold', kind: 'time', value, of: null })

function take(
  stage: string,
  id: string,
  created: string | null,
  measure: Measure | null,
): TakeView {
  return {
    id,
    stage,
    path: `${stage}/${id}`,
    created,
    from: null,
    baseline: null,
    kind: null,
    cut: null,
    reads: [],
    stale: [],
    intent: null,
    verdict: null,
    notes: [],
    measure,
    runs: [],
    exhibits: [],
    lenses: {},
    files: [],
    gold: null,
    joins: {},
    leftOut: [],
    overview: false,
  }
}

function stageOf(
  id: string,
  takes: TakeView[],
  kept: string | null,
  because: string | null = null,
): StageView {
  return {
    id,
    title: id,
    purpose: null,
    kept,
    noneKeptBecause: because,
    findings: null,
    unknowns: null,
    takes,
  }
}

function experiment(stages: StageView[]): ExperimentView {
  return {
    name: 'x',
    title: 'x',
    asked: null,
    aim: null,
    stages,
    results: false,
    glossary: [],
    problems: 0,
  }
}

describe('parseRoute and hrefOf for the bench', () => {
  it('reads a take, a stage alone, and neither', () => {
    assert.deepEqual(parseRoute('#bench/judge/take-5'), {
      screen: 'bench',
      take: 'judge/take-5',
      stage: null,
    })
    assert.deepEqual(parseRoute('#bench/judge'), { screen: 'bench', take: null, stage: 'judge' })
    assert.deepEqual(parseRoute('#bench'), { screen: 'bench', take: null, stage: null })
    assert.deepEqual(parseRoute('#bench/'), { screen: 'bench', take: null, stage: null })
  })

  it('writes back the address it read', () => {
    for (const hash of ['#bench/judge/take-5', '#bench/judge', '#bench'])
      assert.equal(hrefOf(parseRoute(hash)), hash)
  })
})

describe('measureText', () => {
  it('writes a ratio as value/of, cut to thousands on a card, and a score to two places', () => {
    assert.equal(measureText(pass(283, 1012)), '283/1,012')
    assert.equal(measureText(pass(283, 1012), true), '283/1.0k')
    assert.equal(measureText(yielded(12400), true), '12k')
    assert.equal(measureText(score(0.9)), '0.90')
  })

  it('writes a time in milliseconds, with places below 10 ms and in seconds from 10 s', () => {
    assert.equal(measureText(time(1033.4)), '1,033 ms')
    assert.equal(measureText(time(1.57)), '1.6 ms')
    assert.equal(measureText(time(0.42)), '0.42 ms')
    assert.equal(measureText(time(29273.4)), '29.3 s')
  })
})

describe('deltaOf', () => {
  it('moves a share in share points, uncoloured', () => {
    assert.deepEqual(deltaOf(pass(16, 295), pass(7, 283)), {
      text: '+3.0 pt',
      sign: 1,
      better: false,
    })
    assert.equal(deltaOf(pass(4, 295), pass(7, 283))?.text, '−1.1 pt')
  })

  it('moves a yield in its count and a score in its own places, which alone has a better way', () => {
    assert.equal(deltaOf(yielded(12), yielded(7))?.text, '+5')
    assert.equal(deltaOf(yielded(7), yielded(7))?.text, '±0')
    assert.deepEqual(deltaOf(score(0.86), score(0.92)), { text: '−0.06', sign: -1, better: true })
  })

  it('compares a time as a ratio, faster being better, and times within half a percent as one', () => {
    assert.deepEqual(deltaOf(time(350), time(1120)), {
      text: '3.2× faster',
      sign: 1,
      better: true,
    })
    assert.deepEqual(deltaOf(time(221), time(1.6)), { text: '138× slower', sign: -1, better: true })
    assert.equal(deltaOf(time(1.57), time(1.6))?.text, '1.02× faster')
    assert.deepEqual(deltaOf(time(1.601), time(1.6)), { text: '±1.00×', sign: 0, better: true })
  })

  it('compares nothing it cannot', () => {
    assert.equal(deltaOf(time(3), pass(3, 10)), null)
    assert.equal(deltaOf(yielded(3), pass(3, 10)), null)
    assert.equal(deltaOf(null, yielded(3)), null)
  })
})

describe('measureBar', () => {
  it('fills a time against the stage’s slowest on a log scale, and leaves one with no span empty', () => {
    const takes = [
      take('p', 'a', null, time(1.6)),
      take('p', 'b', null, time(221)),
      take('p', 'c', null, pass(1, 2)),
    ]
    const span = timeSpanOf(takes)
    assert.deepEqual(span, { fastest: 1.6, slowest: 221 })
    assert.equal(measureBar(time(221), span), 1)
    const fast = measureBar(time(1.6), span) ?? 0
    // Twice the fastest is a fifth of the bar rather than a hundredth: the fast takes stay visible.
    assert.ok(fast > 0.1 && fast < 0.2)
    assert.equal(measureBar(time(5)), null)
    assert.equal(timeSpanOf([take('p', 'c', null, pass(1, 2))]), null)
  })
})

describe('bandOf', () => {
  it('lists a stage’s takes oldest first, whichever is of kept', () => {
    const p = stageOf(
      'judge',
      [
        take('judge', 'take-2', '2026-10-02T18:00:00Z', yielded(7)),
        take('judge', 'take-3', '2026-10-02T19:00:00Z', yielded(12)),
        take('judge', 'take-1', '2026-10-02T17:00:00Z', yielded(2)),
      ],
      'take-2',
    )
    const [s] = stagesOf(experiment([p]))
    assert.ok(s)
    assert.deepEqual(
      bandOf(s).map((t) => t.id),
      ['take-1', 'take-2', 'take-3'],
    )
  })
})

describe('noneKeptText', () => {
  it('says how many takes a stage with none kept holds, or that nothing ran', () => {
    const [none, one, two] = stagesOf(
      experiment([
        stageOf('hand-off', [], null),
        stageOf('rerun', [take('rerun', 'take-1', null, null)], null),
        stageOf(
          'gold',
          [take('gold', 'take-1', null, null), take('gold', 'take-2', null, null)],
          null,
        ),
      ]),
    )
    assert.ok(none && one && two)
    assert.equal(noneKeptText(none), 'nothing run')
    assert.equal(noneKeptText(one), '1 take, none kept')
    assert.equal(noneKeptText(two), '2 takes, none kept')
  })
})

describe('benchOf', () => {
  const judge = stageOf(
    'judge',
    [
      take('judge', 'take-1', '2026-10-02T17:00:00Z', null),
      take('judge', 'take-2', '2026-10-02T18:00:00Z', null),
    ],
    'take-1',
  )
  const empty = stageOf('compare', [], null)
  const x = experiment([judge, empty])

  it('opens a stage with no takes, with no take', () => {
    assert.deepEqual(benchOf(x, null, 'compare'), { stage: empty, take: null })
  })

  it('opens a stage alone at its first row: the kept take', () => {
    assert.equal(benchOf(x, null, 'judge')?.take?.id, 'take-1')
  })

  it('opens a named take, and falls back to the default for a name that matches nothing', () => {
    assert.equal(benchOf(x, 'judge/take-2', null)?.take?.id, 'take-2')
    assert.equal(benchOf(x, 'judge/take-9', null)?.take?.id, 'take-1')
    assert.equal(benchOf(x, null, 'nowhere')?.take?.id, 'take-1')
  })
})

const ran = (
  t: TakeView,
  started: string,
  finished: string | null,
  exit: number | null,
): TakeView => {
  const run: Run = {
    n: t.runs.length + 1,
    command: 'node step.ts',
    kind: 'full',
    cut: null,
    commit: null,
    started,
    finished,
    exit,
    signal: null,
  }
  return { ...t, runs: [...t.runs, run] }
}

describe('stripOf', () => {
  const at = '2026-10-07T10:00:00Z'
  it('draws each stage by what it holds, and marks the first being worked as current', () => {
    const x = experiment([
      stageOf('a', [take('a', 'take-1', at, null)], 'take-1'),
      stageOf('b', [ran(take('b', 'take-1', at, null), at, null, null)], null),
      stageOf('c', [ran(take('c', 'take-1', at, null), at, at, 1)], null),
      stageOf('d', [take('d', 'take-1', at, null)], null),
      stageOf('e', [], null),
    ])
    assert.deepEqual(
      stripOf(x).map((s) => [s.p.id, s.tone, s.current]),
      [
        ['a', 'kept', false],
        ['b', 'running', true],
        ['c', 'failed', false],
        ['d', 'takes', false],
        ['e', 'unrun', false],
      ],
    )
  })

  it('reads a failed run as failed only when the newest take ran last and failed', () => {
    const failed = ran(take('a', 'take-1', at, null), at, at, 1)
    const fixed = ran(take('a', 'take-2', at, null), at, at, 0)
    assert.equal(stripOf(experiment([stageOf('a', [failed, fixed], null)]))[0]?.tone, 'takes')
    assert.equal(stripOf(experiment([stageOf('a', [fixed, failed], null)]))[0]?.tone, 'failed')
  })

  it('marks the first stage not started when nothing is being worked, and none when all are kept', () => {
    const kept = stageOf('a', [take('a', 'take-1', at, null)], 'take-1')
    const fresh = experiment([kept, stageOf('b', [], null), stageOf('c', [], null)])
    assert.deepEqual(
      stripOf(fresh).map((s) => s.current),
      [false, true, false],
    )
    assert.deepEqual(
      stripOf(experiment([kept])).map((s) => s.current),
      [false],
    )
  })
})

/** A record in the archive. */
const stored = (name: string, archived: string): StoredRecord => ({
  ref: `${name}@${archived}`,
  name,
  title: `${name}, ${archived}`,
  by: 'Ada',
  archived,
  stages: [],
  href: `~archive/${name}/${archived}/`,
})

describe('the index’s rows', () => {
  const named = (name: string, stages: StageView[]): ExperimentView => ({
    ...experiment(stages),
    name,
  })
  it('lists the most recent activity first, counting runs and notes, and none last', () => {
    const old = named('old', [
      stageOf('a', [take('a', 'take-1', '2026-10-01T10:00:00Z', null)], null),
    ])
    const ranLate = named('ran-late', [
      stageOf(
        'a',
        [
          ran(
            take('a', 'take-1', '2026-09-01T10:00:00Z', null),
            '2026-10-05T10:00:00Z',
            null,
            null,
          ),
        ],
        null,
      ),
    ])
    const noted = named('noted', [
      stageOf(
        'a',
        [
          {
            ...take('a', 'take-1', null, null),
            notes: [{ at: '2026-10-03T10:00:00Z', run: null, text: 'n' }],
          },
        ],
        null,
      ),
    ])
    const empty = named('empty', [])
    assert.deepEqual(
      indexRows([empty, old, noted, ranLate], null, () => []).map((x) => x.name),
      ['ran-late', 'noted', 'old', 'empty'],
    )
  })

  it('makes one row of a name both here and archived, and places the rest by when stored', () => {
    const old = named('old', [
      stageOf('a', [take('a', 'take-1', '2026-10-01T10:00:00Z', null)], null),
    ])
    const records = [
      stored('gone', '2026-10-04T10:00:00.000Z'),
      stored('old', '2026-10-03T10:00:00.000Z'),
      stored('gone', '2026-10-02T10:00:00.000Z'),
    ]
    const archive = { ...NO_ARCHIVE, state: 'ready' as const, records, kept: { old: true } }
    const rows = indexRows([old], archive, () => [])
    assert.deepEqual(
      rows.map((r) => [r.name, r.local, r.kept, r.records.length, r.href]),
      [
        ['gone', false, false, 2, '~archive/gone/2026-10-04T10:00:00.000Z/'],
        ['old', true, true, 1, 'old/'],
      ],
    )
  })
})
