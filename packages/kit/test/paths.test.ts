import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { it } from 'node:test'
import { pathToFileURL } from 'node:url'
import { packageRoot } from '../src/paths.ts'

it('finds the root of the package the caller is in, from any depth under it', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-root-'))
  fs.writeFileSync(path.join(root, 'package.json'), '{}')
  const deep = path.join(root, 'dist', 'src', 'lib')
  fs.mkdirSync(deep, { recursive: true })
  const from = pathToFileURL(path.join(deep, 'paths.js')).href
  assert.equal(fs.realpathSync(packageRoot(from)), fs.realpathSync(root))
})

it('is the kit’s own root when the kit asks, which is why a tool passes its own URL', () => {
  const kit = path.resolve(import.meta.dirname, '..')
  assert.equal(packageRoot(import.meta.url), kit)
})
