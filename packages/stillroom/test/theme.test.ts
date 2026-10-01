import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { it } from 'node:test'
import { tokensCss } from '../src/page/config.ts'
import { PKG_ROOT } from '../src/lib/paths.ts'

it('tokens.css is what the config makes — run `pnpm tokens` when it is not', () => {
  assert.equal(fs.readFileSync(path.join(PKG_ROOT, 'src/page/tokens.css'), 'utf8'), tokensCss())
})
