import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { checkExperiment } from '../src/experiment/check.ts'
import { rangeHash } from '../src/experiment/hash.ts'
import { scaffoldTake } from '../src/experiment/take.ts'
import { EXPERIMENT, repoWith } from './support.ts'

const CODE = 'one\ntwo\nthree\nfour\nfive\nsix\n'

const SNIPPET = `Reads every story.

\`\`\`yaml snippet
file: score.py
ranges:
  - {lines: 1-2, says: the first two, hash: "21066d10"}
  - {lines: 5, hash: "222b0bd5"}
\`\`\`

Then writes them.
`

const PSEUDO = 'An outline:\n\n```\nfor story in stories:\n    label it\n```\n'

function takeWith(files: Record<string, string>) {
  const root = repoWith({ ...EXPERIMENT, 'mite/label/take-1/score.py': CODE, ...files })
  const dir = path.join(root, '.experiments/mite')
  const loaded = checkExperiment(dir, 'mite')
  return { root, dir, ...loaded, take: loaded.view.phases.at(0)?.takes.at(0) }
}

/** Sets a take file's modification time, in seconds since the epoch. */
const touch = (file: string, seconds: number): void => fs.utimesSync(file, seconds, seconds)

describe('how.md', () => {
  it("draws a snippet's ranges from the file as it is now, with the prose around them", () => {
    const { take } = takeWith({ 'mite/label/take-1/how.md': SNIPPET })
    assert.deepEqual(take?.how, {
      form: 'snippet',
      parts: [
        { kind: 'prose', text: 'Reads every story.' },
        {
          kind: 'snippet',
          file: 'score.py',
          total: 6,
          ranges: [
            { from: 1, to: 2, says: 'the first two', lines: ['one', 'two'] },
            { from: 5, to: 5, says: null, lines: ['five'] },
          ],
        },
        { kind: 'prose', text: 'Then writes them.' },
      ],
    })
  })

  it('is pseudocode when it draws no code, and a plain code block stays prose', () => {
    const { take, problems } = takeWith({ 'mite/label/take-1/how.md': PSEUDO })
    assert.deepEqual(problems, [])
    assert.deepEqual(take?.how, {
      form: 'pseudocode',
      parts: [{ kind: 'prose', text: PSEUDO.trim() }],
    })
  })

  it('names a bad fence, a range past the end, and a file outside the take, by line', () => {
    const { problems } = takeWith({
      'mite/label/take-1/how.md': [
        '```yaml snippet',
        'file: score.py',
        'ranges: [{lines: 5-9}]',
        '```',
        '```yaml table',
        'x: 1',
        '```',
        '```yaml snippet',
        'file: ../take.yaml',
        'ranges: [{lines: 1}]',
        '```',
        '```yaml snippet',
        'file: score.py',
        'range: [{lines: 1}]',
        '```',
      ].join('\n'),
    })
    assert.deepEqual(
      problems.map((p) => `${p.where ?? ''} ${p.message}`),
      [
        'mite/label/take-1/how.md:1 snippet: lines 5-9, but score.py has 6',
        'mite/label/take-1/how.md:5 `yaml table` names no figure. The one figure in how.md is `yaml snippet`; pseudocode goes in a plain code block',
        "mite/label/take-1/how.md:8 snippet: ../take.yaml is outside the take; a snippet draws the take's own code",
        'mite/label/take-1/how.md:12 snippet: ranges: Invalid input: expected array, received undefined',
        'mite/label/take-1/how.md:12 snippet: Unrecognized key: "range"',
      ],
    )
  })

  it("warns about a range with no hash or one its lines no longer match, and says a fence's YAML error by its line in how.md", () => {
    const { problems } = takeWith({
      'mite/label/take-1/how.md': [
        'Prose.',
        '',
        '```yaml snippet',
        'file: score.py',
        'ranges:',
        '  - {lines: 1-2, hash: "222b0bd5"}',
        '  - {lines: 3}',
        '```',
        '',
        '```yaml snippet',
        'file: score.py',
        'ranges: [{lines: 1}',
        '```',
      ].join('\n'),
    })
    assert.deepEqual(
      problems.map((p) => [p.level, p.where, p.message]),
      [
        [
          'warning',
          'mite/label/take-1/how.md:3',
          'snippet: lines 1-2 of score.py changed after the range was written: point it at the lines it means, then write hash: "21066d10"',
        ],
        [
          'warning',
          'mite/label/take-1/how.md:3',
          'snippet: no hash on line 3, so nothing notices when score.py changes there; add hash: "' +
            rangeHash(['three']) +
            '"',
        ],
        [
          'error',
          'mite/label/take-1/how.md:12',
          'snippet: Flow sequence in block collection must be sufficiently indented and end with a ] (column 20)',
        ],
      ],
    )
  })

  it('warns when code changes after how.md, and not after a fresh take copies both', () => {
    const { root, dir } = takeWith({ 'mite/label/take-1/how.md': SNIPPET })
    const take1 = path.join(dir, 'label/take-1')
    touch(path.join(take1, 'how.md'), 2_000_000_000)
    touch(path.join(take1, 'score.py'), 1_000_000_000)
    assert.deepEqual(checkExperiment(dir, 'mite').problems, [])

    // Copied in the order the folder lists them, score.py after how.md, so without their
    // times the copy of the code would look newer than its explanation.
    scaffoldTake(root, { experiment: 'mite', phase: 'label', take: 'take-2' }, {})
    fs.appendFileSync(path.join(dir, 'label/take-2/take.yaml'), 'intent: the same again\n')
    assert.deepEqual(checkExperiment(dir, 'mite').problems, [])

    fs.appendFileSync(path.join(take1, 'score.py'), 'seven\n')
    touch(path.join(take1, 'score.py'), 2_000_000_100)
    assert.deepEqual(
      checkExperiment(dir, 'mite').problems.map((p) => [p.level, p.where, p.message]),
      [
        [
          'warning',
          'mite/label/take-1/how.md',
          'score.py changed after how.md was written: say how the code works now',
        ],
      ],
    )
  })

  it('reads the files the take names in inputs/, and puts lensed exhibits first', () => {
    const { take, problems } = takeWith({
      'mite/label/take-1/inputs.yaml': 'prompt.json: the template\nnone.json: gone\n',
      'mite/label/take-1/exhibits/a.csv': 'x\n1\n',
      'mite/label/take-1/exhibits/z.bin': '\0\0',
    })
    assert.deepEqual(take?.inputs, [
      { name: 'prompt.json', size: 26, format: null, text: true, says: 'the template' },
    ])
    assert.deepEqual(
      take.exhibits.map((e) => e.name),
      ['stories.csv', 'a.csv', 'z.bin'],
    )
    assert.deepEqual(
      problems.map((p) => [p.level, p.where, p.message]),
      [['warning', 'mite/label/take-1/inputs.yaml', 'none.json: no such file in inputs/']],
    )
  })
})
