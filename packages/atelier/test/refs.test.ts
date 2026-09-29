import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ensureInit } from '../src/cli/init.ts'
import { discover, resolveRef } from '../src/lib/paths.ts'
import { tmpDir } from './support.ts'

// The seeded examples are a real .atelier/: two rounds of one study, one of another.
const { dir } = ensureInit(tmpDir('refs'))
const studies = discover(dir)

/** A ref that resolves to something, narrowed; a test for one that does not uses resolveRef. */
function ref(text: string): NonNullable<ReturnType<typeof resolveRef>> {
  const hit = resolveRef(studies, text)
  assert.ok(hit !== null, `${text} resolved to nothing`)
  return hit
}

describe('a loose ref', () => {
  it('is the latest round when it names only the study', () => {
    const hit = ref('example-field-states')
    assert.equal(hit.round?.name, 'v2')
    assert.equal(hit.design, null)
    assert.equal(hit.missing, null)
  })

  it('names a round, a design in the latest round, or a design in a round', () => {
    assert.equal(ref('example-field-states/v1').round?.name, 'v1')
    const latest = ref('example-field-states/field')
    assert.equal(latest.round?.name, 'v2')
    assert.equal(latest.design?.name, 'field')
    const pinned = ref('example-field-states/v1/field.tsx')
    assert.equal(pinned.round?.name, 'v1')
    assert.equal(pinned.design?.name, 'field')
  })

  it('may be pinned to a month', () => {
    assert.equal(ref('2026-01/example-marketing').study.slug, 'example-marketing')
    assert.equal(resolveRef(studies, '2025-12/example-marketing'), null)
  })

  it('names the segment that is missing rather than falling back to one near it', () => {
    assert.equal(ref('example-field-states/v9').missing, 'v9')
    assert.equal(ref('example-field-states/nope').missing, 'nope')
    assert.equal(resolveRef(studies, 'no-such-study'), null)
  })
})
