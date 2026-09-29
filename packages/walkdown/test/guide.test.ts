import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { checkRecord } from '../src/cli/check.ts'
import { PKG_ROOT } from '../src/lib/paths.ts'
import { formatProblem } from '../src/record/problems.ts'
import { EXAMPLE, GUIDE_COPIES, guide } from '../src/reference/guide.ts'

describe('format guide', () => {
  it('is checked in as generated, in every copy: run `pnpm guide` when this fails', () => {
    const expected = guide()
    for (const file of GUIDE_COPIES) {
      const onDisk = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null
      assert.equal(onDisk, expected, path.relative(PKG_ROOT, file))
    }
  })

  it('is written to FORMAT.md and to the reference the skill ships', () => {
    assert.deepEqual(
      GUIDE_COPIES.map((file) => path.relative(PKG_ROOT, file)),
      ['FORMAT.md', path.join('templates', 'skill', 'references', 'format.md')],
    )
  })

  it('shows an example record folder that check accepts without a warning', () => {
    const checked = checkRecord(EXAMPLE)
    assert.deepEqual(checked.problems.map(formatProblem), [])
    assert.equal(checked.ok, true)
  })
})
