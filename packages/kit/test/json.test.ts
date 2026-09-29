import assert from 'node:assert/strict'
import { it } from 'node:test'
import { isObject } from '../src/json.ts'

it('is true for a plain object only', () => {
  assert.equal(isObject({ a: 1 }), true)
  assert.equal(isObject([]), false)
  assert.equal(isObject(null), false)
  assert.equal(isObject('x'), false)
})
