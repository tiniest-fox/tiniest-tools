import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
// The one file under `app/` these tests reach: it imports nothing, so Node can load
// it. The rest of `app/` resolves its imports the bundler's way, without extensions.
import { isExpanded, isRelayedKey, settleFull, stepKey } from '../app/lib/full.ts'

describe('?full', () => {
  it('is left alone when absent, when it names the whole, and while specimens are unknown', () => {
    assert.equal(settleFull(null, ['a']), null)
    assert.equal(settleFull('', ['a']), '')
    // Null keys is "not declared yet": judging now would reject every valid key.
    assert.equal(settleFull('a', null), 'a')
    assert.equal(settleFull('gone', null), 'gone')
  })

  it('keeps a key that names a specimen', () => {
    assert.equal(settleFull('error', ['rest', 'error']), 'error')
  })

  it('falls back to the whole sheet, not to unexpanded, for a key naming none', () => {
    assert.equal(settleFull('renamed', ['rest', 'error']), '')
    // A page and a catalogue entry have no specimens at all.
    assert.equal(settleFull('anything', []), '')
  })
})

describe('stepping one specimen', () => {
  const keys = ['rest', 'focus', 'error']

  it('walks its siblings in sheet order', () => {
    assert.equal(stepKey(keys, 'rest', 1), 'focus')
    assert.equal(stepKey(keys, 'error', -1), 'focus')
  })

  it('wraps at both ends', () => {
    assert.equal(stepKey(keys, 'error', 1), 'rest')
    assert.equal(stepKey(keys, 'rest', -1), 'error')
  })

  it('stays put on a set of one, and on a key that is not in the set', () => {
    assert.equal(stepKey(['only'], 'only', 1), 'only')
    assert.equal(stepKey(keys, 'gone', 1), 'gone')
    assert.equal(stepKey([], 'gone', -1), 'gone')
  })
})

describe('what an expanded frame relays', () => {
  it('is Escape and the two arrows, and no other key', () => {
    assert.ok(isRelayedKey('Escape'))
    assert.ok(isRelayedKey('ArrowLeft'))
    assert.ok(isRelayedKey('ArrowRight'))
    assert.ok(!isRelayedKey('a'))
    assert.ok(!isRelayedKey('Enter'))
    assert.ok(!isRelayedKey(undefined))
  })
})

describe('whether it is expanded', () => {
  it('is, at a desk, whatever the key names', () => {
    for (const sheet of [true, false]) {
      assert.equal(isExpanded('', { phone: false, bare: false, sheet }), true)
      assert.equal(isExpanded('error', { phone: false, bare: false, sheet }), true)
    }
  })

  it('on a phone only says which specimen of a sheet, until it is asked for bare', () => {
    assert.equal(isExpanded('error', { phone: true, bare: false, sheet: true }), false)
    assert.equal(isExpanded('error', { phone: true, bare: true, sheet: true }), true)
    // A page has no specimen to name, so a link expanded at a desk opens expanded.
    assert.equal(isExpanded('', { phone: true, bare: false, sheet: false }), true)
  })

  it('is not with no key, whatever else is said', () => {
    assert.equal(isExpanded(null, { phone: true, bare: true, sheet: false }), false)
  })
})
