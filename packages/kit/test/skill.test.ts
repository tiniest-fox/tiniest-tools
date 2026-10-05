import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { it } from 'node:test'
import { syncPseudoSkill, syncSkill } from '../src/skill.ts'

function tree(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-skill-'))
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true })
    fs.writeFileSync(path.join(dir, rel), text)
  }
  return dir
}

it('writes what differs, and nothing on a re-run', () => {
  const source = tree({ 'SKILL.md': 'skill', 'references/a.md': 'a' })
  const dest = path.join(tree({}), 'skill')
  assert.deepEqual(syncSkill(source, dest), {
    written: ['SKILL.md', 'references/a.md'],
    removed: [],
  })
  assert.deepEqual(syncSkill(source, dest), { written: [], removed: [] })
  fs.writeFileSync(path.join(source, 'SKILL.md'), 'skill, changed')
  assert.deepEqual(syncSkill(source, dest).written, ['SKILL.md'])
})

it('removes a reference no longer shipped, and never a file at the top level', () => {
  const source = tree({ 'SKILL.md': 'skill', 'references/kept.md': 'k' })
  const dest = tree({ 'house.md': 'mine', 'references/gone.md': 'old' })
  assert.deepEqual(syncSkill(source, dest).removed, ['references/gone.md'])
  assert.equal(fs.readFileSync(path.join(dest, 'house.md'), 'utf8'), 'mine')
  assert.equal(fs.existsSync(path.join(dest, 'references', 'gone.md')), false)
})

it('writes the pseudo skill beside a tool skill, and nothing on a re-run', () => {
  const tool = path.join(tree({}), '.claude', 'skills', 'walkdown')
  const first = syncPseudoSkill(tool)
  assert.equal(first.dir, path.join(path.dirname(tool), 'pseudo'))
  assert.deepEqual(first.written, ['SKILL.md'])
  assert.match(fs.readFileSync(path.join(first.dir, 'SKILL.md'), 'utf8'), /^---\nname: pseudo\n/)
  assert.deepEqual(syncPseudoSkill(tool).written, [])
})
