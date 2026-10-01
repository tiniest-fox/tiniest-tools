import assert from 'node:assert/strict'
import { it } from 'node:test'
import { parseCsv } from '../src/exhibit/csv.ts'

it('keeps a quoted line break inside its cell, so one row stays one row', () => {
  assert.deepEqual(parseCsv('a,b\n"one\ntwo",3\n'), [
    ['a', 'b'],
    ['one\ntwo', '3'],
  ])
})

it('reads doubled quotes, commas in quotes, CRLF, a BOM and empty fields', () => {
  assert.deepEqual(parseCsv('﻿a,b,c\r\n"x, ""y""",,z\r\n'), [
    ['a', 'b', 'c'],
    ['x, "y"', '', 'z'],
  ])
  assert.deepEqual(parseCsv('a,b,'), [['a', 'b', '']])
  assert.deepEqual(parseCsv('a\nb'), [['a'], ['b']])
})

it('stops after a limit, for a header alone', () => {
  assert.deepEqual(parseCsv('h1,h2\n1,2\n3,4\n', 1), [['h1', 'h2']])
})
