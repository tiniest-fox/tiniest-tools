import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { it } from 'node:test'
import { tokensCss } from '../src/view/config.ts'
import { ROOT } from './support.ts'

it('tokens.css is what the config makes — run `pnpm tokens` when it is not', () => {
  assert.equal(fs.readFileSync(path.join(ROOT, 'src/view/tokens.css'), 'utf8'), tokensCss())
})
