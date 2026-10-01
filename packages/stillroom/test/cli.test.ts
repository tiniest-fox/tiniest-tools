import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { it } from 'node:test'
import { PKG_ROOT } from '../src/lib/paths.ts'
import { EXPERIMENT, repoWith } from './support.ts'

const BIN = path.join(PKG_ROOT, 'bin/stillroom.ts')
const stillroom = (cwd: string, ...args: string[]) =>
  spawnSync(process.execPath, [BIN, ...args], { cwd, encoding: 'utf8' })

it('takes, runs and checks from a subdirectory, at the repository root', () => {
  const root = repoWith(EXPERIMENT)
  const sub = path.join(root, 'app')
  fs.mkdirSync(sub)
  assert.equal(stillroom(sub, 'take', 'mite/label/take-2').status, 0)
  const run = stillroom(
    sub,
    'run',
    'mite/label/take-2',
    '--',
    process.execPath,
    '-e',
    'console.log(process.cwd()); process.exit(2)',
  )
  assert.equal(run.stdout.trim(), root)
  assert.equal(run.status, 2)
  const check = stillroom(sub, 'check', 'mite')
  assert.equal(check.status, 0, check.stdout)
  assert.match(check.stdout, /warning +mite\/label\/take-2 +has run and has no note.md/)
  assert.match(check.stdout, /mite: 2 warnings$/m)
})

it('fails check on an error, and lists experiments when open has no name', () => {
  const root = repoWith({ ...EXPERIMENT, 'mite/experiment.yaml': 'title: x\n' })
  assert.equal(stillroom(root, 'check', 'mite').status, 1)
  const list = stillroom(root, 'open')
  assert.equal(list.status, 0)
  assert.match(list.stdout, /^ +mite +mite$/m)
})

it('writes the skill with init', () => {
  const root = repoWith({})
  assert.equal(stillroom(root, 'init').status, 0)
  assert.ok(fs.existsSync(path.join(root, '.claude/skills/stillroom/SKILL.md')))
})
