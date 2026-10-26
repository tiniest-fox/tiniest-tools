import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { it } from 'node:test'
import { ensureInit } from '../src/cli/init.ts'
import { tmpDir } from './support.ts'

it('sets up a repository once, and a second run writes nothing', () => {
  const root = tmpDir('init')
  const first = ensureInit(root)
  assert.ok(first.notes.length > 0)
  assert.ok(fs.existsSync(path.join(root, '.claude', 'skills', 'atelier', 'SKILL.md')))
  assert.ok(fs.existsSync(path.join(root, '.claude', 'skills', 'atelier-proof', 'SKILL.md')))
  assert.deepEqual(ensureInit(root).notes, [])
})

it('restores a skill edited by hand, and never touches HOUSE.md once written', () => {
  const root = tmpDir('init-drift')
  ensureInit(root)
  const skill = path.join(root, '.claude', 'skills', 'atelier', 'SKILL.md')
  const house = path.join(root, '.claude', 'skills', 'atelier', 'HOUSE.md')
  fs.writeFileSync(skill, 'edited by hand')
  fs.writeFileSync(house, 'ours')
  ensureInit(root)
  assert.notEqual(fs.readFileSync(skill, 'utf8'), 'edited by hand')
  assert.equal(fs.readFileSync(house, 'utf8'), 'ours')
})

it('creates .gitattributes marking the studies generated', () => {
  const root = tmpDir('init-attrs-create')
  const { notes } = ensureInit(root)
  assert.equal(
    fs.readFileSync(path.join(root, '.gitattributes'), 'utf8'),
    '# atelier — studies collapsed in review diffs\n.atelier/** linguist-generated\n',
  )
  assert.ok(notes.includes('.gitattributes created'))
})

it('appends to an existing .gitattributes without rewriting its lines', () => {
  const root = tmpDir('init-attrs-append')
  const file = path.join(root, '.gitattributes')
  fs.writeFileSync(file, '* text=auto')
  const { notes } = ensureInit(root)
  assert.equal(
    fs.readFileSync(file, 'utf8'),
    '* text=auto\n\n# atelier — studies collapsed in review diffs\n.atelier/** linguist-generated\n',
  )
  assert.ok(notes.includes('.gitattributes + .atelier/** linguist-generated'))
})

it('leaves .gitattributes alone when the pattern already sets linguist-generated', () => {
  for (const line of ['.atelier/** linguist-generated=true', '.atelier/**  -linguist-generated']) {
    const root = tmpDir('init-attrs-present')
    const file = path.join(root, '.gitattributes')
    fs.writeFileSync(file, `${line}\n`)
    const { notes } = ensureInit(root)
    assert.equal(fs.readFileSync(file, 'utf8'), `${line}\n`)
    assert.ok(!notes.some((note) => note.startsWith('.gitattributes')))
  }
})
