import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { asBoolean, asList, asString, parseArgs } from '../src/args.ts'

describe('parseArgs', () => {
  it('reads --key value, --key=value, a bare flag and positionals', () => {
    const { flags, positional } = parseArgs(['one', '--out', 'x.html', '--repo=.', '--json', 'two'])
    assert.deepEqual(positional, ['one'])
    assert.deepEqual(flags, { out: 'x.html', repo: '.', json: 'two' })
  })

  it('never lets a boolean consume the next argument', () => {
    const { flags, positional } = parseArgs(['--json', 'list'], { booleans: ['json'] })
    assert.deepEqual(flags, { json: true })
    assert.deepEqual(positional, ['list'])
  })

  it('collapses a repeated key into an array, in order', () => {
    assert.deepEqual(parseArgs(['--set', 'a=1', '--set', 'b=2']).flags, { set: ['a=1', 'b=2'] })
  })

  it('files an alias under its long name, and honours booleans through it', () => {
    assert.deepEqual(parseArgs(['-p', '3000'], { alias: { p: 'port' } }).flags, { port: '3000' })
    const { flags, positional } = parseArgs(['-o', 'x'], {
      alias: { o: 'open' },
      booleans: ['open'],
    })
    assert.deepEqual(flags, { open: true })
    assert.deepEqual(positional, ['x'])
  })

  it('treats a lone - as a positional', () => {
    assert.deepEqual(parseArgs(['-']).positional, ['-'])
  })
})

describe('reading a flag', () => {
  it('takes the last string, and nothing from a bare flag', () => {
    assert.equal(asString(['a', 'b']), 'b')
    assert.equal(asString(true), undefined)
    assert.equal(asString(undefined), undefined)
  })

  it('lists a flag however many times it was passed', () => {
    assert.deepEqual(asList(undefined), [])
    assert.deepEqual(asList('a'), ['a'])
    assert.deepEqual(asList(['a', 'b']), ['a', 'b'])
  })

  it('is true only for a bare flag', () => {
    assert.equal(asBoolean(true), true)
    assert.equal(asBoolean('true'), false)
    assert.equal(asBoolean(undefined), false)
  })
})
