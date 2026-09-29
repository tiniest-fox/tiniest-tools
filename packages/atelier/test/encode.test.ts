import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { encodeValues, overridesFrom, parseSetValue, withOverride } from '../src/lib/encode.ts'

describe('--set', () => {
  it('reads numbers and booleans, and everything else as text', () => {
    assert.equal(parseSetValue('20'), 20)
    assert.equal(parseSetValue('true'), true)
    assert.equal(parseSetValue('false'), false)
    assert.equal(parseSetValue(''), '')
    assert.equal(parseSetValue('20px'), '20px')
  })

  it('reaches one level into a scope, and merges what names the same one', () => {
    assert.deepEqual(overridesFrom(['pad=8', 'heading.size=32', 'heading.bold=true']), {
      pad: 8,
      heading: { size: 32, bold: true },
    })
    assert.deepEqual(withOverride({ heading: { size: 32 } }, 'heading.bold', true), {
      heading: { size: 32, bold: true },
    })
  })

  it('refuses a pair with no =', () => {
    assert.throws(() => overridesFrom(['pad']), /--set expects key=value, got "pad"/)
  })
})

it('encodes values for a URL: base64url, no padding', () => {
  const encoded = encodeValues({ a: '??>' })
  assert.doesNotMatch(encoded, /[+/=]/)
  assert.deepEqual(JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')), { a: '??>' })
})
