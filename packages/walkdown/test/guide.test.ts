import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'
import { checkRecord } from '../src/cli/check.ts'
import { PKG_ROOT } from '../src/lib/paths.ts'
import { formatProblem } from '../src/record/problems.ts'
import { EXAMPLE, guide } from '../src/reference/guide.ts'

describe('format guide', () => {
  it('is checked in as generated: run `pnpm guide` when this fails', () => {
    const onDisk = fs.readFileSync(path.join(PKG_ROOT, 'FORMAT.md'), 'utf8')
    assert.equal(onDisk, guide())
  })

  it('shows an example record that check accepts without a warning', () => {
    const checked = checkRecord(fileURLToPath(EXAMPLE))
    assert.deepEqual(checked.problems.map(formatProblem), [])
    assert.equal(checked.ok, true)
  })
})
