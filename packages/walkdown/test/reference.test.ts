import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { z } from 'zod'
import { jsonSchema, reference } from '../src/reference/generate.ts'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Every property path in a JSON Schema, with whether it carries a description. */
function properties(schema: unknown, at = ''): [string, boolean][] {
  if (!isRecord(schema)) return []
  const record = schema
  const out: [string, boolean][] = []
  const props = record['properties']
  if (isRecord(props)) {
    for (const [name, field] of Object.entries(props)) {
      out.push([`${at}${name}`, isRecord(field) && typeof field['description'] === 'string'])
      out.push(...properties(field, `${at}${name}.`))
    }
  }
  for (const key of ['items', 'anyOf', 'oneOf', 'prefixItems', 'additionalProperties']) {
    const inner = record[key]
    if (Array.isArray(inner))
      inner.forEach((s, i) => out.push(...properties(s, `${at}${key}[${i}].`)))
    else out.push(...properties(inner, `${at}${key}.`))
  }
  return out
}

describe('reference', () => {
  it('describes every field of the schema', () => {
    const parsed: unknown = JSON.parse(jsonSchema())
    const missing = properties(parsed)
      .filter(([, described]) => !described)
      .map(([name]) => name)
    assert.deepEqual(missing, [])
  })

  it('has a section per named shape, with every block and note kind', () => {
    const text = reference()
    const sections = text
      .split('\n')
      .filter((l) => l.startsWith('## '))
      .map((l) => l.slice(3))
    for (const expected of [
      'Record',
      'Element',
      'Headline',
      'Exposes row',
      'Page',
      'prose',
      'excerpt',
      'table',
      'before-after',
      'image',
      'hunks',
      'decision',
      'drift',
      'open',
      'warning',
      'info',
      'Set aside',
      'Mark',
    ]) {
      assert.ok(sections.includes(expected), `no section ${expected}`)
    }
    assert.equal(new Set(sections).size, sections.length, 'a section is repeated')
  })

  it('says what is not supported yet, from the descriptions', () => {
    const text = reference()
    assert.match(text, /`schema` draws changed data shapes as field tables — not supported yet/)
    assert.match(text, /Axes are not supported yet/)
    assert.match(text, /Only a straight line is supported yet/)
  })

  it('keeps table cells free of unescaped bars', () => {
    for (const line of reference()
      .split('\n')
      .filter((l) => l.startsWith('| `'))) {
      const cells = line.split(/(?<!\\)\|/).slice(1, -1)
      assert.equal(cells.length, 3, line)
    }
  })

  it('prints JSON Schema a validator accepts', () => {
    const parsed: unknown = JSON.parse(jsonSchema())
    assert.equal(
      z.object({ $schema: z.string(), type: z.literal('object') }).safeParse(parsed).success,
      true,
    )
  })
})
