import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { it } from 'node:test'
import { pathToFileURL } from 'node:url'
import { isObject } from '../src/json.ts'
import { vendorKit } from '../src/vendor.ts'

const KIT = path.resolve(import.meta.dirname, '..')

function dist(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-vendor-'))
  fs.writeFileSync(path.join(dir, 'package.json'), '{ "type": "module" }')
  const out = path.join(dir, 'dist')
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(out, rel)), { recursive: true })
    fs.writeFileSync(path.join(out, rel), text)
  }
  return out
}

it('compiles the kit into dist/kit and points every import at it, from any depth', async () => {
  const out = dist({
    'bin/tool.js':
      "import { messageOf } from '@tiniestfox/kit/errors'\nexport const m = messageOf('x')\n",
    'src/lib/deep.js':
      "import { parseArgs } from \"@tiniestfox/kit/args\"\nexport const f = parseArgs(['--a', 'b']).flags\n",
  })
  const { rewritten } = vendorKit(KIT, out)
  assert.deepEqual(rewritten.toSorted(), ['bin/tool.js', 'src/lib/deep.js'])
  assert.match(
    fs.readFileSync(path.join(out, 'bin/tool.js'), 'utf8'),
    /from '\.\.\/kit\/errors\.js'/,
  )
  assert.match(
    fs.readFileSync(path.join(out, 'src/lib/deep.js'), 'utf8'),
    /from "\.\.\/\.\.\/kit\/args\.js"/,
  )
  // The proof is that it loads: the kit's own imports inside dist/kit resolve too.
  const deep: unknown = await import(pathToFileURL(path.join(out, 'src/lib/deep.js')).href)
  assert.ok(isObject(deep))
  assert.deepEqual(deep['f'], { a: 'b' })
})

it('refuses an import of a module the kit does not export', () => {
  const out = dist({ 'a.js': "import { x } from '@tiniestfox/kit/nope'\n" })
  assert.throws(
    () => vendorKit(KIT, out),
    /imports @tiniestfox\/kit\/nope, which the kit does not export/,
  )
})
