import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { fenceSyntax } from '../src/ui/fence-syntax.ts'
import { highlight, isLanguage, languageOf } from '../src/ui/highlight.ts'
import { pseudoRuns } from '../src/ui/pseudo.ts'
import { fenceKey, fenceRunsOf, spansOf, type SyntaxHue } from '../src/ui/syntax.ts'

/** Each line's coloured pieces as `hue:text`, plain ink left out. */
function marked(text: string): string[][] {
  const lines = text.split('\n')
  return pseudoRuns(text).map((runs, i) =>
    spansOf(lines[i] ?? '', runs)
      .filter((s): s is { text: string; hue: SyntaxHue } => s.hue !== null)
      .map((s) => `${s.hue}:${s.text}`),
  )
}

describe('pseudo runs', () => {
  it('finds a rules line by its indented body alone, past blank lines and comments', () => {
    const got = marked(['in background, at most hourly', '', '  # why', '  warm()'].join('\n'))
    assert.deepEqual(got[0], ['rule:in', 'rule:background', 'rule:at', 'rule:most', 'rule:hourly'])
    assert.deepEqual(got[2], ['comment:# why'])
    assert.deepEqual(got[3], ['call:warm'])
  })

  it('leaves a statement with no body under it plain', () => {
    assert.deepEqual(marked('mark page done\nupdate progress'), [[], []])
  })

  it('colours a loop head’s rules only after its first comma', () => {
    const got = marked('each key in keys, parallel, timeout: 200ms\n  get(key)')
    assert.deepEqual(got[0], [
      'keyword:each',
      'keyword:in',
      'rule:parallel',
      'rule:timeout',
      'constant:200ms',
    ])
  })

  it('takes a handler for a rules line, `each retry` among them', () => {
    const got = marked('when: rate limited\n  wait\neach retry\n  log(attempt)\nfinally\n  close()')
    assert.deepEqual(got[0], ['rule:when', 'rule:rate', 'rule:limited'])
    assert.deepEqual(got[2], ['rule:each', 'rule:retry'])
    assert.deepEqual(got[4], ['rule:finally'])
  })

  it('keeps a hole, a string and a comment on a rules line in their own hues', () => {
    const got = marked('timeout: {whatever upstream allows}, "tag"  # note\n  fetch()')
    assert.deepEqual(got[0], [
      'rule:timeout',
      'hole:{whatever upstream allows}',
      'string:"tag"',
      'comment:# note',
    ])
  })

  it('colours the core as keywords, a defined name and a call as calls', () => {
    const got = marked(
      [
        'define warm(region)',
        '  if hits is low and not done',
        '    skip',
        '  else if {cold}',
        '    return count',
        '  keys = origin.get(region)',
      ].join('\n'),
    )
    assert.deepEqual(got[0], ['keyword:define', 'call:warm'])
    assert.deepEqual(got[1], ['keyword:if', 'keyword:is', 'keyword:and', 'keyword:not'])
    assert.deepEqual(got[2], ['keyword:skip'])
    assert.deepEqual(got[3], ['keyword:else', 'keyword:if', 'hole:{cold}'])
    assert.deepEqual(got[4], ['keyword:return'])
    assert.deepEqual(got[5], ['call:get'])
  })

  it('reads `in` and `is` as words outside a loop head or a condition', () => {
    assert.deepEqual(marked('log in user\ncheck the key is fresh'), [[], []])
  })

  it('takes `#` for a comment only where it starts a word', () => {
    assert.deepEqual(marked('compile C# here  # then ship'), [['comment:# then ship']])
  })

  it('runs an unclosed hole to the line’s end', () => {
    assert.deepEqual(marked('x = {half a thought'), [['hole:{half a thought']])
  })
})

describe('pseudo as a language', () => {
  it('is a language the highlighter takes, by name and by extension', () => {
    assert.equal(isLanguage('pseudo'), true)
    assert.equal(languageOf('flow.pseudo'), 'pseudo')
    assert.deepEqual(highlight('skip', 'pseudo'), pseudoRuns('skip'))
  })
})

describe('fence syntax', () => {
  const md = [
    'Some prose.',
    '',
    '```ts',
    'const a = 1',
    '```',
    '',
    '- a list item',
    '',
    '  ```pseudo',
    '  each x in xs, parallel',
    '    save(x)',
    '  ```',
    '',
    '```',
    'no language',
    '```',
    '',
    '```nonesuch',
    'unknown',
    '```',
  ].join('\n')
  const table = fenceSyntax([md])

  it('colours every fence with a known language, one in a list item too', () => {
    assert.deepEqual(Object.keys(table).toSorted(), [
      fenceKey('pseudo', 'each x in xs, parallel\n  save(x)'),
      fenceKey('ts', 'const a = 1'),
    ])
    assert.deepEqual(table[fenceKey('ts', 'const a = 1')], highlight('const a = 1', 'ts'))
  })

  it('is found by the page from a renderer’s class and text, its closing newline and all', () => {
    assert.deepEqual(
      fenceRunsOf(table, 'language-ts', 'const a = 1\n'),
      highlight('const a = 1', 'ts'),
    )
    assert.equal(fenceRunsOf(table, undefined, 'no language\n'), undefined)
    assert.equal(fenceRunsOf(table, 'language-ts', 'const b = 2\n'), undefined)
  })

  it('finds a fence whose body ends in a blank line, which the parser keeps', () => {
    const blank = fenceSyntax(['```ts\nconst c = 3\n\n```'])
    assert.deepEqual(Object.keys(blank), [fenceKey('ts', 'const c = 3\n')])
    // The renderer hands the block over as the parser's value and one newline more.
    assert.deepEqual(
      fenceRunsOf(blank, 'language-ts', 'const c = 3\n\n'),
      highlight('const c = 3\n', 'ts'),
    )
  })
})
