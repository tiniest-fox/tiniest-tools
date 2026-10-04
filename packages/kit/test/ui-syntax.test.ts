import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { bracketFolds, foldedAway, segmentsOf } from '../src/ui/code-rows.ts'
import { highlight, isLanguage, languageOf } from '../src/ui/highlight.ts'
import { spansOf, SYNTAX_HUES, type Runs } from '../src/ui/syntax.ts'
import { properties, type ToolConfig } from '../src/ui/theme.ts'

/** Each coloured span of a line as `hue:text`, plain spans left out. */
const words = (text: string, runs: Runs | undefined): string[] =>
  spansOf(text, runs).flatMap((s) => (s.hue === null ? [] : [`${s.hue}:${s.text}`]))

describe('highlight', () => {
  it('finds a grammar by extension or by name, and none for a file it does not know', () => {
    assert.equal(languageOf('src/a.ts'), 'ts')
    assert.equal(languageOf('pipeline.yaml'), 'yaml')
    assert.equal(languageOf('Dockerfile'), 'dockerfile')
    assert.equal(languageOf('notes.nothing'), null)
    assert.ok(isLanguage('python'))
    assert.ok(!isLanguage('nothing'))
  })

  it('colours a text whole, so a string open across lines stays one, a line each', () => {
    const text = 'const a = `one\ntwo` // after\nfoo(1)'
    const runs = highlight(text, 'ts')
    assert.ok(runs !== null)
    const lines = text.split('\n')
    assert.equal(runs.length, lines.length)
    assert.deepEqual(words(lines[0] ?? '', runs[0]).slice(0, 1), ['keyword:const'])
    assert.deepEqual(words(lines[1] ?? '', runs[1]), ['string:two`', 'comment:// after'])
    assert.deepEqual(words(lines[2] ?? '', runs[2]), ['call:foo', 'constant:1'])
  })

  it('gives a line to every line, a trailing empty one included', () => {
    assert.equal(highlight('{"a": 1}\n', 'json')?.length, 2)
  })

  it('returns null for a grammar shiki does not have', () => {
    assert.equal(highlight('plain', 'nothing'), null)
  })
})

describe('spansOf', () => {
  it('cuts a line into its runs, plain where the runs stop, and joins a hue with itself', () => {
    const n = SYNTAX_HUES.indexOf('keyword') + 1
    assert.deepEqual(spansOf('let x = 1', [3, n, 1, 0]), [
      { text: 'let', hue: 'keyword' },
      { text: ' x = 1', hue: null },
    ])
  })

  it('drops a cut off the front, and clips runs that run past the line', () => {
    const n = SYNTAX_HUES.indexOf('string') + 1
    assert.deepEqual(spansOf('  "ab"', [2, 0, 10, n], 2), [{ text: '"ab"', hue: 'string' }])
  })

  it('draws a line without runs as one plain span, and an empty line as none', () => {
    assert.deepEqual(spansOf('x', undefined), [{ text: 'x', hue: null }])
    assert.deepEqual(spansOf('', []), [])
  })
})

describe('syntax tokens', () => {
  const tool: ToolConfig = {
    ground: 'white',
    accent: { light: '#4f46c8', dark: '#8c86e6' },
    serif: { family: 'serif', weight: 500 },
  }
  it('sets a colour per hue for every tool, and refuses one as an addition', () => {
    const props = properties(tool, 'light')
    for (const hue of SYNTAX_HUES) assert.match(props.get(`--tf-color-syntax-${hue}`) ?? '', /^#/)
    const clash = {
      ...tool,
      additions: { 'syntax-keyword': { light: '#000000', dark: '#ffffff' } },
    }
    assert.throws(() => properties(clash, 'light'), /already a shared colour/)
  })
})

describe('code segments', () => {
  it('draws a file with no ranges whole', () => {
    assert.deepEqual(segmentsOf(5, [], 2, new Set()), [
      { kind: 'lines', from: 1, to: 5, dim: false },
    ])
  })

  it('folds every run around the ranges into a gap, with context next to each range', () => {
    assert.deepEqual(segmentsOf(30, [{ from: 6, to: 10 }], 2, new Set()), [
      { kind: 'gap', key: 1, from: 1, to: 3 },
      { kind: 'lines', from: 4, to: 5, dim: true },
      { kind: 'range', index: 0, from: 6, to: 10 },
      { kind: 'lines', from: 11, to: 12, dim: true },
      { kind: 'gap', key: 11, from: 13, to: 30 },
    ])
  })

  it('opens a gap by its key, and every gap at once', () => {
    const ranges = [{ from: 6, to: 10 }]
    assert.deepEqual(segmentsOf(12, ranges, 2, new Set([1]))[0], {
      kind: 'lines',
      from: 1,
      to: 5,
      dim: true,
    })
    assert.ok(segmentsOf(30, ranges, 2, 'all').every((s) => s.kind !== 'gap'))
  })

  it('leaves no gap where the context covers the run between two ranges', () => {
    const s = segmentsOf(
      20,
      [
        { from: 1, to: 3 },
        { from: 7, to: 9 },
      ],
      2,
      new Set(),
    )
    assert.deepEqual(s.slice(0, 4), [
      { kind: 'range', index: 0, from: 1, to: 3 },
      { kind: 'lines', from: 4, to: 5, dim: true },
      { kind: 'lines', from: 6, to: 6, dim: true },
      { kind: 'range', index: 1, from: 7, to: 9 },
    ])
  })

  it('sorts ranges, clips them to the file and gives an overlap to the first', () => {
    const s = segmentsOf(
      10,
      [
        { from: 8, to: 40 },
        { from: 2, to: 8 },
      ],
      0,
      new Set(),
    )
    assert.deepEqual(
      s.filter((x) => x.kind === 'range'),
      [
        { kind: 'range', index: 1, from: 2, to: 8 },
        { kind: 'range', index: 0, from: 9, to: 10 },
      ],
    )
  })
})

describe('bracket folds', () => {
  const lines = ['{', '  "a": [', '    1,', '    2', '  ],', '  "b": {}', '}']
  it('finds each block that spans lines, from its opening line to its closing one', () => {
    assert.deepEqual(
      [...bracketFolds(lines)],
      [
        [2, 5],
        [1, 7],
      ],
    )
  })
  it('hides what a folded block holds, and nothing of an open one', () => {
    assert.deepEqual([...foldedAway(bracketFolds(lines), new Set([2]))], [3, 4])
  })
})
