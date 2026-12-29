// # The archive, for any tool
//
// Two tools with records of their own in one repository, over real git and a bucket in memory.
// What is asked is what the kit promises whoever calls it: a tool sees its own records alone,
// under the names it gave, and nothing is pushed to a repository nobody agreed to.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { hashFiles } from '../src/archive/contents.ts'
import { filesFrom, isTime, matching, openManifest, textAt } from '../src/archive/manifest.ts'
import type { Place } from '../src/archive/place.ts'
import {
  type ArchivingTool,
  type Built,
  MANIFEST,
  type RecordKind,
  takenAt,
} from '../src/archive/record.ts'
import { remoteOf } from '../src/archive/remote.ts'
import {
  type Destined,
  listRecords,
  openPlace,
  readPart,
  type Shelf,
  storeRecord,
} from '../src/archive/shelf.ts'
import type { PrivateStore } from '../src/publish/private-store.ts'
import { scratchDir } from '../src/scratch.ts'

/** The least a record can say. */
type Jotting = { archived: string; topic: string }

const JOTTINGS: RecordKind<Jotting> = {
  parse(manifest) {
    const { raw } = openManifest(manifest, { tool: 'jotter', format: 1 })
    return { archived: matching(raw, 'archived', isTime), topic: textAt(raw, 'topic') }
  },
  addressOf: ({ topic, archived }) => `${topic}/${archived.replace(/[:.]/g, '')}/`,
}

const jotter: ArchivingTool = { name: 'jotter', config: '.jot/jotter.json', core: 'text/body.md' }
const sketcher: ArchivingTool = { name: 'sketcher', config: 'sketcher.json', core: 'sketch.svg' }

/** A record of one topic, its body a file in a folder. */
function jotted(topic: string, archived: string): Built<Jotting> {
  const record = { archived, topic }
  return {
    record,
    parts: [{ at: 'text/body.md', body: Buffer.from(`# ${topic}\n`), type: 'text/markdown' }],
    manifest: {
      at: MANIFEST,
      body: Buffer.from(JSON.stringify({ format: 1, ...record })),
      type: 'application/json',
    },
  }
}

/** Runs git in a repository, throwing what it said when it fails. */
const git = (at: string, ...args: string[]): string =>
  execFileSync('git', ['-C', at, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })

/** A repository called `acme/shop`, and a bare one to push to. */
function repository(): { root: string; remote: string } {
  const root = scratchDir('kit-archive')
  git(root, 'init', '-q')
  git(root, 'remote', 'add', 'origin', 'git@github.com:acme/shop.git')
  const remote = path.join(scratchDir('kit-remote'), 'records.git')
  execFileSync('git', ['init', '-q', '--bare', remote])
  return { root, remote }
}

/** A bucket in memory. */
function bucket(): PrivateStore {
  const objects = new Map<string, Buffer>()
  return {
    prepare: () => Promise.resolve(),
    list: (prefix) => Promise.resolve([...objects.keys()].filter((key) => key.startsWith(prefix))),
    get: (key) => Promise.resolve(objects.get(key) ?? null),
    put: (key, body) => {
      objects.set(key, body)
      return Promise.resolve()
    },
  }
}

/** Every ref a repository holds. */
const refs = (at: string): string[] =>
  git(at, 'for-each-ref', '--format=%(refname)').split('\n').filter(Boolean)

const EARLY = '2026-12-01T09:00:00.000Z'
const LATE = '2026-12-02T09:00:00.000Z'

describe('an archive', () => {
  for (const kind of ['local', 'refs', 'r2'] as const) {
    it(`stores, lists and reads a tool's records in ${kind}`, async () => {
      const { root, remote } = repository()
      const store = bucket()
      const place: Place = {
        local: { in: 'local' as const },
        refs: { in: 'refs' as const, remote },
        r2: { in: 'r2' as const, bucket: 'acme-records', account: null },
      }[kind]
      const open = (tool: ArchivingTool): Shelf =>
        openPlace(root, place, { tool, refusal: () => null, open: () => store })
      const shelf = open(jotter)
      await storeRecord(shelf, JOTTINGS, jotted('tea', EARLY))
      await storeRecord(shelf, JOTTINGS, jotted('salt', LATE))

      const { records, keys } = await listRecords(open(jotter), JOTTINGS)
      assert.deepEqual(
        records.map(({ topic }) => topic),
        ['salt', 'tea'],
      )
      // Whole, wherever it is: the part the tool named is listed beside the manifest.
      assert.equal(keys.filter((key) => key.endsWith('/text/body.md')).length, 2)
      assert.equal((await listRecords(shelf, JOTTINGS, 'tea/')).records.length, 1)
      const [, tea] = records
      assert.ok(tea !== undefined)
      assert.equal(
        (await readPart(open(jotter), JOTTINGS, tea, 'text/body.md')).toString(),
        '# tea\n',
      )
      await assert.rejects(storeRecord(shelf, JOTTINGS, jotted('tea', EARLY)), /never written over/)
    })
  }

  it('keeps two tools apart in one repository, under their own names', async () => {
    const { root, remote } = repository()
    for (const place of [{ in: 'local' }, { in: 'refs', remote }] as const) {
      const [one, other] = [jotter, sketcher].map((tool) =>
        openPlace(root, place, { tool, refusal: () => null }),
      )
      assert.ok(one !== undefined && other !== undefined)
      // oxlint-disable-next-line eslint/no-await-in-loop -- each place is its own case
      await storeRecord(one, JOTTINGS, jotted('tea', EARLY))
      // oxlint-disable-next-line eslint/no-await-in-loop -- as above
      assert.deepEqual(await other.store.list(other.prefix), [])
    }
    assert.ok(refs(root).every((ref) => ref.startsWith('refs/jotter/local/')))
    assert.deepEqual(refs(remote), [
      'refs/jotter/manifests/acme/shop/tea/2026-12-01T090000000Z',
      'refs/jotter/records/acme/shop/tea/2026-12-01T090000000Z',
    ])
    assert.match(git(remote, 'cat-file', 'commit', refs(remote)[0] ?? ''), /jotter@localhost/)
  })

  it('pushes nothing while the tool gives a reason, asked with where a push would go', async () => {
    const { root, remote } = repository()
    const asked: Destined[] = []
    const shelf = openPlace(
      root,
      { in: 'refs', remote },
      {
        tool: jotter,
        refusal: (to) => {
          asked.push(to)
          return 'nobody agreed'
        },
      },
    )
    await assert.rejects(storeRecord(shelf, JOTTINGS, jotted('tea', EARLY)), /nobody agreed/)
    assert.deepEqual(asked, [{ in: 'refs', repository: remote }])
    assert.deepEqual(refs(remote), [])
  })

  it('sends a bucket nothing while the tool gives a reason, and reads it all the same', async () => {
    const { root } = repository()
    const held = bucket()
    let prepared = 0
    const store: PrivateStore = {
      ...held,
      prepare: () => {
        prepared++
        return held.prepare()
      },
    }
    const place: Place = { in: 'r2', bucket: 'acme-records', account: 'acc-1' }
    const asked: Destined[] = []
    const shelf = openPlace(root, place, {
      tool: jotter,
      refusal: (to) => {
        asked.push(to)
        return 'nobody agreed'
      },
      open: () => store,
    })
    await assert.rejects(shelf.store.prepare(), /nobody agreed/)
    await assert.rejects(storeRecord(shelf, JOTTINGS, jotted('tea', EARLY)), /nobody agreed/)
    assert.deepEqual(asked, [{ in: 'r2', bucket: 'acme-records', account: 'acc-1' }])
    assert.deepEqual(await held.list(''), [])
    // The real one makes a missing bucket when it is prepared.
    assert.equal(prepared, 0)
    assert.deepEqual((await listRecords(shelf, JOTTINGS)).records, [])
  })

  it('names the tool’s own config file when there is no remote to push to', () => {
    const { root } = repository()
    git(root, 'remote', 'remove', 'origin')
    assert.throws(
      () => remoteOf(root, null, jotter.config),
      /"archive\.remote" in \.jot\/jotter\.json/,
    )
  })
})

describe('a record’s files', () => {
  it('are hashed without what the tool leaves out, at every depth', () => {
    const root = scratchDir('kit-files')
    for (const file of ['a.md', 'deep/b.md', 'deep/.env', 'deep/__cache__/c', '.hidden/d']) {
      fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
      fs.writeFileSync(path.join(root, file), file)
    }
    const files = hashFiles(root, (name) => name.startsWith('.') || name === '__cache__')
    assert.deepEqual(Object.keys(files), ['a.md', 'deep/b.md'])
  })

  it('are refused in a manifest that would lead out of the folder, or is from a newer tool', () => {
    for (const file of ['../a', '/a', 'a/../../b', 'a\\b', '', 'a//b']) {
      assert.throws(() => filesFrom({ [file]: 'hash' }), /bad file entry/, file)
    }
    assert.throws(() => openManifest('{"format":2}', { tool: 'jotter', format: 1 }), /newer jotter/)
  })

  it('are found by as much of the time as is given, however it is punctuated', () => {
    const both = [EARLY, LATE].map((archived) => ({ archived }))
    assert.deepEqual(takenAt(both, '2026-12-02T09:00'), [both[1]])
    assert.deepEqual(takenAt(both, '2026-12-01T0900'), [both[0]])
    assert.equal(takenAt(both, '2026-12').length, 2)
  })
})
