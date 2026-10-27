import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { after, describe, it } from 'node:test'
import { scratchRepo } from './repo.ts'
import { ROOT } from './support.ts'

/* The commands as an agent runs them: `check` reports and never fails. */

const BIN = path.join(ROOT, 'bin', 'longhand.ts')

const longhand = (cwd: string, ...args: string[]) =>
  spawnSync(process.execPath, [BIN, ...args], { cwd, encoding: 'utf8' })

describe('longhand check', () => {
  it('reports breaks as warnings in the report form and exits zero', () => {
    const run = longhand(ROOT, 'check', 'fixtures')
    assert.equal(run.status, 0, run.stderr)
    assert.match(run.stdout, /^ {2}warning {2}fixtures\/broken\.ts:1 {2}does not parse/m)
    assert.match(run.stdout, /^ {2}4 files: 6 warnings$/m)
  })

  it('prints the warnings as JSON', () => {
    const run = longhand(ROOT, 'check', 'fixtures/overlay.ts', '--json')
    assert.equal(run.status, 0, run.stderr)
    const out: unknown = JSON.parse(run.stdout)
    assert.match(JSON.stringify(out), /"where":"fixtures\/overlay\.ts:31"/)
  })

  describe('with no path', () => {
    const repo = scratchRepo({ 'a.ts': '// # A\n\n/** One. */\nexport function a() {}\n' })
    after(() => repo.remove())

    it('checks the files changed since the merge base with main', () => {
      repo.git('switch', '-q', '-c', 'work')
      repo.write('b.ts', 'export function b() {}\n')
      const run = longhand(repo.dir, 'check')
      assert.equal(run.status, 0, run.stderr)
      assert.match(run.stdout, /b\.ts:1 {2}no `#` title/)
      assert.doesNotMatch(run.stdout, /a\.ts/)
      assert.match(run.stdout, /1 file: 2 warnings/)
    })
  })
})
