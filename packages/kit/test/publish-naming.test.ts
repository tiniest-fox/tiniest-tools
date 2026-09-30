import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, it } from 'node:test'
import { bucketFor, ownerName, repoName, slug } from '../src/publish/naming.ts'

function repo(remote: string | null): string {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'kit-naming-')), 'Local Dir')
  fs.mkdirSync(dir)
  execFileSync('git', ['init', '-q', dir])
  if (remote !== null) execFileSync('git', ['-C', dir, 'remote', 'add', 'origin', remote])
  return dir
}

describe('publish naming', () => {
  it('names the repository and its owner from the remote, in either shape', () => {
    const ssh = repo('git@github.com:Acme/Check.Out.git')
    assert.equal(repoName(ssh, 'tool'), 'check-out')
    assert.equal(ownerName(ssh, 'tool'), 'acme')
    const nested = repo('https://gitlab.com/group/sub/proj.git')
    assert.equal(ownerName(nested, 'tool'), 'group-sub')
  })

  it('falls back to the directory, and to no owner, without a remote', () => {
    const dir = repo(null)
    assert.equal(repoName(dir, 'tool'), 'local-dir')
    assert.equal(ownerName(dir, 'tool'), null)
  })

  it("falls back to the tool's own name, never another's", () => {
    assert.equal(slug('***', 'walkdown'), 'walkdown')
    assert.equal(slug('***', 'atelier'), 'atelier')
  })

  it("puts the tool's prefix before the owner, and refuses what S3 would", () => {
    assert.equal(bucketFor('walkdown-exports', 'acme'), 'walkdown-exports--acme')
    assert.throws(() => bucketFor('walkdown-exports', 'x'.repeat(60)), /pass --bucket <name>/)
    assert.throws(() => bucketFor('walkdown-exports', 'foo-an'), /which S3 reserves/)
  })
})
