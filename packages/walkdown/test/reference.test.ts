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

  it('has a section per named shape, with every block', () => {
    const text = reference()
    const sections = text
      .split('\n')
      .filter((l) => l.startsWith('## '))
      .map((l) => l.slice(3))
    for (const expected of [
      'Record',
      'Claim',
      'excerpt',
      'table',
      'before-after',
      'shift',
      'image',
      'gallery',
      'Shot group',
      'Shot',
      'flow',
      'Hop',
      'Side',
    ]) {
      assert.ok(sections.includes(expected), `no section ${expected}`)
    }
    assert.equal(new Set(sections).size, sections.length, 'a section is repeated')
  })

  it('names only what the page draws: no removed field is left in it', () => {
    const text = reference()
    for (const gone of [
      '`items`',
      '`detail`',
      '`figure`',
      '`edges`',
      '`axes`',
      '`when`',
      '`notes`',
      '`on`',
    ])
      assert.ok(!text.includes(`| ${gone} |`), gone)
  })

  it('describes what an author writes: headers without an id or a body, and figures as fences', () => {
    const text = reference()
    for (const field of ['`id`', '`body`', '`type`'])
      assert.ok(!text.includes(`| ${field} |`), field)
    assert.match(
      text,
      /\| `claims` \| list of one of text, \[Section\]\(#section\) \| The supporting claims, by id/,
    )
    for (const type of ['before-after', 'shift', 'excerpt', 'table', 'image', 'gallery', 'flow'])
      assert.ok(text.includes(`Written as a fence: \`\`\`\` \`\`\`yaml ${type} \`\`\`\`.`), type)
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
