import assert from 'node:assert/strict'
import { it } from 'node:test'
import { messageOf, UsageError } from '../src/errors.ts'

it('gives one line for anything thrown', () => {
  assert.equal(messageOf(new UsageError('no record')), 'no record')
  assert.equal(messageOf('plain'), 'plain')
  assert.equal(messageOf(42), 'unknown error')
  assert.equal(new UsageError('x').name, 'UsageError')
})
