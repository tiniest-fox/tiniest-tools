import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { init, refreshSkill, writeSkill } from '../src/cli/init.ts'
import { PKG_ROOT, TEMPLATES } from '../src/lib/paths.ts'
import { tmpDir } from './support.ts'

describe('init', () => {
  it('writes the skill, and a second run writes nothing', () => {
    const dir = path.join(tmpDir('init'), '.claude', 'skills', 'walkdown')
    const first = writeSkill(dir)
    assert.ok(first.written.includes('SKILL.md'))
    assert.equal(
      fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8'),
      fs.readFileSync(path.join(TEMPLATES, 'skill', 'SKILL.md'), 'utf8'),
    )
    assert.ok(first.written.includes('references/format.md'))
    assert.equal(
      fs.readFileSync(path.join(dir, 'references', 'format.md'), 'utf8'),
      fs.readFileSync(path.join(PKG_ROOT, 'FORMAT.md'), 'utf8'),
    )
    const pseudo = path.join(path.dirname(dir), 'pseudo')
    assert.deepEqual(first.pseudo.dir, pseudo)
    assert.ok(first.pseudo.written.includes('SKILL.md'))
    assert.match(fs.readFileSync(path.join(pseudo, 'SKILL.md'), 'utf8'), /^name: pseudo$/m)
    const second = writeSkill(dir)
    assert.deepEqual(second, {
      dir,
      written: [],
      removed: [],
      pseudo: { dir: pseudo, written: [], removed: [] },
    })
  })

  it('restores a copy that drifted, and leaves one current copy', () => {
    const dir = path.join(tmpDir('init-drift'), 'walkdown')
    writeSkill(dir)
    fs.writeFileSync(path.join(dir, 'SKILL.md'), 'edited by hand')
    const again = writeSkill(dir)
    assert.deepEqual(again.written, ['SKILL.md'])
    assert.deepEqual(
      fs.readdirSync(dir).filter((f) => f.endsWith('.md')),
      ['SKILL.md'],
    )
  })

  it('removes a reference no longer shipped, and nothing at the top level', () => {
    const dir = path.join(tmpDir('init-prune'), 'walkdown')
    writeSkill(dir)
    fs.mkdirSync(path.join(dir, 'references'), { recursive: true })
    fs.writeFileSync(path.join(dir, 'references', 'old.md'), 'stale')
    fs.writeFileSync(path.join(dir, 'HOUSE.md'), 'ours')
    const result = writeSkill(dir)
    assert.deepEqual(result.removed, ['references/old.md'])
    assert.ok(fs.existsSync(path.join(dir, 'HOUSE.md')))
  })

  it('writes into .claude/skills/walkdown under the working directory when given no directory', (t) => {
    t.mock.method(console, 'log', () => {})
    const root = tmpDir('init-default')
    init([], root)
    assert.ok(fs.existsSync(path.join(root, '.claude', 'skills', 'walkdown', 'SKILL.md')))
    assert.ok(fs.existsSync(path.join(root, '.claude', 'skills', 'pseudo', 'SKILL.md')))
  })

  it('refreshes a copy at the default place from a subdirectory, and creates none', () => {
    const root = tmpDir('init-refresh')
    const sub = path.join(root, 'app', 'models')
    fs.mkdirSync(sub, { recursive: true })
    refreshSkill(sub)
    assert.ok(!fs.existsSync(path.join(root, '.claude')))

    const dir = path.join(root, '.claude', 'skills', 'walkdown')
    writeSkill(dir)
    fs.writeFileSync(path.join(dir, 'SKILL.md'), 'stale')
    refreshSkill(sub)
    assert.equal(
      fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8'),
      fs.readFileSync(path.join(TEMPLATES, 'skill', 'SKILL.md'), 'utf8'),
    )
  })
})
