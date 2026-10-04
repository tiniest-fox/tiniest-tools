import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { ExperimentView, Measure, PhaseView, TakeView } from '../src/experiment/model.ts'
import { hrefOf, parseRoute } from '../src/page/route.ts'
import {
  bandOf,
  benchOf,
  deltaOf,
  measureText,
  noneKeptText,
  stagesOf,
} from '../src/page/stages.ts'

const pass = (value: number, of: number): Measure => ({ label: 'flagged', kind: 'pass', value, of })
const yielded = (value: number): Measure => ({ label: 'flagged', kind: 'yield', value, of: null })
const score = (value: number): Measure => ({ label: 'F1', kind: 'score', value, of: null })

function take(
  phase: string,
  id: string,
  created: string | null,
  measure: Measure | null,
): TakeView {
  return {
    id,
    phase,
    path: `${phase}/${id}`,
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
    overview: false,
  }
}

function phaseOf(
  id: string,
  takes: TakeView[],
  kept: string | null,
  because: string | null = null,
): PhaseView {
  return { id, title: id, purpose: null, kept, noneKeptBecause: because, findings: null, takes }
}

function experiment(phases: PhaseView[]): ExperimentView {
  return {
    name: 'x',
    title: 'x',
    asked: null,
    aim: null,
    phases,
    results: false,
    glossary: [],
    problems: 0,
  }
}

describe('parseRoute and hrefOf for the bench', () => {
  it('reads a take, a phase alone, and neither', () => {
    assert.deepEqual(parseRoute('#bench/judge/take-5'), {
      screen: 'bench',
      take: 'judge/take-5',
      phase: null,
    })
    assert.deepEqual(parseRoute('#bench/judge'), { screen: 'bench', take: null, phase: 'judge' })
    assert.deepEqual(parseRoute('#bench'), { screen: 'bench', take: null, phase: null })
    assert.deepEqual(parseRoute('#bench/'), { screen: 'bench', take: null, phase: null })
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

  it('compares nothing it cannot', () => {
    assert.equal(deltaOf(yielded(3), pass(3, 10)), null)
    assert.equal(deltaOf(null, yielded(3)), null)
  })
})

describe('bandOf', () => {
  it('lists a phase’s takes oldest first, whichever is of kept', () => {
    const p = phaseOf(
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
  it('says how many takes a phase with none kept holds, or that nothing ran', () => {
    const [none, one, two] = stagesOf(
      experiment([
        phaseOf('hand-off', [], null),
        phaseOf('rerun', [take('rerun', 'take-1', null, null)], null),
        phaseOf(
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
  const judge = phaseOf(
    'judge',
    [
      take('judge', 'take-1', '2026-10-02T17:00:00Z', null),
      take('judge', 'take-2', '2026-10-02T18:00:00Z', null),
    ],
    'take-1',
  )
  const empty = phaseOf('compare', [], null)
  const x = experiment([judge, empty])

  it('opens a phase with no takes, with no take', () => {
    assert.deepEqual(benchOf(x, null, 'compare'), { phase: empty, take: null })
  })

  it('opens a phase alone at its first row: the kept take', () => {
    assert.equal(benchOf(x, null, 'judge')?.take?.id, 'take-1')
  })

  it('opens a named take, and falls back to the default for a name that matches nothing', () => {
    assert.equal(benchOf(x, 'judge/take-2', null)?.take?.id, 'take-2')
    assert.equal(benchOf(x, 'judge/take-9', null)?.take?.id, 'take-1')
    assert.equal(benchOf(x, null, 'nowhere')?.take?.id, 'take-1')
  })
})
