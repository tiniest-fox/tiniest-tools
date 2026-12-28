import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { git } from '@tiniestfox/kit/git'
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

/** A repository an earlier atelier set up, by what its `.gitignore` was left saying. */
function setUpBefore(name: string, ignore = '.atelier/**/.shots/\n'): string {
  const root = tmpDir(name)
  execFileSync('git', ['init', '-q', root])
  fs.writeFileSync(path.join(root, '.gitignore'), ignore)
  return root
}

const DESIGN = '.atelier/2026-12/checkout/2026-12-01-v1/ledger.tsx'
const CONFIG = '.atelier/atelier.config.json'

/** Which of these paths git ignores, by its own account. */
const ignored = (root: string, ...files: string[]): string[] =>
  (git(root, ['check-ignore', '--', ...files]) ?? '').split('\n').filter((line) => line !== '')

describe('studies and git', () => {
  it('keeps studies out of a new repository, and its config file in', () => {
    const root = tmpDir('init-new')
    execFileSync('git', ['init', '-q', root])
    fs.writeFileSync(path.join(root, '.gitignore'), 'node_modules')
    ensureInit(root)
    assert.deepEqual(ignored(root, DESIGN, CONFIG, '.atelier/proof/a.tsx'), [
      DESIGN,
      '.atelier/proof/a.tsx',
    ])
    const text = fs.readFileSync(path.join(root, '.gitignore'), 'utf8')
    assert.match(text, /^node_modules\n/)
    ensureInit(root)
    assert.equal(fs.readFileSync(path.join(root, '.gitignore'), 'utf8'), text)
    // Marking the config file generated would fold it away in review.
    assert.ok(!fs.existsSync(path.join(root, '.gitattributes')))
  })

  it('counts a repository holding only a config file as new', () => {
    const root = tmpDir('init-config-first')
    execFileSync('git', ['init', '-q', root])
    fs.mkdirSync(path.join(root, '.atelier'))
    fs.writeFileSync(path.join(root, CONFIG), '{}')
    ensureInit(root)
    assert.deepEqual(ignored(root, DESIGN, CONFIG), [DESIGN])
  })

  it('leaves the rule of a repository already set up alone, cloned or not', () => {
    // No `.atelier/` in either, as in a fresh clone.
    const commits = setUpBefore('init-commits')
    const ignores = setUpBefore('init-ignores', '/.atelier/\n')
    // Set up, with every line about it since taken out.
    const bare = setUpBefore('init-bare', '')
    fs.mkdirSync(path.join(bare, '.atelier'))
    fs.writeFileSync(path.join(bare, '.atelier', 'atelier.ts'), '')

    for (const [root, expected] of [
      [commits, []],
      [ignores, [DESIGN, CONFIG]],
      [bare, []],
    ] as const) {
      ensureInit(root)
      ensureInit(root)
      assert.deepEqual(ignored(root, DESIGN, CONFIG), expected, root)
    }
  })

  it('does not put the rule back once somebody takes it out', () => {
    const root = tmpDir('init-opt-in')
    execFileSync('git', ['init', '-q', root])
    ensureInit(root)
    const file = path.join(root, '.gitignore')
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('.atelier/*\n', ''))
    ensureInit(root)
    const shot = '.atelier/2026-12/checkout/2026-12-01-v1/.shots/ledger.png'
    assert.deepEqual(ignored(root, DESIGN, CONFIG, shot), [shot])
  })
})

it('creates .gitattributes marking the studies generated, where they are committed', () => {
  const root = setUpBefore('init-attrs-create')
  const { notes } = ensureInit(root)
  assert.equal(
    fs.readFileSync(path.join(root, '.gitattributes'), 'utf8'),
    '# atelier — studies collapsed in review diffs\n.atelier/** linguist-generated\n',
  )
  assert.ok(notes.includes('.gitattributes created'))
})

it('appends to an existing .gitattributes without rewriting its lines', () => {
  const root = setUpBefore('init-attrs-append')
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
    const root = setUpBefore('init-attrs-present')
    const file = path.join(root, '.gitattributes')
    fs.writeFileSync(file, `${line}\n`)
    const { notes } = ensureInit(root)
    assert.equal(fs.readFileSync(file, 'utf8'), `${line}\n`)
    assert.ok(!notes.some((note) => note.startsWith('.gitattributes')))
  }
})
