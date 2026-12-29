import assert from 'node:assert/strict'
import fs from 'node:fs'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { after, before, describe, it } from 'node:test'
import { emptyBands } from '../src/experiment/cards.ts'
import { goldSetOf } from '../src/exhibit/gold.ts'
import { rowsOf } from '../src/exhibit/lens.ts'
import { readTable } from '../src/exhibit/table.ts'
import { checkExperiment } from '../src/experiment/check.ts'
import { loadExperiment } from '../src/experiment/load.ts'
import type { CardView, StageView, TakeView } from '../src/experiment/model.ts'
import { readPipeline } from '../src/experiment/pipeline.ts'
import { scaffoldTake } from '../src/experiment/take.ts'
import { PAGE_DIST } from '../src/lib/paths.ts'
import { hrefOf, parseRoute } from '../src/page/route.ts'
import { benchOf } from '../src/page/stages.ts'
import { checkCards, resolveCards } from '../src/serve/cards.ts'
import { createServer } from '../src/serve/server.ts'
import { GOLD, repoWith, snapshot } from './support.ts'

/** A run of `label/take-1` that left `stories` with this content hash, or failed. */
const run = (n: number, output: string, exit = 0): string =>
  JSON.stringify({
    command: 'stillroom run',
    kind: 'full',
    commit: null,
    started: `2026-10-0${n}T10:00:00.000Z`,
    finished: `2026-10-0${n}T10:00:05.000Z`,
    exit,
    signal: null,
    steps: [
      {
        writes: 'stories',
        kind: 'script',
        outcome: exit === 0 ? 'ran' : 'failed',
        fingerprint: 'f',
        inputs: {},
        made: exit === 0 ? n : null,
        output: exit === 0 ? output : null,
        rows: 4,
        errors: 0,
      },
    ],
  })

/**
 * The gold sample with an overview on `label/take-1`, findings on `label`, and Results: every
 * text stamped against take-1's run 1, so nothing is outdated until a test moves something.
 */
const OVERVIEW = {
  ...GOLD,
  'mite/label/stage.yaml':
    'title: Label stories\nkept: take-1\nfindings:\n  items: [Readers want sleep.]\n  as-of: label/take-1 run 1\n',
  'mite/label/gold-1/gold.yaml': 'files: gold.csv\nkey: story\npositive: ["yes"]\n',
  'mite/label/take-1/runs/1/run.json': run(1, 'aaa'),
  'mite/label/take-1/overview.yaml': `cards:
  - kind: stats
    wide: true
    stats:
      - {label: stories, count: {of: stories.csv}}
      - {label: big, count: {of: stories.csv, lens: big}}
      - {label: tune F1, score: {of: stories.csv, split: tune, metric: f1}}
  - kind: findings
    items: [Sleep is asked for most.]
    as-of: label/take-1 run 1
  - kind: scores
    of:
      - {exhibit: stories.csv, label: all rows}
      - {exhibit: stories.csv, lens: big, label: big ones}
  - kind: bar
    of: stories.csv
    by: verdict
  - kind: table
    of: stories.csv
    lens: big
`,
  'mite/results.yaml': `cards:
  - kind: text
    title: Answer
    text: Readers want sleep.
    as-of: [label/take-1 run 1]
  - kind: table
    of: score/kept/scores.jsonl
  - kind: stats
    stats:
      - {label: stories, count: {of: label/kept/stories.csv}}
  - kind: bar
    of: label/take-1/stories.csv
    by: readers
`,
}

const repo = (files: Record<string, string>): string => {
  const root = repoWith(files)
  return path.join(root, '.experiments/mite')
}

const write = (dir: string, rel: string, text: string): void => {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true })
  fs.writeFileSync(path.join(dir, rel), text)
}

const stage = (dir: string, id: string): StageView | undefined =>
  loadExperiment(dir, 'mite').view.stages.find((p) => p.id === id)

/** The marks of a file's text cards. */
const textMarks = (specs: readonly { kind: string; mark?: unknown }[] | null | undefined) =>
  (specs ?? []).flatMap((c) => ('mark' in c ? [c.mark] : []))

/** The overview's and Results' text cards' marks, and the stage's findings' mark. */
function marks(dir: string) {
  const loaded = loadExperiment(dir, 'mite')
  const text = textMarks
  return {
    overview: text(loaded.cards.overviews.get('label/take-1')),
    results: text(loaded.cards.results),
    findings: loaded.view.stages.find((p) => p.id === 'label')?.findings?.mark,
    problems: loaded.problems.map((p) => `${p.where ?? ''}: ${p.message}`),
  }
}

const current = { state: 'current', why: null }

describe('as-of', () => {
  it('leaves text stamped against the latest run current, and check quiet about it', () => {
    const dir = repo(OVERVIEW)
    const m = marks(dir)
    assert.deepEqual(m.overview, [current])
    assert.deepEqual(m.results, [current])
    assert.deepEqual(m.findings, current)
    assert.deepEqual(m.problems, [])
  })

  it('does not mark text for a re-run whose exhibits came out the same', () => {
    const dir = repo({ ...OVERVIEW, 'mite/label/take-1/runs/2/run.json': run(2, 'aaa') })
    const m = marks(dir)
    assert.deepEqual([...m.overview, ...m.results, m.findings], [current, current, current])
  })

  it('marks text after a run that changed an exhibit, naming the run and the exhibit', () => {
    const dir = repo({ ...OVERVIEW, 'mite/label/take-1/runs/2/run.json': run(2, 'bbb') })
    const m = marks(dir)
    assert.deepEqual(m.overview, [{ state: 'outdated', why: 'take-1 run 2 changed stories.jsonl' }])
    assert.deepEqual(m.findings, {
      state: 'outdated',
      why: 'label/take-1 run 2 changed stories.jsonl',
    })
    assert.deepEqual(m.results, [
      { state: 'outdated', why: 'label/take-1 run 2 changed stories.jsonl' },
    ])
    assert.ok(
      m.problems.includes(
        'mite/label/take-1/overview.yaml: cards.1: outdated, take-1 run 2 changed stories.jsonl: confirm or rewrite it, then write as-of: label/take-1 run 2',
      ),
    )
  })

  it('marks text after a failed run', () => {
    const dir = repo({ ...OVERVIEW, 'mite/label/take-1/runs/2/run.json': run(2, '', 1) })
    assert.deepEqual(marks(dir).overview, [{ state: 'outdated', why: 'take-1 run 2 failed' }])
  })

  it('marks a stage’s findings and Results when the kept take changes, but not the take’s own text', () => {
    const dir = repo({
      ...OVERVIEW,
      'mite/label/stage.yaml':
        'title: Label stories\nkept: gold-1\nfindings:\n  items: [Readers want sleep.]\n  as-of: label/take-1 run 1\n',
    })
    const m = marks(dir)
    assert.deepEqual(m.overview, [current])
    assert.deepEqual(m.findings, { state: 'outdated', why: 'label now keeps gold-1' })
    assert.deepEqual(m.results, [{ state: 'outdated', why: 'label now keeps gold-1' }])
  })

  it('warns about text with no as-of, prints the stamp, and is quiet once it is pasted', () => {
    const unstamped = OVERVIEW['mite/label/take-1/overview.yaml'].replace(
      '    as-of: label/take-1 run 1\n',
      '',
    )
    const dir = repo({ ...OVERVIEW, 'mite/label/take-1/overview.yaml': unstamped })
    const warned = checkExperiment(dir, 'mite').problems
    assert.deepEqual(
      warned.map((p) => [p.level, p.message]),
      [
        [
          'warning',
          'cards.1: no as-of, so nothing marks it once a run overtakes it; when it says what is true now, write as-of: label/take-1 run 1',
        ],
      ],
    )
    assert.deepEqual(marks(dir).overview, [{ state: 'unconfirmed', why: null }])
    write(dir, 'label/take-1/overview.yaml', OVERVIEW['mite/label/take-1/overview.yaml'])
    assert.deepEqual(checkExperiment(dir, 'mite').problems, [])
  })

  it('confirms outdated text by pasting the stamp check prints', () => {
    const dir = repo({ ...OVERVIEW, 'mite/label/take-1/runs/2/run.json': run(2, 'bbb') })
    const said = checkExperiment(dir, 'mite').problems.find(
      (p) => p.where?.endsWith('overview.yaml') === true,
    )
    const stamp = /write as-of: (.*)$/.exec(said?.message ?? '')?.[1] ?? ''
    assert.equal(stamp, 'label/take-1 run 2')
    write(
      dir,
      'label/take-1/overview.yaml',
      OVERVIEW['mite/label/take-1/overview.yaml'].replace('label/take-1 run 1', stamp),
    )
    assert.deepEqual(marks(dir).overview, [current])
  })
})

/** The cards of a take's overview, or Results, as the server draws them. */
function cards(dir: string, own: string | null): { cards: CardView[]; problems: string[] } {
  const loaded = loadExperiment(dir, 'mite')
  const specs = own === null ? loaded.cards.results : loaded.cards.overviews.get(own)
  const got = resolveCards(dir, loaded.view, specs ?? [], own)
  return { cards: got.cards, problems: got.problems.map((p) => `${p.level} ${p.at}: ${p.message}`) }
}

describe('cards', () => {
  it('counts over every row, through a lens as Exhibits does, and scores against the gold set', () => {
    const { cards: c, problems } = cards(repo(OVERVIEW), 'label/take-1')
    assert.deepEqual(problems, [])
    const stats = c.at(0)
    assert.ok(stats?.kind === 'stats')
    assert.deepEqual(
      stats.stats.map((s) => s.value),
      [
        { kind: 'count', n: 4, of: null },
        { kind: 'count', n: 2, of: 4 },
        { kind: 'score', metric: 'f1', v: 1, right: 1, keys: 2, against: 'gold.csv' },
      ],
    )
    const scores = c.at(2)
    assert.ok(scores?.kind === 'scores')
    // sleep agrees on tune and rest is no on both sides; food says yes against no on hold-out.
    assert.deepEqual(scores.lines.at(0)?.scores, [
      {
        split: 'tune',
        right: 1,
        classes: null,
        tp: 1,
        fp: 0,
        fn: 0,
        precision: 1,
        recall: 1,
        f1: 1,
        keys: 2,
        missing: 0,
      },
      {
        split: 'holdout',
        right: 0,
        classes: null,
        tp: 0,
        fp: 1,
        fn: 0,
        precision: 0,
        recall: null,
        f1: 0,
        keys: 1,
        missing: 0,
      },
    ])
    // Through the lens, rest and food have no row: each counts as a negative, and is counted.
    assert.deepEqual(
      scores.lines.at(1)?.scores.map((s) => [s.split, s.missing, s.fp]),
      [
        ['tune', 1, 0],
        ['holdout', 1, 0],
      ],
    )
    const bar = c.at(3)
    assert.ok(bar?.kind === 'bar')
    assert.deepEqual(bar.bars, [
      { label: 'yes', n: 2 },
      { label: '', n: 1 },
      { label: 'no', n: 1 },
    ])
    const table = c.at(4)
    assert.ok(table?.kind === 'table')
    assert.equal(table.table?.rows, 2)
    assert.deepEqual(table.table.gold, {
      from: 'label/gold-1',
      answer: 'verdict',
      leftOut: false,
    })
  })

  it('draws a Results card citing a stage with no kept take empty, saying so, and only notes it', () => {
    const { cards: c, problems } = cards(repo(OVERVIEW), null)
    assert.equal(c.at(1)?.error, 'score has no kept take yet, so this shows nothing')
    assert.ok(problems.includes('note cards.1: score has no kept take yet, so this shows nothing'))
    const stat = c.at(2)
    assert.ok(stat?.kind === 'stats')
    assert.equal(stat.stats.at(0)?.source, 'label/kept → take-1 · stories.csv')
  })

  it('refuses to score a table with two rows for one key, naming the key', () => {
    const dir = repo({
      ...OVERVIEW,
      'mite/label/take-1/exhibits/stories.csv':
        'story,readers,verdict\nsleep,5,yes\nsleep,2,no\nfood,1,yes\n',
    })
    const scores = cards(dir, 'label/take-1').cards.at(2)
    assert.ok(scores?.kind === 'scores')
    assert.match(scores.lines.at(0)?.error ?? '', /two rows for sleep/)
  })

  it('names the _repeat lens a scores card over a repeated call log needs', () => {
    const dir = repo({
      ...OVERVIEW,
      'mite/label/take-1/exhibits/stories.csv':
        'story,_repeat,readers,verdict\nsleep,1,5,yes\nsleep,2,5,no\nfood,1,1,yes\n',
    })
    const scores = cards(dir, 'label/take-1').cards.at(2)
    assert.ok(scores?.kind === 'scores')
    assert.match(
      scores.lines.at(0)?.error ?? '',
      /sends each row more than once, so sleep has an answer per send; score one send with a lens whose where is \{col: _repeat, op: eq, value: 1\}/,
    )
  })

  it('says what a card names that is not there, as check reports it', () => {
    const dir = repo({
      ...OVERVIEW,
      'mite/label/take-1/overview.yaml':
        'cards:\n  - {kind: bar, of: stories.csv, by: nope}\n  - {kind: table, of: missing.csv}\n  - {kind: table, of: stories.csv, lens: gone}\n',
    })
    const loaded = checkExperiment(dir, 'mite')
    assert.deepEqual(
      checkCards(dir, 'mite', loaded)
        .filter((p) => p.where === 'mite/label/take-1/overview.yaml')
        .map((p) => p.message),
      [
        'cards.0: stories.csv has no column nope',
        'cards.1: label/take-1 filed no exhibit missing.csv',
        'cards.2: label/take-1 has no lens gone on stories.csv',
      ],
    )
  })

  it('refuses a misspelt key and an unknown kind by name', () => {
    const dir = repo({
      ...OVERVIEW,
      'mite/label/take-1/overview.yaml':
        'cards:\n  - {kind: funnel, of: stories.csv}\n  - {kind: bar, of: stories.csv, by: verdict, colour: red}\n',
    })
    const said = checkExperiment(dir, 'mite').problems.filter(
      (p) => p.where?.endsWith('overview.yaml') === true,
    )
    assert.deepEqual(
      said.map((p) => p.message),
      [
        'cards.0.kind: kind is one of stats, bar, scores, flow, table, code, findings or text',
        'cards.1: Unrecognized key: "colour"',
      ],
    )
  })
})

/**
 * Four routed queries against a gold set with no split: python accepts search beside its label
 * as a list, play as one value, and food is the one miss. With `positive`, out_of_bounds is.
 */
const ALSO = {
  ...OVERVIEW,
  'mite/label/gold-1/gold.yaml': 'files: gold.jsonl\nkey: story\npositive: [out_of_bounds]\n',
  'mite/label/gold-1/exhibits/gold.jsonl': [
    { story: 'python', label: 'out_of_bounds', also: ['search'] },
    { story: 'sleep', label: 'search' },
    { story: 'food', label: 'out_of_bounds' },
    { story: 'play', label: 'keyword', also: 'search' },
  ]
    .map((r) => JSON.stringify(r))
    .join('\n'),
  'mite/label/take-1/exhibits/stories.csv':
    'story,readers,verdict\npython,1,search\nsleep,2,search\nfood,3,search\nplay,4,search\n',
  'mite/label/take-1/overview.yaml': `cards:
  - kind: stats
    stats:
      - {label: accuracy, score: {of: stories.csv, split: holdout, metric: accuracy}}
      - {label: precision, score: {of: stories.csv, split: holdout, metric: precision}}
  - kind: scores
    of:
      - {exhibit: stories.csv}
`,
}

/** The overview's cards with one more appended, as the server draws them. */
function withCard(yaml: string, files: Record<string, string> = {}) {
  const dir = repo({
    ...OVERVIEW,
    ...files,
    'mite/label/take-1/overview.yaml': `${OVERVIEW['mite/label/take-1/overview.yaml']}${yaml}`,
  })
  const got = cards(dir, 'label/take-1')
  return { dir, card: got.cards.at(-1), problems: got.problems }
}

describe('column summaries, summed bars and table columns', () => {
  it('sums up a column over every row or through a lens, nearest-rank as the Log is', () => {
    const { card, problems } = withCard(`  - kind: stats
    stats:
      - {label: median readers, summary: {of: stories.csv, column: readers, as: median}}
      - {label: all readers, summary: {of: stories.csv, column: readers, as: sum}}
      - {label: big mean, summary: {of: stories.csv, lens: big, column: readers, as: mean}}
      - {label: p99, summary: {of: stories.csv, column: readers, as: p99}}
`)
    assert.deepEqual(problems, [])
    assert.ok(card?.kind === 'stats')
    assert.deepEqual(
      card.stats.map((s) => s.value),
      [
        { kind: 'summary', as: 'median', column: 'readers', v: 3, of: 'stories.csv', lens: null },
        { kind: 'summary', as: 'sum', column: 'readers', v: 9, of: 'stories.csv', lens: null },
        { kind: 'summary', as: 'mean', column: 'readers', v: 4, of: 'stories.csv', lens: 'big' },
        { kind: 'summary', as: 'p99', column: 'readers', v: 5, of: 'stories.csv', lens: null },
      ],
    )
    assert.equal(card.stats.at(2)?.source, 'stories.csv · big')
  })

  it('says a column with no value has nothing to sum up, and refuses one holding text', () => {
    const stats = `  - kind: stats
    stats:
      - {label: none, summary: {of: stories.csv, column: verdict, as: max}}
`
    const empty = withCard(stats, {
      'mite/label/take-1/exhibits/stories.csv': 'story,readers,verdict\nsleep,5,\nfood,1,\n',
    })
    assert.ok(empty.card?.kind === 'stats')
    assert.deepEqual(empty.card.stats.at(0)?.value, {
      kind: 'summary',
      as: 'max',
      column: 'verdict',
      v: null,
      of: 'stories.csv',
      lens: null,
    })
    const text = withCard(stats)
    assert.deepEqual(text.problems, [
      'warning cards.5.stats.0: stories.csv\'s verdict on row 1 is "yes", not a number, so it cannot be summed up',
    ])
  })

  it('refuses a stat naming two of count, summary, score and measure', () => {
    const { dir } = withCard(`  - kind: stats
    stats:
      - {label: two, count: {of: stories.csv}, summary: {of: stories.csv, column: readers, as: sum}}
`)
    assert.ok(
      checkExperiment(dir, 'mite').problems.some((p) =>
        p.message.includes('a stat has one of count, summary, score or measure'),
      ),
    )
  })

  it('sums a column by another’s value, largest first, and says what over how many rows', () => {
    const { card, problems } = withCard(`  - kind: bar
    of: stories.csv
    by: verdict
    column: readers
    as: sum
`)
    assert.deepEqual(problems, [])
    assert.ok(card?.kind === 'bar')
    assert.deepEqual(card.bars, [
      { label: 'yes', n: 6 },
      { label: 'no', n: 3 },
      { label: '', n: 0 },
    ])
    assert.deepEqual(card.summary, { as: 'sum', column: 'readers', by: 'verdict', all: 9, rows: 4 })
    assert.equal(card.source, 'stories.csv · sum of readers by verdict')
  })

  it('counts rows on a bar card with neither column nor as, and refuses one without the other', () => {
    const { card } = withCard(`  - kind: bar
    of: stories.csv
    by: verdict
`)
    assert.ok(card?.kind === 'bar')
    assert.equal(card.summary, null)
    const { dir } = withCard(`  - kind: bar
    of: stories.csv
    by: verdict
    column: readers
`)
    assert.ok(
      checkExperiment(dir, 'mite').problems.some((p) =>
        p.message.includes('a bar card sums up a column with both column and as'),
      ),
    )
  })

  it('shows a table card’s columns with the key column first, and names one the exhibit lacks', () => {
    const { card, problems } = withCard(`  - kind: table
    of: stories.csv
    lens: big
    columns: [verdict]
`)
    assert.deepEqual(problems, [])
    assert.ok(card?.kind === 'table')
    assert.deepEqual(card.table?.columns, ['story', 'verdict'])
    const named = withCard(`  - kind: table
    of: stories.csv
    columns: [readers, story]
`)
    assert.ok(named.card?.kind === 'table')
    assert.deepEqual(named.card.table?.columns, ['story', 'readers'])
    const missing = withCard(`  - kind: table
    of: stories.csv
    columns: [nope]
`)
    assert.deepEqual(missing.problems, ['warning cards.5: stories.csv has no column nope'])
  })
})

/** `label`'s stage.yaml with unknowns and no findings, stamped `asOf`. */
const unknowns = (asOf: string): string =>
  `title: Label stories\nkept: take-1\nunknowns:\n  items: ["Whether **rest** is a topic."]\n  as-of: ${asOf}\n`

/** The overview's own problems as check reports them, from the loader and the cards both. */
const flowSaid = (dir: string): string[] => {
  const loaded = checkExperiment(dir, 'mite')
  return [...loaded.problems, ...checkCards(dir, 'mite', loaded)]
    .filter((p) => p.where === 'mite/label/take-1/overview.yaml')
    .map((p) => p.message)
}

/** A flow card of five steps, a to e, with these hops and paths after them. */
const flowCard = (rest: string): string => `  - kind: flow
    wide: true
    steps:
${['a', 'b', 'c', 'd', 'e'].map((n) => `      - {name: ${n}, title: Step ${n}}\n`).join('')}${rest}`

describe('flows', () => {
  it('draws a fork and a join with their labels, counts and facts, and its paths', () => {
    const { card, problems } = withCard(`  - kind: flow
    wide: true
    steps:
      - name: cheap
        title: Cheap check
        count: {of: stories.csv}
        facts: {threshold: 0.8, model: small}
      - {name: model, title: Ask the model}
      - {name: keep, title: Keep as is}
      - {name: done, title: Filed}
    hops:
      - {from: cheap, to: model, label: unsure, count: {of: stories.csv, lens: big}, facts: {why: over three readers}}
      - {from: cheap, to: keep, label: sure}
      - {from: model, to: done}
      - {from: keep, to: done}
    paths:
      - {name: model route, steps: [cheap, model, done]}
`)
    assert.deepEqual(problems, [])
    assert.ok(card?.kind === 'flow')
    assert.deepEqual(card.steps.at(0)?.count, { n: 4, says: 'stories.csv' })
    assert.deepEqual(card.steps.at(0)?.facts, [
      { label: 'threshold', text: '0.8' },
      { label: 'model', text: 'small' },
    ])
    assert.deepEqual(card.steps.at(1)?.facts, [])
    assert.deepEqual(card.hops.at(0), {
      from: 'cheap',
      to: 'model',
      label: 'unsure',
      count: { n: 2, says: 'Big ones' },
      facts: [{ label: 'why', text: 'over three readers' }],
      error: null,
    })
    assert.deepEqual(card.hops.at(1), {
      from: 'cheap',
      to: 'keep',
      label: 'sure',
      count: null,
      facts: [],
      error: null,
    })
    assert.deepEqual(card.paths, [{ name: 'model route', steps: ['cheap', 'model', 'done'] }])
  })

  it('keeps a flow with no hops a straight row, with no hops or paths sent', () => {
    const { card, problems } = withCard(
      '  - kind: flow\n    steps:\n      - {name: a, title: A, count: {of: stories.csv}}\n      - {name: b, title: B}\n',
    )
    assert.deepEqual(problems, [])
    assert.ok(card?.kind === 'flow')
    assert.deepEqual(
      card.steps.map((s) => s.name),
      ['a', 'b'],
    )
    assert.deepEqual(card.hops, [])
    assert.deepEqual(card.paths, [])
  })

  it('says a hop’s count that cannot be worked out on the hop, as check reports it', () => {
    const { card, problems } = withCard(
      flowCard(
        '    hops:\n      - {from: a, to: b, count: {of: stories.csv, lens: gone}}\n      - {from: b, to: c}\n      - {from: c, to: d}\n      - {from: d, to: e}\n',
      ),
    )
    assert.ok(card?.kind === 'flow')
    assert.equal(card.hops.at(0)?.error, 'label/take-1 has no lens gone on stories.csv')
    assert.deepEqual(problems, [
      'warning cards.5.hops.0.count: label/take-1 has no lens gone on stories.csv',
    ])
  })

  it('refuses a loop, a self-hop, a repeated hop, an unreachable step and unknown names, by field', () => {
    const { dir } = withCard(
      flowCard(`    hops:
      - {from: a, to: b}
      - {from: b, to: c}
      - {from: c, to: a}
      - {from: c, to: c}
      - {from: a, to: b}
      - {from: d, to: nowhere}
`),
    )
    assert.deepEqual(flowSaid(dir), [
      'cards.5.hops.3: a hop from c to itself is a loop',
      'cards.5.hops.4: a → b is written twice',
      'cards.5.hops.5.to: nowhere is not a step of this flow',
      'cards.5.hops: a → b → c → a is a loop; a flow forks and joins but never goes back',
      'cards.5.hops: no hop from the first step, a, reaches d, e; the first step is where the flow starts',
    ])
  })

  it('refuses a path through an unknown step or across steps no hop joins, and a repeated name', () => {
    const { dir } = withCard(
      flowCard(`    hops:
      - {from: a, to: b}
      - {from: a, to: c}
      - {from: b, to: d}
      - {from: c, to: d}
      - {from: d, to: e}
    paths:
      - {name: one, steps: [a, b, d, e]}
      - {name: one, steps: [a, c, e]}
      - {name: two, steps: [a, gone]}
`),
    )
    assert.deepEqual(flowSaid(dir), [
      'cards.5.paths.1.name: one names another path too',
      'cards.5.paths.1.steps.2: no hop goes from c to e, so the path is not a route through the flow',
      'cards.5.paths.2.steps.1: gone is not a step of this flow',
    ])
  })

  it('refuses paths on a flow without hops, and two steps of one name once hops name them', () => {
    const straight = withCard(
      '  - kind: flow\n    steps:\n      - {name: a, title: A}\n    paths:\n      - {name: p, steps: [a]}\n',
    )
    assert.deepEqual(flowSaid(straight.dir), [
      'cards.5.paths: a path lights a route through hops, and a flow without hops has one route',
    ])
    const twice = withCard(
      '  - kind: flow\n    steps:\n      - {name: a, title: A}\n      - {name: a, title: Again}\n    hops:\n      - {from: a, to: a}\n',
    )
    assert.deepEqual(flowSaid(twice.dir), [
      'cards.5.steps.1.name: a names another step too, so a hop cannot say which',
      'cards.5.hops.0: a hop from a to itself is a loop',
    ])
  })
})

describe('unknowns', () => {
  it('reads a stage’s unknowns with no findings, marked against its kept take as findings are', () => {
    const dir = repo({ ...OVERVIEW, 'mite/label/stage.yaml': unknowns('label/take-1 run 1') })
    const label = stage(dir, 'label')
    assert.ok(label !== undefined)
    assert.equal(label.findings, null)
    assert.deepEqual(label.unknowns, { items: ['Whether **rest** is a topic.'], mark: current })
    assert.deepEqual(checkExperiment(dir, 'mite').problems, [])
  })

  it('marks unknowns outdated once the kept take moves on, naming the key', () => {
    const dir = repo({
      ...OVERVIEW,
      'mite/label/stage.yaml': unknowns('label/take-1 run 1'),
      'mite/label/take-1/runs/2/run.json': run(2, 'bbb'),
    })
    assert.deepEqual(stage(dir, 'label')?.unknowns?.mark, {
      state: 'outdated',
      why: 'label/take-1 run 2 changed stories.jsonl',
    })
    assert.ok(
      checkExperiment(dir, 'mite').problems.some((p) =>
        p.message.startsWith('unknowns: outdated, label/take-1 run 2 changed stories.jsonl'),
      ),
    )
  })
})

describe('gold sets', () => {
  it('counts an answer also accepts as right in the marks, Disagrees, accuracy and binary scores alike', () => {
    const dir = repo(ALSO)
    const set = goldSetOf(path.join(dir, 'label/gold-1/exhibits/gold.jsonl'), 'jsonl', 'story')
    const table = readTable(path.join(dir, 'label/take-1/exhibits/stories.csv'), 'csv')
    const joined = rowsOf(table, null, 0, 10, {
      join: { labels: set.labels, key: 'story', answer: 'verdict' },
      filter: null,
    })
    assert.deepEqual(
      joined.marks?.map((m) => m?.agrees),
      [true, true, false, true],
    )
    assert.equal(joined.gold?.disagrees, 1)
    const { cards: c, problems } = cards(dir, 'label/take-1')
    assert.deepEqual(problems, [])
    const stats = c.at(0)
    assert.ok(stats?.kind === 'stats')
    assert.deepEqual(stats.stats.at(0)?.value, {
      kind: 'score',
      metric: 'accuracy',
      v: 0.75,
      right: 3,
      keys: 4,
      against: 'gold.jsonl',
    })
    const scores = c.at(1)
    assert.ok(scores?.kind === 'scores')
    // python's search is accepted, so it takes search's polarity and is no miss; food is.
    const s = scores.lines.at(0)?.scores.at(0)
    assert.deepEqual([s?.right, s?.tp, s?.fp, s?.fn, s?.recall], [3, 0, 0, 1, 0])
    assert.deepEqual(
      checkExperiment(dir, 'mite').problems.filter((p) => p.where?.includes('gold') === true),
      [],
    )
  })

  it('counts every label holdout when the gold set has no split column', () => {
    const scores = cards(repo(ALSO), 'label/take-1').cards.at(1)
    assert.ok(scores?.kind === 'scores')
    assert.equal(scores.lines.at(0)?.unsplit, true)
    assert.deepEqual(
      scores.lines.at(0)?.scores.map((x) => [x.split, x.keys]),
      [['holdout', 4]],
    )
  })

  it('scores a gold set with no positive label as accuracy and recall per label, in its order', () => {
    const dir = repo({ ...ALSO, 'mite/label/gold-1/gold.yaml': 'files: gold.jsonl\nkey: story\n' })
    const { cards: c, problems } = cards(dir, 'label/take-1')
    const scores = c.at(1)
    assert.ok(scores?.kind === 'scores')
    const s = scores.lines.at(0)?.scores.at(0)
    assert.equal(s?.right, 3)
    assert.equal(s.precision, null)
    assert.deepEqual(s.classes, [
      { label: 'out_of_bounds', keys: 2, right: 1 },
      { label: 'search', keys: 1, right: 1 },
      { label: 'keyword', keys: 1, right: 1 },
    ])
    const stats = c.at(0)
    assert.ok(stats?.kind === 'stats')
    assert.equal(stats.stats.at(0)?.value?.kind, 'score')
    assert.equal(stats.stats.at(1)?.value, null)
    assert.deepEqual(problems, [
      'warning cards.0.stats.1: gold.jsonl names no positive label, so it has no precision; use accuracy, or list the positive labels in its gold.yaml',
    ])
  })
})

describe('masonry bands', () => {
  it('says a band of narrow cards that leaves a column empty, and at which widths', () => {
    assert.deepEqual(emptyBands([true, false, false, false, false, true]), [])
    assert.deepEqual(emptyBands([true, false, true]), [
      'cards.1: 1 narrow card leaves a column empty at every width; group narrow cards together, or put a wide card first or last',
    ])
    assert.deepEqual(emptyBands([false, false, true, false, false, false]), [
      'cards.0 to cards.1: 2 narrow cards leave a column empty from 1280px wide (3 and 4 columns); group narrow cards together, or put a wide card first or last',
      'cards.3 to cards.5: 3 narrow cards leave a column empty from 1760px wide (4 columns); group narrow cards together, or put a wide card first or last',
    ])
    // Results' stage findings follow its last card, and fill its band.
    assert.deepEqual(emptyBands([true, false], 3), [])
  })
})

describe('kept', () => {
  it('is reserved as a take’s name, and refused in a pipeline input', () => {
    const root = repoWith(OVERVIEW)
    assert.throws(
      () => scaffoldTake(root, { experiment: 'mite', stage: 'label', take: 'kept' }, {}),
      /kept is reserved/,
    )
    const dir = path.join(root, '.experiments/mite')
    write(
      dir,
      'score/take-1/pipeline.yaml',
      'inputs:\n  s: label/kept/stories.csv\nsteps:\n  - {script: node x.mjs, reads: s, writes: t}\n',
    )
    assert.match(
      readPipeline(path.join(dir, 'score/take-1'))?.problems.join('\n') ?? '',
      /never label\/kept; only an overview or Results card follows the kept take/,
    )
    write(dir, 'label/kept/take.yaml', 'intent: x\n')
    assert.ok(
      loadExperiment(dir, 'mite').problems.some(
        (p) => p.where === 'mite/label/kept' && /kept is reserved/.test(p.message),
      ),
    )
  })
})

describe('the page’s addresses', () => {
  it('reads and writes Results and an exhibit a card opens, with its lens', () => {
    assert.deepEqual(parseRoute('#results'), { screen: 'board', tab: 'results' })
    const route = parseRoute('#bench/static/take-2/exhibits/flags.jsonl/similar')
    assert.deepEqual(route, {
      screen: 'bench',
      take: 'static/take-2',
      stage: null,
      exhibit: { name: 'flags.jsonl', lens: 'similar' },
    })
    for (const hash of [
      '#results',
      '#bench/static/take-2/exhibits/flags.jsonl',
      '#bench/static/take-2/exhibits/sub%2Fflags.jsonl/similar',
    ]) {
      assert.equal(hrefOf(parseRoute(hash)), hash)
    }
  })

  it('opens a stage with no kept take on its newest take', () => {
    const dir = repo({ ...OVERVIEW, 'mite/label/stage.yaml': 'title: Label stories\n' })
    const x = loadExperiment(dir, 'mite').view
    const newest = (stage(dir, 'label')?.takes ?? []).toSorted((a: TakeView, b: TakeView) =>
      (b.created ?? '').localeCompare(a.created ?? ''),
    )
    assert.equal(benchOf(x, null, 'label')?.take?.id, newest.at(0)?.id)
    assert.equal(benchOf(x, null, 'label')?.take?.id, 'take-1')
  })
})

describe('the overview routes', () => {
  const dir = repo(OVERVIEW)
  const server = createServer({ dir, name: 'mite', pageDir: PAGE_DIST })
  let base = ''
  before(async () => {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const address: AddressInfo | string | null = server.address()
    base = `http://127.0.0.1:${typeof address === 'object' && address !== null ? address.port : 0}`
  })
  after(() => server.close())

  it('serves an overview and Results, and changes nothing', async () => {
    const was = snapshot(dir)
    const routes = [
      '/api/overview?take=label/take-1',
      '/api/overview?take=label/gold-1',
      '/api/overview?take=../x',
      '/api/results',
    ]
    const statuses = await Promise.all(routes.map(async (r) => (await fetch(base + r)).status))
    assert.deepEqual(statuses, [200, 404, 400, 200])
    const overview: unknown = await (await fetch(`${base}/api/overview?take=label/take-1`)).json()
    assert.deepEqual(overview, cards(dir, 'label/take-1').cards)
    assert.deepEqual(snapshot(dir), was)
  })

  it('sends a table card’s columns in place of the lens’s, through the same rows', async () => {
    const q = '/api/rows?take=label/take-1&exhibit=stories.csv&lens=big'
    const got: unknown = await (await fetch(`${base}${q}&column=story&column=verdict`)).json()
    assert.ok(typeof got === 'object' && got !== null && 'rows' in got && 'columns' in got)
    assert.deepEqual(got.columns, ['story', 'verdict'])
    assert.deepEqual(got.rows, [
      ['sleep', 'yes'],
      ['play', 'no'],
    ])
    assert.equal((await fetch(`${base}${q}&column=nope`)).status, 404)
  })
})
