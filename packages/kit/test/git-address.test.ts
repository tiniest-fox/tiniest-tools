// # Naming a repository by its address
//
// Agreeing to a repository is agreeing to this name, so two that could be different must never
// share one, and none may carry a login.

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { repositoryAt } from '../src/archive/git-address.ts'

describe('the address of a remote', () => {
  it('is one name however it is spelled, and never holds a login', () => {
    for (const url of [
      'git@github.com:acme/shop.git',
      'git@github.com:/acme/shop',
      'https://github.com/acme/shop',
      'https://x-access-token:s3cret@GitHub.com/acme/shop.git/',
      'ssh://git@github.com:22/acme/shop.git',
    ]) {
      assert.equal(repositoryAt(url, '/'), 'github.com/acme/shop')
    }
    assert.notEqual(repositoryAt('ssh://git@host:2222/a/b', '/'), repositoryAt('git@host:a/b', '/'))
    assert.equal(repositoryAt('../acme/shop.git', '/srv/here'), '/srv/acme/shop.git')
  })

  it('keeps ssh paths that can be different repositories apart', () => {
    const names = [
      'git@host:srv/a.git',
      'git@host:/srv/a.git',
      'ada@host:srv/a.git',
      'git@host:srv/a',
      'ssh://git@host:2222/srv/a.git',
      'https://host/srv/a.git',
    ].map((url) => repositoryAt(url, '/'))
    assert.equal(new Set(names).size, names.length, names.join(' '))

    for (const [one, other] of [
      ['ssh://git@host/srv/a.git', 'git@host:/srv/a.git'],
      ['ssh://git@host/~/srv/a.git', 'git@host:srv/a.git'],
      ['ssh://ada@host/~git/srv/a.git', 'git@HOST:~/srv/a.git/'],
    ] as const) {
      assert.equal(repositoryAt(one, '/'), repositoryAt(other, '/'))
    }
    assert.ok(!repositoryAt('ssh://git:s3cret@host/~/a.git', '/').includes('s3cret'))
  })
})
