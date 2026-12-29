import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { checkExperiment } from '../src/experiment/check.ts'
import { rangeHash } from '../src/experiment/hash.ts'
import { scaffoldTake } from '../src/experiment/take.ts'
import { EXPERIMENT, repoWith } from './support.ts'

const CODE = 'one\ntwo\nthree\nfour\nfive\nsix\n'

const FILES_YAML = `score.py:
  note: Reads every story, then writes them.
  ranges:
    - {lines: 1-2, says: the first two, hash: "21066d10"}
    - lines: 5
      hash: "222b0bd5"
      pseudo: |
        each story in stories
          write(story)
inputs/prompt.json:
  note: The template.
`

function takeWith(files: Record<string, string>) {
  const root = repoWith({ ...EXPERIMENT, 'mite/label/take-1/score.py': CODE, ...files })
  const dir = path.join(root, '.experiments/mite')
  const loaded = checkExperiment(dir, 'mite')
  return { root, dir, ...loaded, take: loaded.view.stages.at(0)?.takes.at(0) }
}

const said = (problems: readonly { level: string; where: string | null; message: string }[]) =>
  problems.map((p) => [p.level, p.where, p.message])

/** Sets a take file's modification time, in seconds since the epoch. */
const touch = (file: string, seconds: number): void => fs.utimesSync(file, seconds, seconds)

/** A judge take: a pipeline that prepares rows from two inputs, calls, and parses. */
const JUDGE = {
  'mite/score/take-1/take.yaml': 'intent: judge\n',
  'mite/score/take-1/pipeline.yaml': `inputs:
  rows: inputs/rows.jsonl
steps:
  - script: node $STILLROOM_TAKE/prepare.mjs
    reads: rows
    writes: prepared
  - call: request.yaml
    reads: prepared
    writes: calls
  - script: node "\${STILLROOM_TAKE}/parse.mjs" --strict
    reads: calls
    writes: judgments
`,
  'mite/score/take-1/request.yaml': 'url: https://example.com\nbody: {state: "{{state}}"}\n',
  'mite/score/take-1/prepare.mjs': '// prepare\n',
  'mite/score/take-1/parse.mjs': '// parse\n',
  'mite/score/take-1/helper.mjs': '// shared\n',
  'mite/score/take-1/inputs/rows.jsonl': '{"id": 1}\n',
  'mite/score/take-1/inputs/kit.md': '# The kit\n',
  'mite/score/take-1/inputs/questions.json': '[]\n',
  'mite/score/take-1/inputs/spare.txt': 'nothing reads this\n',
  'mite/score/take-1/files.yaml': `inputs/questions.json: {read-by: [prepare.mjs]}
inputs/kit.md: {read-by: [prepare.mjs, helper.mjs], note: What the kit holds.}
exhibits/calls.jsonl:
  columns: {id: The candidate's id.}
exhibits/judgments.jsonl:
  note: One verdict per candidate.
  columns: {verdict: "extract, use-kit or keep."}
`,
}

describe('files.yaml', () => {
  it("draws a file's ranges from the file as it is now, with its note", () => {
    const { take, problems } = takeWith({ 'mite/label/take-1/files.yaml': FILES_YAML })
    assert.deepEqual(said(problems), [])
    const score = take?.files.find((f) => f.path === 'score.py')
    assert.deepEqual(score, {
      path: 'score.py',
      kind: 'code',
      size: CODE.length,
      format: null,
      text: true,
      leftOut: false,
      note: 'Reads every story, then writes them.',
      readBy: [],
      ranges: [
        { from: 1, to: 2, says: 'the first two', pseudo: null, lines: ['one', 'two'] },
        {
          from: 5,
          to: 5,
          says: null,
          pseudo: 'each story in stories\n  write(story)\n',
          lines: ['five'],
        },
      ],
    })
    assert.equal(take?.files.find((f) => f.path === 'inputs/prompt.json')?.note, 'The template.')
  })

  it('orders the files pipeline.yaml first, then code in pipeline order with each input just before the file that first reads it', () => {
    const root = repoWith({ ...EXPERIMENT, ...JUDGE })
    const { view, problems } = checkExperiment(path.join(root, '.experiments/mite'), 'mite')
    assert.deepEqual(said(problems), [])
    const take = view.stages.find((p) => p.id === 'score')?.takes.at(0)
    assert.deepEqual(
      take?.files.map((f) => [f.path, f.readBy]),
      [
        ['pipeline.yaml', []],
        ['inputs/kit.md', ['prepare.mjs', 'helper.mjs']],
        ['inputs/questions.json', ['prepare.mjs']],
        // Declared in the pipeline, so read by the step that reads it, with no read-by.
        ['inputs/rows.jsonl', ['prepare.mjs']],
        ['prepare.mjs', []],
        ['request.yaml', []],
        ['parse.mjs', []],
        ['helper.mjs', []],
        ['inputs/spare.txt', []],
      ],
    )
    assert.deepEqual(take.exhibits, [], 'nothing has run, so no exhibit is filed')
  })

  it("describes a call log's own columns itself, beside the agent's, and puts an exhibit's note on it", () => {
    const root = repoWith({
      ...EXPERIMENT,
      ...JUDGE,
      'mite/score/take-1/files.yaml': `exhibits/calls.jsonl:
  columns: {id: The candidate's id.}
exhibits/judgments.jsonl:
  note: One verdict per candidate.
  columns: {verdict: "extract, use-kit or keep.", gone: Not there.}
`,
      'mite/score/take-1/exhibits/calls.jsonl': '{"_from": 1, "id": 1, "status": 200}\n',
      'mite/score/take-1/exhibits/judgments.jsonl': '{"id": 1, "verdict": "keep"}\n',
    })
    const { view, problems } = checkExperiment(path.join(root, '.experiments/mite'), 'mite')
    const exhibits = view.stages.find((p) => p.id === 'score')?.takes.at(0)?.exhibits ?? []
    const [calls, judgments] = exhibits
    assert.ok(calls !== undefined && judgments !== undefined)
    assert.equal(calls.columns['id'], "The candidate's id.")
    assert.equal(calls.columns['status'], 'The HTTP status the answer came back with.')
    assert.match(calls.columns['attempts'] ?? '', /How many times it was sent/)
    assert.equal(judgments.note, 'One verdict per candidate.')
    assert.deepEqual(judgments.columns, {
      verdict: 'extract, use-kit or keep.',
      gone: 'Not there.',
    })
    assert.deepEqual(said(problems), [
      [
        'warning',
        'mite/score/take-1/files.yaml',
        'exhibits/judgments.jsonl: columns names "gone", which the file does not have',
      ],
    ])
  })

  it('names a range past the end, a file outside the take or not in it, and a key in the wrong place', () => {
    const root = repoWith({
      ...EXPERIMENT,
      ...JUDGE,
      'mite/score/take-1/files.yaml': `prepare.mjs:
  ranges: [{lines: 5-9}]
  read-by: [parse.mjs]
../take.yaml: {note: out}
take.yaml: {note: mine}
gone.py: {note: gone}
inputs/kit.md: {read-by: [nope.mjs, inputs/questions.json]}
parse.mjs: {columns: {a: b}}
exhibits/calls.jsonl:
  ranges: [{lines: 1}]
  columns: {status: mine, cached: mine too}
request.yaml: {range: [{lines: 1}]}
`,
    })
    const { problems } = checkExperiment(path.join(root, '.experiments/mite'), 'mite')
    const where = 'mite/score/take-1/files.yaml'
    assert.deepEqual(said(problems), [['error', where, 'request.yaml: Unrecognized key: "range"']])
    fs.writeFileSync(
      path.join(root, '.experiments/mite/score/take-1/files.yaml'),
      fs
        .readFileSync(path.join(root, '.experiments/mite/score/take-1/files.yaml'), 'utf8')
        .replace('request.yaml: {range: [{lines: 1}]}\n', ''),
    )
    const again = checkExperiment(path.join(root, '.experiments/mite'), 'mite')
    assert.deepEqual(said(again.problems), [
      [
        'error',
        where,
        "prepare.mjs: read-by: only a file under inputs/ is read by the take's code",
      ],
      ['error', where, 'prepare.mjs: ranges.0: lines 5-9, but prepare.mjs has 1'],
      ['error', where, '../take.yaml: outside the take; files.yaml describes the take’s own files'],
      ['warning', where, "take.yaml: stillroom's own file; nothing draws a note on it"],
      ['warning', where, 'gone.py: no such file in the take'],
      ['warning', where, 'inputs/kit.md: read-by: no file of code nope.mjs in the take'],
      [
        'warning',
        where,
        'inputs/kit.md: read-by: no file of code inputs/questions.json in the take',
      ],
      [
        'error',
        where,
        'parse.mjs: columns: only an exhibit under exhibits/ has columns to describe',
      ],
      [
        'warning',
        where,
        'exhibits/calls.jsonl: columns: status, cached is a call log column, which stillroom describes itself',
      ],
      [
        'error',
        where,
        "exhibits/calls.jsonl: ranges: only the take's code and inputs have ranges drawn",
      ],
    ])
  })

  it('warns about a range with no hash or one its lines no longer match', () => {
    const { problems } = takeWith({
      'mite/label/take-1/files.yaml': `score.py:
  ranges:
    - {lines: 1-2, hash: "222b0bd5"}
    - {lines: 3}
`,
    })
    assert.deepEqual(said(problems), [
      [
        'warning',
        'mite/label/take-1/files.yaml',
        'score.py: ranges.0: lines 1-2 of score.py changed after the range was written: point it at the lines it means, then write hash: "21066d10"',
      ],
      [
        'warning',
        'mite/label/take-1/files.yaml',
        `score.py: ranges.1: no hash on line 3, so nothing notices when score.py changes there; add hash: "${rangeHash(['three'])}"`,
      ],
    ])
  })

  it("says a changed range's pseudo goes stale with it, and what would draw pseudo wrong", () => {
    const { problems } = takeWith({
      'mite/label/take-1/inputs/notes.txt': 'a\n',
      'mite/label/take-1/files.yaml': `score.py:
  ranges:
    - lines: 1-2
      hash: "222b0bd5"
      pseudo: "each x in xs\\n  skip"
    - lines: 3
      hash: "${rangeHash(['three'])}"
      pseudo: "\`\`\`pseudo\\nskip\\n\`\`\`"
    - lines: 4
      hash: "${rangeHash(['four'])}"
      pseudo: "each x in xs\\n\\tskip"
inputs/notes.txt:
  ranges:
    - lines: 1
      hash: "${rangeHash(['a'])}"
      pseudo: skip
`,
    })
    const where = 'mite/label/take-1/files.yaml'
    assert.deepEqual(said(problems), [
      [
        'warning',
        where,
        'score.py: ranges.0: lines 1-2 of score.py changed after the range was written: point it at the lines it means, make its pseudo say what they do now, then write hash: "21066d10"',
      ],
      [
        'error',
        where,
        'score.py: ranges.1: pseudo is the notation alone; drop the fence around it',
      ],
      [
        'warning',
        where,
        'score.py: ranges.2: pseudo is indented with tabs; indent two spaces a level, or its rules lines read wrong',
      ],
      [
        'warning',
        where,
        'inputs/notes.txt: ranges.0: pseudo stands for code, and inputs/notes.txt is an input; say what its lines hold in says',
      ],
    ])
  })

  it('warns when a described file changes after files.yaml, and not after a fresh take copies both', () => {
    const { root, dir } = takeWith({ 'mite/label/take-1/files.yaml': FILES_YAML })
    const take1 = path.join(dir, 'label/take-1')
    touch(path.join(take1, 'files.yaml'), 2_000_000_000)
    touch(path.join(take1, 'score.py'), 1_000_000_000)
    touch(path.join(take1, 'inputs/prompt.json'), 1_000_000_000)
    assert.deepEqual(checkExperiment(dir, 'mite').problems, [])

    // Copied in the order the folder lists them, score.py after files.yaml, so without their
    // times the copy of the code would look newer than what describes it.
    scaffoldTake(root, { experiment: 'mite', stage: 'label', take: 'take-2' }, {})
    fs.appendFileSync(path.join(dir, 'label/take-2/take.yaml'), 'intent: the same again\n')
    assert.deepEqual(checkExperiment(dir, 'mite').problems, [])

    // A file nothing describes can change freely.
    touch(path.join(take1, 'code.py'), 2_000_000_100)
    fs.appendFileSync(path.join(take1, 'score.py'), 'seven\n')
    touch(path.join(take1, 'score.py'), 2_000_000_100)
    assert.deepEqual(said(checkExperiment(dir, 'mite').problems), [
      [
        'warning',
        'mite/label/take-1/files.yaml',
        'score.py changed after files.yaml was written: say what it does now',
      ],
    ])
  })

  it('refuses a take still holding how.md or inputs.yaml, and says where each part goes', () => {
    const { problems } = takeWith({
      'mite/label/take-1/how.md': 'An outline.\n',
      'mite/label/take-1/inputs.yaml': 'prompt.json: the template\n',
    })
    assert.deepEqual(
      problems.map((p) => [p.level, p.where]),
      [
        ['error', 'mite/label/take-1/how.md'],
        ['error', 'mite/label/take-1/inputs.yaml'],
      ],
    )
    assert.match(problems[0]?.message ?? '', /Move each snippet's file and ranges into files\.yaml/)
    assert.match(problems[1]?.message ?? '', /as the note of inputs\/<file>/)
  })

  it('puts lensed exhibits first, and lists every input whether or not it is described', () => {
    const { take } = takeWith({
      'mite/label/take-1/exhibits/a.csv': 'x\n1\n',
      'mite/label/take-1/exhibits/z.bin': '\0\0',
    })
    assert.deepEqual(
      take?.files.map((f) => [f.path, f.kind, f.text]),
      [
        ['code.py', 'code', true],
        ['score.py', 'code', true],
        ['inputs/prompt.json', 'input', true],
      ],
    )
    assert.deepEqual(
      take.exhibits.map((e) => e.name),
      ['stories.csv', 'a.csv', 'z.bin'],
    )
  })
})

describe('from', () => {
  it('is written by take, and is the baseline; a take without one is marked against the take before it', () => {
    const root = repoWith(EXPERIMENT)
    const dir = path.join(root, '.experiments/mite')
    const later = (take: string, from?: string, at = '2026-10-02T00:00:00Z') =>
      scaffoldTake(root, { experiment: 'mite', stage: 'label', take }, { from, now: new Date(at) })
    later('take-2', undefined, '2026-10-02T00:00:00Z')
    later('take-3', 'take-1', '2026-10-03T00:00:00Z')
    fs.mkdirSync(path.join(dir, 'label/take-4'))
    fs.writeFileSync(path.join(dir, 'label/take-4/take.yaml'), 'created: 2026-10-04T00:00:00Z\n')
    fs.mkdirSync(path.join(dir, 'label/take-5'))
    fs.writeFileSync(
      path.join(dir, 'label/take-5/take.yaml'),
      'created: 2026-10-05T00:00:00Z\nfrom: label/take-9\n',
    )
    assert.match(
      fs.readFileSync(path.join(dir, 'label/take-3/take.yaml'), 'utf8'),
      /^from: label\/take-1$/m,
    )
    const { view, problems } = checkExperiment(dir, 'mite')
    assert.deepEqual(
      view.stages[0]?.takes.map((t) => [t.id, t.from, t.baseline]),
      [
        ['take-1', null, null],
        ['take-2', 'label/take-1', 'label/take-1'],
        ['take-3', 'label/take-1', 'label/take-1'],
        ['take-4', null, 'label/take-3'],
        ['take-5', 'label/take-9', 'label/take-4'],
      ],
    )
    assert.ok(
      problems.some(
        (p) =>
          p.where === 'mite/label/take-5/take.yaml' && p.message === 'from: no take "label/take-9"',
      ),
    )
  })
})
