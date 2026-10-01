import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { it } from 'node:test'
import { rowsOf } from '../src/exhibit/lens.ts'
import { columnsOf, tableOf } from '../src/exhibit/table.ts'
import type { Lens } from '../src/experiment/model.ts'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stillroom-lens-'))
const csv = path.join(dir, 'q.csv')
fs.writeFileSync(csv, 'q,n,tag\na,5,x\nb,,y\nc,12,x\nd,7,\n')

const lens = (over: Partial<Lens>): Lens => ({
  id: 'l',
  name: 'l',
  description: null,
  question: null,
  where: [],
  sort: null,
  columns: null,
  ...over,
})

it('counts every row a lens lets through, and every row in the file', () => {
  const rows = rowsOf(
    tableOf(csv, 'csv'),
    lens({ where: [{ col: 'tag', op: 'eq', value: 'x' }] }),
    0,
    1,
  )
  assert.equal(rows.matched, 2)
  assert.equal(rows.total, 4)
  assert.deepEqual(rows.rows, [['a', '5', 'x']])
})

it('sorts numbers by value with empty cells last, and picks columns', () => {
  const desc = rowsOf(
    tableOf(csv, 'csv'),
    lens({ sort: { col: 'n', dir: 'desc' }, columns: ['q'] }),
    0,
    10,
  )
  assert.deepEqual(desc.columns, ['q'])
  assert.deepEqual(desc.rows, [['c'], ['d'], ['a'], ['b']])
  const asc = rowsOf(tableOf(csv, 'csv'), lens({ sort: { col: 'n', dir: 'asc' } }), 0, 10)
  assert.deepEqual(
    asc.rows.map((r) => r[0]),
    ['a', 'd', 'c', 'b'],
  )
})

it('applies every operator', () => {
  const t = tableOf(csv, 'csv')
  const count = (where: Lens['where']): number => rowsOf(t, lens({ where }), 0, 10).matched
  assert.equal(count([{ col: 'n', op: 'gt', value: 5 }]), 2)
  assert.equal(count([{ col: 'n', op: 'gte', value: 5 }]), 3)
  assert.equal(count([{ col: 'n', op: 'lt', value: 7 }]), 1)
  assert.equal(count([{ col: 'n', op: 'lte', value: 7 }]), 2)
  assert.equal(count([{ col: 'tag', op: 'neq', value: 'x' }]), 2)
  assert.equal(count([{ col: 'q', op: 'contains', value: 'C' }]), 1)
  assert.equal(count([{ col: 'tag', op: 'empty', value: null }]), 1)
  assert.equal(count([{ col: 'n', op: 'nonempty', value: null }]), 3)
  assert.equal(count([{ col: 'missing', op: 'nonempty', value: null }]), 0)
})

it('pages through the rows in batches', () => {
  const t = tableOf(csv, 'csv')
  const second = rowsOf(t, null, 2, 2)
  assert.equal(second.offset, 2)
  assert.deepEqual(
    second.rows.map((r) => r[0]),
    ['c', 'd'],
  )
})

it('reads JSONL: columns in first-seen order, nested values as JSON, bad lines counted', () => {
  const file = path.join(dir, 'calls.jsonl')
  fs.writeFileSync(file, '{"a":1,"b":{"x":2}}\nnot json\n{"c":true}\n[1]\n\n')
  const rows = rowsOf(tableOf(file, 'jsonl'), null, 0, 10)
  assert.deepEqual(rows.columns, ['a', 'b', 'c'])
  assert.deepEqual(rows.rows, [
    [1, '{"x":2}', null],
    [null, null, true],
  ])
  assert.equal(rows.skipped, 2)
  assert.deepEqual(columnsOf(file, 'jsonl'), ['a', 'b', 'c'])
})

it('reads a changed file again rather than serving the old rows', () => {
  const file = path.join(dir, 'change.csv')
  fs.writeFileSync(file, 'a\n1\n')
  assert.equal(tableOf(file, 'csv').rows.length, 1)
  fs.writeFileSync(file, 'a\n1\n2\n')
  assert.equal(tableOf(file, 'csv').rows.length, 2)
})
