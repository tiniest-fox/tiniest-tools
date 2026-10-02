import assert from 'node:assert/strict'
import { it } from 'node:test'
import { portOf, takeUrl } from '../src/experiment/place.ts'

it('gives each experiment a port of its own that is the same every time', () => {
  assert.equal(portOf('kit-candidates'), portOf('kit-candidates'))
  assert.notEqual(portOf('kit-candidates'), portOf('mite'))
  for (const name of ['a', 'mite', 'kit-candidates']) {
    assert.ok(portOf(name) >= 4870 && portOf(name) < 5870)
  }
  assert.equal(
    takeUrl('mite', '#bench/label/take-1'),
    `http://127.0.0.1:${portOf('mite')}/#bench/label/take-1`,
  )
})
