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
