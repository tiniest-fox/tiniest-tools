import assert from 'node:assert/strict'
import { it } from 'node:test'
import { termsOf, wordsOf } from '../src/glossary.ts'

const terms = termsOf([
  { term: 'take', aliases: ['takes'] },
  { term: 'take of record' },
  { term: 'storage key' },
])

it('matches whole words in any case, the longer word first', () => {
  const text = 'The Take of record beat two takes; the storage key held.'
  const hits = terms.find(text).map((h) => [text.slice(h.index, h.index + h.length), h.entry])
  assert.deepEqual(hits, [
    ['Take of record', 1],
    ['takes', 0],
    ['storage key', 2],
  ])
})

it('never matches inside a longer word, and matches across a line break', () => {
  assert.deepEqual(terms.find('retake mistakes'), [])
  assert.equal(terms.find('the storage\nkey').length, 1)
})

it('names the entry a whole text is, and lists an entry’s words', () => {
  assert.equal(terms.whole('Storage Key'), 2)
  assert.equal(terms.whole('key'), null)
  assert.deepEqual(wordsOf({ term: 'take', aliases: ['takes'] }), ['take', 'takes'])
  assert.deepEqual(termsOf([]).find('anything'), [])
})
