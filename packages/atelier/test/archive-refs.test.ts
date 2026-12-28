// # Records on git refs
//
// The archive over real repositories: kept in one clone, and pushed to a remote that is a bare
// repository beside it. What is asked of each is where a record ends up, who sees it, and that
// nothing is sent anywhere until somebody has agreed to it.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import type { Render } from '../src/archive/build.ts'
import { hashFiles } from '../src/archive/contents.ts'
import { remoteOf } from '../src/archive/remote.ts'
import { listRecords, openShelf, readPart, storeRecord } from '../src/archive/shelf.ts'
import { archive } from '../src/cli/archive.ts'
import { history } from '../src/cli/history.ts'
import { ensureInit } from '../src/cli/init.ts'
import { pick } from '../src/cli/pick.ts'
import { prune } from '../src/cli/prune.ts'
import { restore } from '../src/cli/restore.ts'
import { addressProblem, repositoryAt } from '../src/lib/gitAddress.ts'
import { readUserConfig } from '../src/lib/hostConfig.ts'
import { bareRemote, hostRepo, printed, refsOf, tmpDir, writeStudy } from './support.ts'

const STUDY = '2026-12/checkout'
const FILES = {
  '2026-12-01-v1/ledger.tsx': 'export default function Ledger() { return null }\n',
  '2026-12-01-v1/notes.md': '- 2026-12-01  too busy\n',
}
/** A design `pick` can settle, which takes one with something to settle. */
const PICKABLE = `import { defineControls } from 'atelier'
export const controls = defineControls({
  gap: { type: 'range', default: 8, min: 0, max: 40 },
})
export default function Ledger({ gap }: { gap: number }) {
  return <main style={{ padding: gap }}>ledger</main>
}
`
/** Bytes that are not text, since a store that decoded them would lose some. */
const PICTURE = Buffer.from([0x89, 0x50, 0, 0xff, 0x0a, 0x0d, 0x0a])

/** Every round drawn, each design with the picture above. */
const render: Render = (study) =>
  Promise.resolve(
    study.rounds.map((round) => ({
      html: Buffer.from(`<p>${round.name}</p>`),
      missing: null,
      designs: round.designs.map(() => ({
        title: 'The ledger',
        claim: null,
        why: null,
        picture: PICTURE,
        problem: null,
      })),
    })),
  )

/** Runs git in a repository, throwing what it said when it fails. */
const git = (at: string, ...args: string[]): string =>
  execFileSync('git', ['-C', at, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
/** A checkout's `.atelier/`. */
const dirOf = (root: string): string => path.join(root, '.atelier')
/** A checkout's config file. */
const configFile = (root: string): string => path.join(dirOf(root), 'atelier.config.json')
/** Runs `atelier archive` there, answering with what it printed. */
const run = (root: string, ...argv: string[]) => printed(() => archive(argv, root, { render }))
/** Agrees to the remote, as a person would. */
const confirmed = (root: string) => run(root, '--confirm')
/** What the archive holds for a checkout. */
const records = async (root: string) => (await listRecords(openShelf(dirOf(root)))).records

/** A checkout with the study in it, pushing to `origin` unless the config names a remote. */
function checkout(origin: string, config: unknown = { archive: { in: 'refs' } }): string {
  const root = hostRepo('refs', config)
  git(root, 'remote', 'set-url', 'origin', origin)
  writeStudy(root, STUDY, FILES)
  return root
}

/** A git hook that refuses everything. */
const failingHook = (at: string): void =>
  fs.writeFileSync(at, '#!/bin/sh\nexit 1\n', { mode: 0o755 })

/** The config's archive, as the file has it now. */
function archiveIn(root: string): object {
  const held: unknown = JSON.parse(fs.readFileSync(configFile(root), 'utf8'))
  assert.ok(typeof held === 'object' && held !== null && 'archive' in held)
  const found: unknown = held.archive
  assert.ok(typeof found === 'object' && found !== null)
  return found
}

/** What the person has in hand: the commit, the index and the files git can see changed. */
const inHand = (root: string): string[] => [
  git(root, 'symbolic-ref', 'HEAD'),
  git(root, 'ls-files', '-s'),
  git(root, 'status', '--porcelain'),
  ...refsOf(root).filter((ref) => !ref.startsWith('refs/atelier/')),
]

describe('kept in this clone', () => {
  it('is read from another worktree once the first is gone, with no remote', async () => {
    const root = hostRepo('local', { archive: { in: 'local' } })
    git(root, 'remote', 'remove', 'origin')
    git(root, 'config', 'user.email', 'ada@example.com')
    git(root, 'add', '.')
    git(root, 'commit', '-qm', 'set up')
    const [one, two] = ['one', 'two'].map((name) => {
      const at = path.join(tmpDir('worktree'), name)
      git(root, 'worktree', 'add', '-q', at)
      ensureInit(at)
      return at
    })
    assert.ok(one !== undefined && two !== undefined)
    const files = hashFiles(writeStudy(one, STUDY, FILES))
    const before = inHand(one)
    await run(one, STUDY)
    assert.deepEqual(inHand(one), before)
    git(root, 'worktree', 'remove', '--force', one)

    const [record] = await records(two)
    assert.equal(record?.repository.owner, null)
    assert.deepEqual(
      await readPart(openShelf(dirOf(two)), record, 'pictures/v1/ledger.png'),
      PICTURE,
    )
    await printed(() => restore(['checkout'], two))
    assert.deepEqual(hashFiles(path.join(dirOf(two), STUDY)), files)

    // Its address is the clone's own, so naming a remote later loses nothing.
    git(two, 'remote', 'add', 'origin', 'git@github.com:acme/shop.git')
    assert.equal((await records(two)).length, 1)
    await printed(() => prune(['checkout'], two))
  })

  it('holds a study whose name git would not take, and refuses a folder outside git', async () => {
    const root = hostRepo('local', { archive: { in: 'local' } })
    const odd = '2026-12/a [b]..c~é.lock'
    writeStudy(root, odd, FILES)
    await run(root, odd)
    assert.equal((await records(root))[0]?.study.slug, 'a [b]..c~é.lock')
    fs.rmSync(path.join(root, '.git'), { recursive: true })
    await assert.rejects(run(root, odd), /not in one/)
  })

  it('never writes over a record', async () => {
    const root = hostRepo('local', { archive: { in: 'local' } })
    writeStudy(root, STUDY, FILES)
    await run(root, STUDY)
    const [record] = await records(root)
    assert.ok(record !== undefined)
    const shelf = openShelf(dirOf(root))
    const manifest = { at: 'manifest.json', body: Buffer.from('{}'), type: 'application/json' }
    const built = { record, parts: [], manifest }
    await assert.rejects(storeRecord(shelf, built), /never written over/)
    const at = `${STUDY}/${record.archived.replace(/[:.]/g, '')}/`
    await assert.rejects(shelf.store.add(at, built), /never written over/)
    assert.deepEqual(await records(root), [record])
  })
})

describe('pushed to a remote', () => {
  for (const named of [false, true]) {
    it(`is read by a second clone, ${named ? 'from a remote of its own' : 'from origin'}`, async () => {
      const origin = bareRemote()
      const holder = named ? bareRemote('designs') : origin
      const config = { archive: { in: 'refs', ...(named ? { remote: holder } : {}) } }
      const root = checkout(origin, config)
      const before = inHand(root)
      await confirmed(root)
      await run(root, STUDY)
      assert.deepEqual(inHand(root), before)

      const kinds = refsOf(holder).map((ref) => ref.split('/').slice(0, 3).join('/'))
      assert.deepEqual(kinds, ['refs/atelier/manifests', 'refs/atelier/records'])
      if (named) assert.deepEqual(refsOf(origin), [])

      const plain = path.join(tmpDir('plain'), 'clone')
      execFileSync('git', ['clone', '-q', holder, plain], { stdio: 'ignore' })
      assert.deepEqual(refsOf(plain), [])

      const other = checkout(origin, config)
      fs.rmSync(path.join(dirOf(other), STUDY), { recursive: true })
      assert.match(await printed(() => history([], other)), /2026-12\/checkout@\S+ .*Ada/)
      // Listing brought the manifest alone.
      assert.equal(refsOf(other).length, 1)
      const [record] = await records(other)
      assert.ok(record !== undefined)
      const page = await readPart(openShelf(dirOf(other)), record, 'rounds/v1.html')
      assert.equal(page.toString(), '<p>v1</p>')
      await printed(() => restore(['checkout'], other))
      assert.deepEqual(
        hashFiles(path.join(dirOf(other), STUDY)),
        hashFiles(path.join(dirOf(root), STUDY)),
      )
    })
  }

  it('keeps both records of two clones, and lets neither replace one', async () => {
    const origin = bareRemote()
    const [one, two] = [checkout(origin), checkout(origin)]
    await confirmed(one)
    await confirmed(two)
    await run(one, STUDY)
    await new Promise((wake) => setTimeout(wake, 5))
    await run(two, STUDY)
    assert.equal((await records(one)).length, 2)

    const [record] = await records(two)
    assert.ok(record !== undefined)
    const held = git(origin, 'for-each-ref')
    const manifest = { at: 'manifest.json', body: Buffer.from('{}'), type: 'application/json' }
    const built = { record, parts: [], manifest }
    const shelf = openShelf(dirOf(one))
    // Past the check, as when another clone pushes between it and the push.
    const at = `${shelf.prefix}${STUDY}/${record.archived.replace(/[:.]/g, '')}/`
    await assert.rejects(shelf.store.add(at, built), /never written over/)
    assert.equal(git(origin, 'for-each-ref'), held)
  })

  it('runs no pre-push hook, and says what a remote that refuses said', async () => {
    const origin = bareRemote()
    const root = checkout(origin)
    await confirmed(root)
    failingHook(path.join(root, '.git', 'hooks', 'pre-push'))
    await run(root, STUDY)
    failingHook(path.join(origin, 'hooks', 'pre-receive'))
    await assert.rejects(run(root, STUDY), /refused the record — pre-receive hook declined/)
    assert.equal((await records(root)).length, 1)
  })

  it('keeps a clone’s own records and a remote’s apart', async () => {
    const root = checkout(bareRemote())
    await confirmed(root)
    await run(root, STUDY)
    await printed(() => history([], root))
    const pushed = fs.readFileSync(configFile(root), 'utf8')
    fs.writeFileSync(configFile(root), '{"archive":{"in":"local"}}')
    assert.deepEqual(await records(root), [])
    await run(root, STUDY)
    fs.writeFileSync(configFile(root), pushed)
    assert.equal((await records(root)).length, 1)
  })
})

describe('agreeing to a remote', () => {
  it('sends nothing until it is confirmed, then works wherever the config goes', async () => {
    const origin = bareRemote()
    const root = checkout(origin)
    await assert.rejects(run(root, STUDY), /nothing was sent.*atelier archive --confirm/)
    writeStudy(root, STUDY, { '2026-12-01-v1/ledger.tsx': PICKABLE })
    const said = await printed(() => pick(['checkout/ledger'], root, { render }))
    assert.match(said, /! not archived — nothing was sent/)
    assert.ok(fs.readdirSync(path.join(dirOf(root), STUDY)).some((name) => name.endsWith('-final')))
    assert.deepEqual(refsOf(origin), [])
    // Reading asks nobody's leave.
    assert.deepEqual(await records(root), [])

    const warned = await confirmed(root)
    assert.ok(warned.includes(origin) && /can read every study/.test(warned))
    await run(root, STUDY)
    const other = checkout(origin, { archive: archiveIn(root) })
    await new Promise((wake) => setTimeout(wake, 5))
    await run(other, STUDY)
    assert.equal((await records(root)).length, 2)
  })

  it('asks again when the remote changes, whether origin or the one named', async () => {
    const root = checkout(bareRemote())
    await confirmed(root)
    const next = bareRemote()
    git(root, 'remote', 'set-url', 'origin', next)
    await assert.rejects(run(root, STUDY), /nothing was sent/)

    const named = bareRemote('designs')
    const archived = { ...archiveIn(root), remote: named }
    fs.writeFileSync(configFile(root), JSON.stringify({ alias: { '@': 'src' }, archive: archived }))
    await assert.rejects(run(root, STUDY), /nothing was sent/)
    assert.deepEqual([...refsOf(next), ...refsOf(named)], [])

    await confirmed(root)
    assert.deepEqual(readUserConfig(dirOf(root)).alias, { '@': 'src' })
    await run(root, STUDY)
    assert.equal(refsOf(named).length, 2)
  })

  it('is one flag alone, and only for pushed refs', async () => {
    const root = checkout(bareRemote())
    await assert.rejects(run(root, STUDY, '--confirm'), /usage/)
    await assert.rejects(run(root, STUDY, '--bucket', 'other'), /usage/)
    fs.writeFileSync(configFile(root), '{"archive":{"in":"local"}}')
    await assert.rejects(confirmed(root), /only an archive on pushed refs/)
  })
})

describe('git’s own rewriting of addresses', () => {
  /** Where `origin` or the named remote is, and where a rule can send it. */
  function places(named: boolean) {
    const [priv, pub, code] = [bareRemote(), bareRemote(), bareRemote()]
    const config = { archive: { in: 'refs', ...(named ? { remote: priv } : {}) } }
    const root = checkout(named ? code : priv, config)
    const rule = (key: string) => git(root, 'config', `url.${pub}.${key}`, priv)
    return { priv, pub, code, root, rule }
  }

  for (const named of [false, true]) {
    const which = named ? 'a named remote' : 'origin'

    it(`sends nothing when pushInsteadOf leads ${which} elsewhere, agreed to or not`, async () => {
      const { priv, pub, code, root, rule } = places(named)
      await confirmed(root)
      rule('pushInsteadOf')
      const says = (err: Error) =>
        /nothing was sent.*would push to/.test(err.message) && err.message.includes(pub)
      await assert.rejects(run(root, STUDY), says)
      await assert.rejects(confirmed(root), says)
      await assert.rejects(run(root, '--copy-from', 'local'), says)
      writeStudy(root, STUDY, { '2026-12-01-v1/ledger.tsx': PICKABLE })
      const said = await printed(() => pick(['checkout/ledger'], root, { render }))
      assert.match(said, /! not archived — nothing was sent/)
      assert.deepEqual([priv, pub, code].flatMap(refsOf), [])
    })

    it(`asks about the repository insteadOf leads ${which} to, and uses that one`, async () => {
      const { priv, pub, code, root, rule } = places(named)
      await confirmed(root)
      rule('insteadOf')
      await assert.rejects(
        run(root, STUDY),
        (err: Error) => /nobody has confirmed/.test(err.message) && err.message.includes(pub),
      )
      assert.deepEqual([priv, pub, code].flatMap(refsOf), [])
      assert.ok((await confirmed(root)).includes(pub))
      await run(root, STUDY)
      assert.equal(refsOf(pub).length, 2)
      assert.deepEqual([priv, code].flatMap(refsOf), [])
      assert.equal((await records(root)).length, 1)
    })
  }

  it('follows a rule on what origin was already rewritten to', async () => {
    const { priv, pub, code, root, rule } = places(false)
    rule('insteadOf')
    git(root, 'config', `url.${code}.insteadOf`, pub)
    assert.ok((await confirmed(root)).includes(code))
    await run(root, STUDY)
    assert.equal(refsOf(code).length, 2)
    assert.deepEqual([priv, pub].flatMap(refsOf), [])
  })

  it('prefers the longest rule, as git does', () => {
    const { priv, pub, code, root, rule } = places(true)
    git(root, 'config', `url.${code}.insteadOf`, priv.slice(0, -'.git'.length))
    rule('insteadOf')
    const used = git(root, 'ls-remote', '--get-url', priv).trim()
    assert.equal(used, pub)
    assert.equal(remoteOf(root, priv).repository, used)
  })

  it('pushes over a pushurl of the same repository, and never to another one', async () => {
    const { priv, pub, root } = places(false)
    git(root, 'remote', 'set-url', '--push', 'origin', `file://${priv}`)
    assert.equal(remoteOf(root, null).push, `file://${priv}`)
    await confirmed(root)
    await run(root, STUDY)
    assert.equal(refsOf(priv).length, 2)

    git(root, 'remote', 'set-url', '--push', 'origin', pub)
    await new Promise((wake) => setTimeout(wake, 5))
    await run(root, STUDY)
    assert.equal(refsOf(priv).length, 4)
    assert.deepEqual(refsOf(pub), [])
  })
})

describe('pruning', () => {
  it('trusts what the remote holds now, and nothing when it cannot be asked', async () => {
    const origin = bareRemote()
    const root = checkout(origin)
    const cut = () => printed(() => prune(['checkout'], root))
    await assert.rejects(cut(), /only copy/)
    await confirmed(root)
    await run(root, STUDY)

    const moved = `${origin}.away`
    fs.renameSync(origin, moved)
    await assert.rejects(cut(), /could not be checked/)
    fs.renameSync(moved, origin)

    // Fetched here before, and gone there since.
    const [record] = await records(root)
    assert.ok(record !== undefined)
    await readPart(openShelf(dirOf(root)), record, record.source)
    const whole = refsOf(origin).find((ref) => ref.includes('/records/')) ?? ''
    const commit = git(origin, 'rev-parse', whole).trim()
    git(origin, 'update-ref', '-d', whole)
    await assert.rejects(cut(), /only copy/)

    // Held only where the repository used to archive.
    git(origin, 'update-ref', whole, commit)
    const pushed = fs.readFileSync(configFile(root), 'utf8')
    fs.writeFileSync(configFile(root), '{"archive":{"in":"local"}}')
    await assert.rejects(cut(), /only copy/)
    fs.writeFileSync(configFile(root), pushed)
    await cut()
    assert.ok(!fs.existsSync(path.join(dirOf(root), STUDY)))
  })
})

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

  it('is refused in the config when it holds a password or a token, without repeating it', () => {
    for (const url of [
      'https://ada:s3cret@github.com/acme/shop.git',
      'https://s3cret@github.com/acme/shop.git',
      'ssh://git:s3cret@github.com/acme/shop.git',
      'https://github.com/acme/shop.git?token=s3cret',
      'ada:s3cret@github.com:acme/shop.git',
    ]) {
      const root = hostRepo('address', { archive: { in: 'refs', remote: url } })
      assert.throws(
        () => readUserConfig(dirOf(root)),
        (err: Error) => /archive\.remote/.test(err.message) && !err.message.includes('s3cret'),
        url,
      )
    }
    for (const url of ['upstream', '-oProxyCommand=x', 'ext::sh -c x', '']) {
      assert.notEqual(addressProblem(url), null, url)
    }
    for (const url of [
      'git@github.com:acme/shop.git',
      'ssh://git@h/a/b',
      'https://h/a/b',
      '/a/b',
    ]) {
      assert.equal(addressProblem(url), null, url)
    }
  })
})
