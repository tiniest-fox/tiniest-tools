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
  const take = path.join(root, '.experiments/mite/label/take-2')
  fs.writeFileSync(
    path.join(take, 'pipeline.yaml'),
    'steps:\n  - script: \'cat >/dev/null; echo "{\\"cwd\\": \\"$(pwd)\\"}"; exit 2\'\n    writes: where\n',
  )
  const run = stillroom(sub, 'run', 'mite/label/take-2')
  assert.match(run.stdout, /^where {2}failed: exited 2$/m)
  assert.equal(run.status, 1)
  fs.writeFileSync(
    path.join(take, 'pipeline.yaml'),
    'steps:\n  - script: \'cat >/dev/null; echo "{\\"cwd\\": \\"$(pwd)\\"}"\'\n    writes: where\n',
  )
  assert.equal(stillroom(sub, 'run', 'mite/label/take-2').status, 0)
  assert.equal(
    fs.readFileSync(path.join(take, 'exhibits/where.jsonl'), 'utf8'),
    `{"cwd":"${root}"}\n`,
  )
  const check = stillroom(sub, 'check', 'mite')
  assert.equal(check.status, 0, check.stdout)
  assert.match(check.stdout, /warning +mite\/label\/take-2\/take.yaml +intent: say what/)
  assert.match(check.stdout, /warning +mite\/label\/take-2\/take.yaml +verdict: it has run/)
  assert.match(check.stdout, /mite: 3 warnings$/m)
})

it('refuses run with a command, and take with --trial, saying what replaced them', () => {
  const root = repoWith(EXPERIMENT)
  const run = stillroom(root, 'run', 'mite/label/take-1', '--', 'python', 'code.py')
  assert.notEqual(run.status, 0)
  assert.match(run.stderr, /pipeline.yaml/)
  const take = stillroom(root, 'take', 'mite/label/take-2', '--trial')
  assert.notEqual(take.status, 0)
  assert.match(take.stderr, /stillroom run <take> --trial/)
})

it('fails check on an error, and lists experiments when open has no name', () => {
  const root = repoWith({ ...EXPERIMENT, 'mite/experiment.yaml': 'title: x\n' })
  assert.equal(stillroom(root, 'check', 'mite').status, 1)
  const list = stillroom(root, 'open')
  assert.equal(list.status, 0)
  assert.match(list.stdout, /^ +mite +mite$/m)
})

it('writes the skill with init, and the pseudo skill beside it', () => {
  const root = repoWith({})
  assert.equal(stillroom(root, 'init').status, 0)
  assert.ok(fs.existsSync(path.join(root, '.claude/skills/stillroom/SKILL.md')))
  assert.match(
    fs.readFileSync(path.join(root, '.claude/skills/pseudo/SKILL.md'), 'utf8'),
    /^name: pseudo$/m,
  )
  assert.match(stillroom(root, 'init').stdout, /^\.claude\/skills\/pseudo: current$/m)
})
