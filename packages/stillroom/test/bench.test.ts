import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { ExperimentView, Measure, PhaseView, TakeView } from '../src/experiment/model.ts'
import { hrefOf, parseRoute } from '../src/page/route.ts'
import { benchOf, deltasOf, deltaText, ledgerOf, stagesOf } from '../src/page/stages.ts'

const ratio = (value: number, of: number): Measure => ({
  label: 'flagged',
  type: 'ratio',
  value,
  of,
})
const count = (value: number): Measure => ({ label: 'flagged', type: 'count', value, of: null })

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
    label: id,
    created,
    from: null,
    baseline: null,
    scope: 'full',
    scopeNote: null,
    reads: [],
    stale: [],
    intent: null,
    verdict: null,
    notes: null,
    changed: null,
    measure,
    runs: [],
    exhibits: [],
    lenses: {},
    files: [],
    gold: null,
    joins: {},
  }
}

function phaseOf(
  id: string,
  takes: TakeView[],
  record: string | null,
  because: string | null = null,
): PhaseView {
  return { id, title: id, purpose: null, record, noRecordBecause: because, takes }
}

function experiment(phases: PhaseView[]): ExperimentView {
  return { name: 'x', title: 'x', asked: null, aim: null, phases, glossary: [], problems: 0 }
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

describe('deltaText', () => {
  it('moves a share in share points', () => {
    assert.equal(deltaText(ratio(16, 295), ratio(7, 283)), '+3.0 pt')
    assert.equal(deltaText(ratio(4, 295), ratio(7, 283)), '−1.1 pt')
  })

  it('moves a count in its value', () => {
    assert.equal(deltaText(count(12), count(7)), '+5')
    assert.equal(deltaText(count(7), count(7)), '±0')
  })

  it('compares nothing it cannot', () => {
    assert.equal(deltaText(count(3), ratio(3, 10)), null)
    assert.equal(deltaText(null, count(3)), null)
  })
})

describe('deltasOf', () => {
  it('reads baseline on the take of record and compares the others with it', () => {
    const p = phaseOf(
      'judge',
      [
        take('judge', 'take-1', '2026-10-02T17:00:00Z', count(2)),
        take('judge', 'take-2', '2026-10-02T18:00:00Z', count(7)),
        take('judge', 'take-3', '2026-10-02T19:00:00Z', count(12)),
      ],
      'take-2',
    )
    const [s] = stagesOf(experiment([p]))
    assert.ok(s)
    assert.deepEqual(
      ledgerOf(s).map((t) => t.id),
      ['take-2', 'take-3', 'take-1'],
    )
    assert.deepEqual(deltasOf(s), ['baseline', '+5', '−5'])
  })

  it('with no take of record, runs newest first and compares each with the next older', () => {
    const p = phaseOf(
      'judge',
      [
        take('judge', 'take-1', '2026-10-02T17:00:00Z', ratio(2, 30)),
        take('judge', 'take-2', '2026-10-02T18:00:00Z', ratio(7, 283)),
        take('judge', 'take-3', '2026-10-02T19:00:00Z', ratio(16, 295)),
      ],
      null,
      'every take was a trial',
    )
    const [s] = stagesOf(experiment([p]))
    assert.ok(s)
    assert.deepEqual(
      ledgerOf(s).map((t) => t.id),
      ['take-3', 'take-2', 'take-1'],
    )
    assert.deepEqual(deltasOf(s), ['+3.0 pt', '−4.2 pt', '—'])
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

  it('opens a phase alone at its first row: the take of record', () => {
    assert.equal(benchOf(x, null, 'judge')?.take?.id, 'take-1')
  })

  it('opens a named take, and falls back to the default for a name that matches nothing', () => {
    assert.equal(benchOf(x, 'judge/take-2', null)?.take?.id, 'take-2')
    assert.equal(benchOf(x, 'judge/take-9', null)?.take?.id, 'take-1')
    assert.equal(benchOf(x, null, 'nowhere')?.take?.id, 'take-1')
  })
})
