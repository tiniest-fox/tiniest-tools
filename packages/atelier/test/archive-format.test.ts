// # Records written before now
//
// `fixtures/record-format-1.bundle` is a git bundle of one study archived to a remote and then
// copied into a clone, written before the archive's storage moved into the kit. It is never
// written again: it stands for the records people already hold.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { it } from 'node:test'
import { listRecords, openShelf, readPart } from '../src/archive/shelf.ts'
import { archive } from '../src/cli/archive.ts'
import { history } from '../src/cli/history.ts'
import { restore } from '../src/cli/restore.ts'
import { bareRemote, hostRepo, printed } from './support.ts'

const BUNDLE = path.join(import.meta.dirname, 'fixtures', 'record-format-1.bundle')
const STUDY = '2026-12/odd [name]'
const SHARED = ['refs/atelier/manifests/', 'refs/atelier/records/']
const LOCAL = 'refs/atelier/local/'

/** Runs git in a repository, throwing what it said when it fails. */
const git = (at: string, ...args: string[]): string =>
  execFileSync('git', ['-C', at, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })

/** Each ref under these names with the commit it is on, a line each. */
const refsUnder = (at: string, ...under: string[]): string[] =>
  git(at, 'for-each-ref', '--format=%(objectname) %(refname)', ...under)
    .split('\n')
    .filter((line) => line !== '')

/**
 * The refs the bundle holds under these names. Asked from `at`, since git reads a bundle by the
 * hash of the repository it is run in, which need not be the one these tests are checked out in.
 */
const bundled = (at: string, ...under: string[]): string[] =>
  git(at, 'bundle', 'list-heads', BUNDLE)
    .split('\n')
    .filter((line) => under.some((name) => line.split(' ')[1]?.startsWith(name) === true))

/** Brings the bundle's refs under these names into a repository. */
const unbundle = (at: string, ...under: string[]): string =>
  git(at, 'fetch', '-q', BUNDLE, ...under.map((name) => `${name}*:${name}*`))

/** A checkout whose archive is a remote holding the old record. */
function holding(): { root: string; remote: string } {
  const remote = bareRemote('designs')
  unbundle(remote, ...SHARED)
  return { root: hostRepo('format', { archive: { in: 'refs', remote } }), remote }
}

/** Changes where a checkout archives. */
const nameArchive = (root: string, config: unknown): void =>
  fs.writeFileSync(
    path.join(root, '.atelier', 'atelier.config.json'),
    JSON.stringify({ archive: config }),
  )

for (const place of ['a remote', 'this clone']) {
  it(`lists, reads and restores an old record in ${place}`, async () => {
    const { root } = holding()
    if (place === 'this clone') {
      unbundle(root, LOCAL)
      nameArchive(root, { in: 'local' })
    }
    assert.match(
      await printed(() => history([], root)),
      /2026-12\/odd \[name\]@2026-12-29T\S+ .*Ada/,
    )
    const shelf = openShelf(path.join(root, '.atelier'))
    const { records, unreadable } = await listRecords(shelf)
    assert.deepEqual(unreadable, [])
    const [record] = records
    assert.ok(record !== undefined)
    assert.deepEqual(
      await readPart(shelf, record, 'pictures/v1/ledger.png'),
      Buffer.from([0x89, 0x50, 0, 0xff, 0x0a]),
    )
    await printed(() => restore(['odd [name]'], root))
    const home = path.join(root, '.atelier', STUDY, '2026-12-01-v1')
    assert.equal(
      fs.readFileSync(path.join(home, 'ledger.tsx'), 'utf8'),
      'export default function Ledger() { return null }\n',
    )
    assert.equal(fs.readFileSync(path.join(home, 'notes.md'), 'utf8'), '- 2026-12-01  too busy\n')
  })
}

// A commit's id covers its files, message, author and time, so the same id on the same ref is
// the whole format unchanged, not only a record that can still be read.
it('writes an old record again as the very same refs and commits', async () => {
  const { root, remote } = holding()
  const next = bareRemote('next')
  nameArchive(root, { in: 'refs', remote: next })
  await printed(() => archive(['--confirm'], root))
  const from = ['--copy-from', 'refs', '--remote', remote]
  assert.match(await printed(() => archive(from, root)), /1 copied/)
  assert.deepEqual(refsUnder(next), bundled(next, ...SHARED))
  assert.equal(refsUnder(next).length, 2)

  nameArchive(root, { in: 'local' })
  assert.match(await printed(() => archive(from, root)), /1 copied/)
  assert.deepEqual(refsUnder(root, LOCAL), bundled(root, LOCAL))
})
