// # What a design reads
//
// Whether a failure can be put down to a round's own folder, and where to look for it being
// put right, over the ways a design reaches what it draws from.

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { it } from 'node:test'
import { discover, INJECT_RUNTIME } from '../src/lib/paths.ts'
import { readsOf, type Reads } from '../src/lib/reads.ts'
import { design, library, linked, type Library } from './library.ts'

const ROUND = '2026-02/study-1/2026-02-01-v1'

/** What the one design of a fresh library reads, its round given some more files. */
async function reads(
  imports: string,
  more: Record<string, string> = {},
  config: unknown = {},
  prepare: (at: Library) => void = () => {},
): Promise<Reads & { root: string }> {
  const at = library('reads', { studies: 1 })
  prepare(at)
  fs.writeFileSync(path.join(at.dir, 'atelier.config.json'), JSON.stringify(config))
  at.write(`${ROUND}/a.tsx`, design('Study 1', imports, '<Parts />'), 0)
  for (const [file, text] of Object.entries(more)) at.write(`${ROUND}/${file}`, text, 0)
  const round = discover(at.dir)[0]?.rounds[0]
  const first = round?.designs.find(({ name }) => name === 'a')
  assert.ok(round !== undefined && first !== undefined)
  return { ...(await readsOf(at.dir, round, [first])), root: path.dirname(at.dir) }
}

it('keeps to the folder when everything read is in it, missing or not', async () => {
  const own = await reads(`import { Parts } from './parts'\nimport { useState } from 'react'`, {
    'parts.tsx': `import './nowhere'\nimport './look.css'\nexport const Parts = () => null`,
    'look.css': `.a { background: url('/mark.svg') }`,
  })
  assert.equal(own.outside, false)
  assert.equal(own.host, false)
  assert.ok(own.paths.some((file) => file.endsWith('v1/nowhere.ts')))
})

it('sees past the folder, through an alias, a neighbour or a package', async () => {
  const config = { alias: { '@': 'src' } }
  const aliased = await reads(`import { label as Parts } from '@/label'`, {}, config)
  assert.equal(aliased.outside, true)
  assert.ok(aliased.paths.includes(path.join(aliased.root, 'src/label.ts')))

  const missing = await reads(`import { Parts } from './parts'`, {
    'parts.tsx': `export { Parts } from '../../../../src/gone'`,
  })
  assert.equal(missing.outside, true)
  assert.ok(missing.paths.includes(path.join(missing.root, 'src/gone.tsx')))

  const packaged = await reads(`import { Parts } from '@acme/parts/all'`)
  assert.equal(packaged.outside, true)
  assert.ok(packaged.paths.includes(path.join(packaged.root, 'node_modules/@acme/parts')))
})

it('follows a linked package to its source, and says where one that is broken would be mended', async () => {
  const from = `import { word as Parts } from '@acme/ui'`
  const whole = await reads(from, {}, {}, linked)
  assert.equal(whole.outside, true)
  for (const file of ['package.json', 'src/index.ts', 'src/word.ts']) {
    assert.ok(whole.paths.includes(path.join(whole.root, 'packages/ui', file)), file)
  }
  // Its entry is gone, so where it will come back is the folder it was in.
  const gutted = await reads(from, {}, {}, (at) => {
    fs.rmSync(path.join(path.dirname(linked(at)), 'index.ts'))
  })
  assert.ok(gutted.paths.includes(path.join(gutted.root, 'packages/ui/src')))
})

it('trusts `atelier.ts` only as it ships', async () => {
  const shipped = await reads('')
  assert.equal(shipped.outside, false)
  const file = path.join(shipped.root, '.atelier/atelier.ts')
  assert.ok(shipped.paths.includes(file))
  const edited = await reads('', {}, {}, ({ dir }) => {
    fs.appendFileSync(path.join(dir, 'atelier.ts'), 'export const = broken')
  })
  assert.equal(edited.outside, true)
  assert.equal(edited.host, false)
})

it('adds what the server read, leaving out what is no file and what is atelier’s own', async () => {
  const at = library('reads-also', { studies: 1 })
  const round = discover(at.dir)[0]?.rounds[0]
  assert.ok(round !== undefined)
  const own = ['\0virtual/api.js', path.join(at.dir, '.cache/entry.css'), INJECT_RUNTIME]
  assert.equal((await readsOf(at.dir, round, round.designs, own)).outside, false)
  const more = await readsOf(at.dir, round, round.designs, [...own, at.app])
  assert.equal(more.outside, true)
  assert.ok(more.paths.includes(at.app))
})

it('counts a stylesheet the config puts in every page', async () => {
  const styled = await reads(`import { Parts } from './parts'`, {}, { css: ['src/label.ts'] })
  assert.equal(styled.outside, true)
})

it('leaves out an import only for types, and reads on past a file that does not parse', async () => {
  const typed = await reads(
    `import type { Label } from '../../../../src/label'\nimport { Parts } from './parts'`,
    { 'parts.tsx': 'export const = broken' },
  )
  assert.equal(typed.outside, false)
  assert.ok(typed.paths.some((file) => file.endsWith('v1/parts.tsx')))
})

it('knows a design that draws the host’s components, itself or through another file', async () => {
  assert.equal((await reads(`import { RemoteComponent as Parts } from 'atelier'`)).host, true)
  const through = await reads(`import { Parts } from './parts'`, {
    'parts.tsx': `export { RemoteComponent as Parts } from 'atelier'`,
  })
  assert.equal(through.host, true)
})
