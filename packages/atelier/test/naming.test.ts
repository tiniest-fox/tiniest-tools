import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import type { Round, Study } from '../src/lib/paths.ts'
import { tmpDir } from './support.ts'
import { bucketFor, keyFor, ownerName, repoName, shotKeyFor, slug } from '../src/publish/naming.ts'

/*
 * Every value here is a published link, so every one is pinned as a literal — taken from
 * atelier's own naming before it moved onto the kit's. A change that moves one of them
 * moves links people already hold, and this is where that is noticed.
 */

function repo(remote: string | null): string {
  const dir = path.join(tmpDir('naming'), 'My Repo')
  fs.mkdirSync(dir)
  execFileSync('git', ['init', '-q', dir])
  if (remote !== null) execFileSync('git', ['-C', dir, 'remote', 'add', 'origin', remote])
  return dir
}

const round: Round = {
  id: '2026-08/checkout-flow/v3',
  name: 'v3',
  n: 3,
  final: false,
  dir: '',
  savedDir: '',
  shotsDir: '',
  created: 0,
  designs: [],
}
const study: Study = {
  id: '2026-08/checkout-flow',
  month: '2026-08',
  slug: 'Checkout Flow',
  title: 'Checkout flow',
  dir: '',
  created: 0,
  rounds: [round],
  latest: round,
  references: [],
  gathered: false,
}

describe('publish naming', () => {
  it('names the repository, the owner and the bucket from the remote', () => {
    const cases = [
      ['git@github.com:acme/Check.Out.git', 'check-out', 'acme', 'atelier-exports--acme'],
      ['https://gitlab.com/group/sub/proj.git', 'proj', 'group-sub', 'atelier-exports--group-sub'],
      [
        'https://github.com/Tiniest-Fox/atelier',
        'atelier',
        'tiniest-fox',
        'atelier-exports--tiniest-fox',
      ],
    ] as const
    for (const [remote, name, owner, bucket] of cases) {
      const dir = repo(remote)
      assert.equal(repoName(dir), name)
      assert.equal(ownerName(dir), owner)
      assert.equal(bucketFor(owner), bucket)
    }
  })

  it('names a repository with no remote after its directory, and gives it no owner', () => {
    const dir = repo(null)
    assert.equal(repoName(dir), 'my-repo')
    assert.equal(ownerName(dir), null)
  })

  it('slugs to atelier when nothing is left', () => {
    assert.equal(slug('Hello, World!'), 'hello-world')
    assert.equal(slug('***'), 'atelier')
    assert.equal(slug('a'.repeat(50)), 'a'.repeat(40))
  })

  it('keys a round, a design and a shot as before', () => {
    assert.equal(keyFor('acme', study, round), 'acme/checkout-flow-v3.html')
    assert.equal(
      keyFor('acme', study, round, 'Quiet Ledger'),
      'acme/checkout-flow-v3-quiet-ledger.html',
    )
    assert.equal(
      shotKeyFor('acme', study, round, 'ledger-sheet'),
      'acme/checkout-flow-v3-ledger-sheet.png',
    )
  })

  it('refuses a bucket S3 would refuse, naming the flag', () => {
    assert.throws(
      () => bucketFor('x'.repeat(60)),
      /is 77 characters and a bucket may be 63 — pass --bucket <name>/,
    )
    assert.throws(
      () => bucketFor('foo-an'),
      /"atelier-exports--foo-an" ends with "-an", which S3 reserves/,
    )
  })
})
