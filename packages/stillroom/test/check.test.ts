import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { it } from 'node:test'
import { checkExperiment } from '../src/experiment/check.ts'
import { runTake } from '../src/experiment/run.ts'
import { EXPERIMENT, GOLD, repoWith, sink } from './support.ts'

const check = (files: Record<string, string>) => {
  const root = repoWith(files)
  return checkExperiment(path.join(root, '.experiments/mite'), 'mite')
}

it('reads the sample experiment with nothing to say but the empty stage', () => {
  const { view, problems } = check(EXPERIMENT)
  assert.deepEqual(problems, [])
  assert.equal(view.stages.at(0)?.kept, 'take-1')
  assert.equal(view.stages.at(0)?.takes.at(0)?.exhibits.at(0)?.format, 'csv')
  assert.equal(view.stages.at(0)?.takes.at(0)?.lenses['stories.csv']?.at(0)?.sort?.dir, 'desc')
})

it('names every problem by file, and keeps reading past each', () => {
  const { view, problems } = check({
    ...EXPERIMENT,
    'mite/label/stage.yaml': 'title: Label\nkept: take-9\nextra: 1\n',
    'mite/label/take-1/take.yaml': 'reads: [score/none]\n',
    'mite/label/take-1/notes.jsonl': '{"at":"2026-10-01T00:00:00Z","run":null,"text":"kept"}\n',
    'mite/label/take-1/lenses.yaml':
      'stories.csv:\n  - {id: a, name: A, where: [{col: readres, op: gt, value: 1}]}\n  - {id: a, name: B, where: [{col: readers, op: eq}]}\nother.csv: []\n',
    'mite/glossary.yaml':
      '- {term: story, definition: x}\n- {term: tale, aliases: [Story], definition: y}\n',
    'mite/stray/stage.yaml': 'title: Stray\n',
  })
  const said = problems.map((p) => `${p.level} ${p.where ?? ''} ${p.message}`)
  const has = (re: RegExp): void =>
    assert.ok(
      said.some((s) => re.test(s)),
      `${re} in\n${said.join('\n')}`,
    )
  has(/^error mite\/label\/stage.yaml .*extra/)
  has(/^warning mite\/stray .*not in experiment.yaml/)
  has(/^error mite\/label\/take-1\/take.yaml reads: no take "score\/none"/)
  has(/^error mite\/label\/take-1\/lenses.yaml .*compares against a value/)
  has(/^error mite\/glossary.yaml "Story" is claimed/)
  // The stage file failed, so its kept take is not read; the notes beside it still are.
  assert.equal(view.stages.at(0)?.takes.at(0)?.notes.at(0)?.text, 'kept')
})

it('refuses stage.yaml’s renamed record and no-record-because, naming the key each became', () => {
  const said = (stage: string): string[] =>
    check({ ...EXPERIMENT, 'mite/label/stage.yaml': stage }).problems.map(
      (p) => `${p.where ?? ''} ${p.message}`,
    )
  assert.ok(
    said('title: Label\nrecord: take-1\n').some((s) =>
      /^mite\/label\/stage.yaml .*renamed: the kept take is `kept`/.test(s),
    ),
  )
  assert.ok(
    said('title: Label\nno-record-because: a test\n').some((s) =>
      /^mite\/label\/stage.yaml .*renamed: the reason none is kept is `none-kept-because`/.test(s),
    ),
  )
})

it('refuses an experiment written with phase.yaml and phases:, naming the stages it lacks', () => {
  // Stages were phases once, and nothing reads the old names: the person chose a clean break.
  const old = Object.fromEntries(
    Object.entries(EXPERIMENT).map(([file, text]) => [
      file.replace('stage.yaml', 'phase.yaml'),
      text.replace('stages:', 'phases:'),
    ]),
  )
  const { view, problems } = check(old)
  const errors = problems.filter((p) => p.level === 'error').map((p) => `${p.where} ${p.message}`)
  assert.ok(
    errors.some((s) => /^mite\/experiment.yaml stages: /.test(s)),
    errors.join('\n'),
  )
  assert.ok(
    errors.some((s) => /^mite\/experiment.yaml .*"phases"/.test(s)),
    errors.join('\n'),
  )
  assert.deepEqual(view.stages, [])
})

it('warns about a lens naming a column its exhibit lacks, and an exhibit the run did not file', () => {
  const { problems } = check({
    ...EXPERIMENT,
    'mite/label/take-1/lenses.yaml':
      'stories.csv:\n  - {id: a, name: A, where: [{col: readres, op: gt, value: 1}]}\nother.csv: []\n',
  })
  assert.deepEqual(
    problems.map((p) => [p.level, p.message]),
    [
      ['warning', 'other.csv: the latest run filed no such exhibit'],
      ['warning', 'stories.csv: lens a names column "readres", which the file does not have'],
    ],
  )
})

it('says a run with no finish recorded is one, never that it is running', () => {
  const { problems } = check({
    ...EXPERIMENT,
    'mite/label/take-1/runs/2/run.json':
      '{"command":"x","commit":null,"dirty":null,"started":"2026-10-01T11:00:00Z"}',
  })
  assert.deepEqual(
    problems.map((p) => [p.level, p.where, p.message]),
    [['note', 'mite/label/take-1/runs/2', 'no finish recorded: killed, or still running']],
  )
})

it('reads a gold set and its join with nothing to say, and warns about a join it cannot make', () => {
  assert.deepEqual(check(GOLD).problems, [])
  const { problems } = check({
    ...GOLD,
    'mite/label/take-1/gold.yaml':
      'joins:\n  stories.csv: {gold: label/gold-1, answer: verdit}\n  other.csv: {gold: label/none}\n',
    'mite/label/gold-1/exhibits/gold.csv': 'story,label\nsleep,yes\n',
  })
  assert.deepEqual(
    problems.map((p) => [p.level, p.where, p.message]),
    [
      ['warning', 'mite/label/take-1/gold.yaml', 'other.csv: the latest run filed no such exhibit'],
      [
        'warning',
        'mite/label/take-1/gold.yaml',
        'other.csv: no take "label/none", so its rows are not joined to gold',
      ],
      [
        'warning',
        'mite/label/take-1/gold.yaml',
        'stories.csv: answer "verdit" names a column the file does not have',
      ],
    ],
  )
})

it('refuses a gold.yaml with a key and no exhibit', () => {
  const { problems } = check({ ...GOLD, 'mite/label/gold-1/gold.yaml': 'key: story\n' })
  assert.deepEqual(
    problems.map((p) => [p.level, p.message]),
    [
      ['error', 'a take that files a gold set names both its exhibit (files) and its key column'],
      [
        'warning',
        'stories.csv: label/gold-1 files no gold set (its gold.yaml has no files and key)',
      ],
    ],
  )
})

/** A take in `score` whose pipeline reads take-1's stories, and writes how many there were. */
const PIPED = {
  ...EXPERIMENT,
  'mite/score/take-1/take.yaml': 'intent: count them\nverdict: counted\n',
  'mite/score/take-1/notes.jsonl': '{"at":"2026-10-01T00:00:00Z","run":1,"text":"Counted."}\n',
  'mite/score/take-1/pipeline.yaml': `inputs:
  stories: label/take-1/stories.csv
steps:
  - script: "cat >/dev/null; echo '{\\"n\\": 1}'"
    reads: stories
    writes: count
`,
}

it('derives a pipeline take’s reads, and warns when what it read is an outtake or has changed', async () => {
  const root = repoWith(PIPED)
  const dir = path.join(root, '.experiments/mite')
  const at = { experiment: 'mite', stage: 'score', take: 'take-1' }
  await runTake({ root, at, stdout: sink().stream, stderr: sink().stream })
  const fresh = checkExperiment(dir, 'mite')
  assert.deepEqual(fresh.problems, [])
  const take = () => checkExperiment(dir, 'mite').view.stages.at(1)?.takes.at(0)
  assert.deepEqual(take()?.reads, ['label/take-1'])

  fs.appendFileSync(path.join(dir, 'label/take-1/exhibits/stories.csv'), 'rest,0,\n')
  fs.mkdirSync(path.join(dir, 'label/take-2'))
  fs.writeFileSync(path.join(dir, 'label/take-2/take.yaml'), 'intent: label them again\n')
  fs.writeFileSync(path.join(dir, 'label/stage.yaml'), 'title: Label stories\nkept: take-2\n')
  const changed = [
    'warning',
    'mite/score/take-1/pipeline.yaml',
    'inputs.stories: label/take-1/stories.csv changed after run 1 read it',
  ]
  // score/take-1 is not score's kept take, so reading an old take is its own business.
  assert.deepEqual(
    checkExperiment(dir, 'mite').problems.map((p) => [p.level, p.where, p.message]),
    [changed],
  )
  fs.writeFileSync(path.join(dir, 'score/stage.yaml'), 'title: Score\nkept: take-1\n')
  const { problems } = checkExperiment(dir, 'mite')
  assert.deepEqual(
    problems.map((p) => [p.level, p.where, p.message]),
    [
      [
        'warning',
        'mite/score/take-1/pipeline.yaml',
        "inputs.stories: reads label/take-1, an outtake: label's kept take is take-2",
      ],
      [
        'warning',
        'mite/score/take-1/pipeline.yaml',
        'inputs.stories: label/take-1/stories.csv changed after run 1 read it',
      ],
    ],
  )
  assert.deepEqual(
    take()?.stale.map((s) => [s.read, s.why]),
    [
      ['label/take-1', 'outtake'],
      ['label/take-1', 'changed'],
    ],
  )
})

it('refuses reads and scope written by hand in a pipeline take, and a pipeline that does not wire up', () => {
  const { problems } = check({
    ...PIPED,
    'mite/score/take-1/take.yaml': 'intent: count them\nscope: trial\nreads: [label/take-1]\n',
    'mite/score/take-1/pipeline.yaml': `inputs:
  stories: label/take-1/notes.txt
steps:
  - map: x
    reads: later
    writes: first
  - script: y
    writes: later
    cache: always
  - sample: first
    writes: first
`,
  })
  assert.deepEqual(
    problems.map((p) => [p.where, p.message]),
    [
      ['mite/score/take-1/pipeline.yaml', 'inputs.stories: an input is a CSV or JSONL table'],
      ['mite/score/take-1/pipeline.yaml', 'steps.1.cache: cache is never, or left out'],
      [
        'mite/score/take-1/pipeline.yaml',
        'steps.2: there is no sample step: name the table a trial cuts in rows, and run with --trial; a subset meant to last is a script step',
      ],
      [
        'mite/score/take-1/take.yaml',
        'reads: a take with a pipeline.yaml has it worked out from the pipeline; remove it',
      ],
      [
        'mite/score/take-1/take.yaml',
        'scope: a take with a pipeline.yaml has it worked out from the pipeline; remove it',
      ],
    ],
  )
})

it('refuses a step that reads a table no earlier step writes, a name written twice, and rows naming no table', () => {
  const { problems } = check({
    ...PIPED,
    'mite/score/take-1/pipeline.yaml': `inputs:
  stories: label/take-1/stories.csv
rows: storeys
steps:
  - {map: x, reads: later, writes: first}
  - {script: y, writes: later}
  - {script: z, reads: first, writes: stories}
`,
  })
  assert.deepEqual(
    problems.map((p) => p.message),
    [
      'steps.0: reads later, which a later step writes',
      'steps.2: writes stories, a name already taken',
      'rows: storeys is neither an input nor a table a step writes',
    ],
  )
})

it('reads a take’s intent, verdict and measure, and refuses a measure its kind does not allow', () => {
  const { view, problems } = check({
    ...EXPERIMENT,
    'mite/label/take-1/take.yaml':
      'created: 2026-10-01T10:00:00.000Z\nintent: a lower threshold\nverdict: flagged 6 of 128\nmeasure: {label: flagged, kind: pass, value: 6, of: 128}\n',
  })
  assert.deepEqual(problems, [])
  const take = view.stages.at(0)?.takes.at(0)
  assert.equal(take?.intent, 'a lower threshold')
  assert.equal(take.verdict, 'flagged 6 of 128')
  assert.deepEqual(take.measure, { label: 'flagged', kind: 'pass', value: 6, of: 128 })
  const refused = (measure: string): string[] =>
    check({
      ...EXPERIMENT,
      'mite/label/take-1/take.yaml': `measure: ${measure}\n`,
    }).problems.map((p) => p.message)
  assert.deepEqual(refused('{label: n, kind: yield, value: 2.5}'), [
    'measure: value: a yield is a whole number, 0 or more',
  ])
  assert.deepEqual(refused('{label: n, kind: score, value: 4}'), [
    'measure: value: a score is from 0 to 1, higher better',
  ])
  assert.deepEqual(refused('{label: n, kind: pass, value: 31}'), [
    'measure: of: a pass measure names its total, as in 31 of 53',
  ])
  assert.deepEqual(refused('{label: n, kind: labels, value: 31, of: 13}'), [
    'measure: value: a labels measure is a whole number from 0 to its total (13)',
  ])
  assert.deepEqual(refused('{label: n, kind: score, value: 0.4, of: 1}'), [
    'measure: of: only a pass or labels measure has a total, and this is a score',
  ])
  assert.deepEqual(
    refused('{label: cold, kind: time, value: 1.6}').filter((m) => m.startsWith('measure')),
    [],
  )
  assert.deepEqual(refused('{label: cold, kind: time, value: 0}'), [
    'measure: value: a time is milliseconds, more than 0',
  ])
  assert.deepEqual(refused('{label: cold, kind: time, value: 3, of: 4}'), [
    'measure: of: only a pass or labels measure has a total, and this is a time',
  ])
})

it('refuses take.yaml’s retired label and changed, and a measure’s retired type, saying where each goes', () => {
  const { problems } = check({
    ...EXPERIMENT,
    'mite/label/take-1/take.yaml':
      'label: first labels\nintent: x\nchanged: threshold 0.4 → 0.3\nmeasure: {label: flagged, kind: pass, type: ratio, value: 6, of: 128}\n',
  })
  assert.deepEqual(
    problems.map((p) => p.message.replace(/ \(.*$|, .*$/, '')),
    [
      'label: retired: fold it into intent',
      'changed: retired: fold it into intent',
      'measure.type: retired: say what the number is with kind',
    ],
  )
})

it('warns, without failing, when the takes of one stage measure different things', () => {
  const { problems } = check({
    ...EXPERIMENT,
    'mite/label/take-1/take.yaml':
      'intent: x\nverdict: y\ncreated: 2026-10-01T10:00:00.000Z\nmeasure: {label: flagged, kind: yield, value: 6}\n',
    'mite/label/take-2/take.yaml':
      'intent: x\ncreated: 2026-10-01T11:00:00.000Z\nmeasure: {label: labels, kind: yield, value: 53}\n',
    'mite/label/take-3/take.yaml':
      'intent: x\ncreated: 2026-10-01T12:00:00.000Z\nmeasure: {label: flagged, kind: yield, value: 4}\n',
  })
  assert.deepEqual(
    problems.map((p) => [p.level, p.where, p.message]),
    [
      [
        'warning',
        'mite/label',
        'its takes measure different things: "flagged" (yield) in take-1, take-3; "labels" (yield) in take-2; give them one label and kind',
      ],
    ],
  )
})

it('reads rows as an input or a step’s table, and refuses a trial with no rows or a size it cannot use', () => {
  const messages = (head: string): string[] =>
    check({
      ...PIPED,
      'mite/score/take-1/pipeline.yaml': `inputs:\n  stories: label/take-1/stories.csv\n${head}steps:\n  - {script: x, reads: stories, writes: n}\n`,
    }).problems.map((p) => p.message)
  assert.deepEqual(messages('rows: stories\ntrial: {size: 10%, by: [story], seed: 2}\n'), [])
  assert.deepEqual(messages('rows: n\ntrial: {size: 3, by: story}\n'), [])
  assert.deepEqual(messages('trial: {size: 3}\n'), [
    'trial: trial says how a trial cuts the rows table; name that table in rows',
  ])
  assert.deepEqual(messages('rows: n\ntrial: {size: lots}\n'), [
    'trial.size: size is a count of rows, or a percentage such as 10%',
  ])
})

/** A run.json of one kind, as `run` writes it. */
const run = (n: number, kind: string): string =>
  JSON.stringify({
    command: `stillroom run mite/label/take-1 --${kind}`,
    kind,
    commit: null,
    started: `2026-10-01T1${n}:00:00.000Z`,
    finished: `2026-10-01T1${n}:00:05.000Z`,
    exit: 0,
    signal: null,
  })

it('refuses a kept take whose latest run was cut, and warns about reading one', () => {
  const { problems, view } = check({
    ...PIPED,
    'mite/label/take-1/runs/2/run.json': run(2, 'labelled'),
  })
  assert.deepEqual(
    problems.map((p) => [p.level, p.where, p.message]),
    [
      [
        'error',
        'mite/label/stage.yaml',
        "kept: take-1's latest run is labelled; the kept take runs in full, so run it without --labelled once the person agrees",
      ],
      [
        'warning',
        'mite/score/take-1/pipeline.yaml',
        'inputs.stories: reads label/take-1, whose latest run is labelled, so its tables hold only some of the rows',
      ],
    ],
  )
  assert.deepEqual(
    view.stages
      .at(1)
      ?.takes.at(0)
      ?.stale.map((s) => s.why),
    ['not full'],
  )
  assert.deepEqual(
    view.stages
      .at(0)
      ?.takes.at(0)
      ?.runs.map((r) => r.kind),
    ['full', 'labelled'],
  )
})

it('says where a YAML file stopped parsing', () => {
  const { problems } = check({
    ...PIPED,
    'mite/label/stage.yaml': 'title: Label\nkept: [take-1\n',
    'mite/score/take-1/pipeline.yaml': 'steps:\n  - a: 1\n   b: 2\n',
  })
  assert.deepEqual(
    problems.map((p) => [p.where, p.message.replace(/: .*$/, '')]),
    [
      ['mite/label/stage.yaml', 'line 3, column 1'],
      ['mite/score/take-1/pipeline.yaml', 'line 3, column 1'],
    ],
  )
})

it('warns about a retired note.md, and a take with no intent or, once run, no verdict', () => {
  const { problems } = check({
    ...EXPERIMENT,
    'mite/label/take-1/take.yaml': 'created: 2026-10-01T10:00:00.000Z\n',
    'mite/label/take-1/note.md': 'old\n',
  })
  assert.deepEqual(
    problems.map((p) => [p.where, p.message.replace(/[:;].*$/, '')]),
    [
      ['mite/label/take-1/take.yaml', 'intent'],
      ['mite/label/take-1/take.yaml', 'verdict'],
      ['mite/label/take-1/note.md', 'retired'],
    ],
  )
})

it('warns about gold keys no joined row has and labels the answer never takes, except on a trial', () => {
  // Not the kept take, which a trial cannot be.
  const stage = { 'mite/label/stage.yaml': 'title: Label stories\nnone-kept-because: a test\n' }
  const joined = (stories: string, take = {}): string[] =>
    check({ ...GOLD, 'mite/label/take-1/exhibits/stories.csv': stories, ...take }).problems.map(
      (p) => p.message,
    )
  assert.deepEqual(joined('story,readers,verdict\nsleep,5,yes\nfood,1,yes\nrest,0,yes\n'), [
    'stories.csv: "verdict" is never "no", a label the gold set uses, so a row labelled so always disagrees',
  ])
  assert.deepEqual(joined('story,readers,verdict\nsleep,5,yes\nfood,1,no\n'), [
    'stories.csv: 1 of 3 gold keys match no row\'s "story", so they are never marked: rest',
  ])
  assert.deepEqual(
    joined('story,readers,verdict\nsleep,5,yes\n', {
      'mite/label/take-1/take.yaml': 'intent: x\nverdict: y\nscope: trial\nscope-note: one row\n',
      ...stage,
    }),
    [],
  )
})
