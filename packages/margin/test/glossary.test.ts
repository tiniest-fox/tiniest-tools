import assert from 'node:assert/strict'
import path from 'node:path'
import { describe, it } from 'node:test'
import { termsOf } from '@tiniestfox/kit/glossary'
import { failed } from '@tiniestfox/kit/report'
import { glossaryProblems, termsInMarkdown, usesOf } from '../src/record/glossary.ts'
import { folderFiles, loadRecord, type Loaded } from '../src/record/load.ts'
import type { MarginRecord } from '../src/record/model.ts'
import { formatProblem, toDiagnostic } from '../src/record/problems.ts'
import { RECORD, tmpDir, writeRecord } from './support.ts'

/*
 * The record's glossary: read from `glossary.yaml`, the words two entries claim refused at
 * their line, and a term nothing marks warned about, with fences and links' words skipped as
 * the page skips them.
 */

const load = (files: Readonly<Record<string, string>>): Loaded =>
  loadRecord(folderFiles(writeRecord(path.join(tmpDir('glossary'), 'r'), files)))

function loaded(files: Readonly<Record<string, string>>): MarginRecord {
  const result = load(files)
  if (!result.ok) throw new Error(result.problems.map(formatProblem).join('\n'))
  return result.record
}

const withGlossary = (yaml: string, index = RECORD['index.md'] ?? ''): Record<string, string> => ({
  ...RECORD,
  'index.md': index,
  'glossary.yaml': yaml,
})

describe('glossary', () => {
  it('reads a record without glossary.yaml as having no terms, and finds nothing wrong', () => {
    const record = loaded(RECORD)
    assert.deepEqual(record.glossary, [])
    assert.deepEqual(glossaryProblems(record), [])
  })

  it('refuses an entry that breaks the schema at its line', () => {
    const result = load(withGlossary('- term: core\n  definition: The heart.\n- term: tidy\n'))
    assert.ok(!result.ok)
    assert.deepEqual(result.problems.map(formatProblem), [
      'glossary.yaml:3  [1].definition: Invalid input: expected string, received undefined',
    ])
  })

  it('places a word two entries claim at its line in glossary.yaml, as an error', () => {
    const record = loaded(
      withGlossary(
        [
          '- term: core change',
          '  definition: The heart of it.',
          '- term: tidying',
          '  aliases:',
          '    - Core Change',
          '  definition: Clearing up.',
        ].join('\n'),
      ),
    )
    const problems = glossaryProblems(record)
    // push refuses what check fails.
    assert.equal(failed(problems.map(toDiagnostic)), true)
    assert.deepEqual(
      problems.filter((p) => p.level === 'error').map((p) => [p.level, formatProblem(p)]),
      [
        [
          'error',
          'glossary.yaml:5  [1].aliases[0]: "Core Change" is already claimed by the term "core change"',
        ],
      ],
    )
  })

  it('warns about a term used only in a fence or a link, and lists where the others are used', () => {
    const index = [
      '---',
      'title: Change the app',
      'groups: [core, tidy]',
      '---',
      'The change, introduced, with a `relay` and a [ghost](https://example.com).',
      '',
      '```',
      'phantom',
      '```',
    ].join('\n')
    const record = loaded(
      withGlossary(
        [
          '- term: relay',
          '  definition: Code span.',
          '- term: ghost',
          '  definition: Only in a link.',
          '- term: phantom',
          '  definition: Only in a fence.',
          '- term: line',
          '  definition: Used in notes and concerns.',
          '- term: tidying up',
          "  definition: The tidy group's text.",
        ].join('\n'),
        index,
      ),
    )
    assert.deepEqual(
      usesOf(record).map((t) => [t.term, t.introduction, t.groups]),
      [
        ['relay', true, []],
        ['ghost', false, []],
        ['phantom', false, []],
        ['line', false, ['core', 'tidy']],
        ['tidying up', false, ['tidy']],
      ],
    )
    // A warning alone does not fail check, so push still goes ahead.
    assert.equal(failed(glossaryProblems(record).map(toDiagnostic)), false)
    assert.deepEqual(
      glossaryProblems(record).map((p) => [p.level, formatProblem(p)]),
      [
        [
          'warning',
          `glossary.yaml:3  [1].term: "ghost" is never used in the record's prose: correct its words or aliases, or take it out`,
        ],
        [
          'warning',
          `glossary.yaml:5  [2].term: "phantom" is never used in the record's prose: correct its words or aliases, or take it out`,
        ],
      ],
    )
  })

  it('counts a code span only when a term is its whole text', () => {
    const terms = termsOf([{ term: 'relay' }])
    assert.deepEqual(termsInMarkdown(terms, 'a `relay` and `relay.send()`'), [0])
  })
})
