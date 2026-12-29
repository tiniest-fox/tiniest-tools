// # Copying records from the place before
//
// A repository that has changed where it archives, bringing its history with it: from this
// clone to a remote, and from a bucket in memory to a remote.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { it } from 'node:test'
import { MANIFEST } from '@tiniestfox/kit/archive/record'
import type { OpenStore } from '@tiniestfox/kit/archive/shelf'
import { StoreError } from '@tiniestfox/kit/publish/private-store'
import type { Render } from '../src/archive/build.ts'
import { recordPrefix } from '../src/archive/record.ts'
import { listRecords, openPlace, openShelf } from '../src/archive/shelf.ts'
import { archive } from '../src/cli/archive.ts'
import { prune } from '../src/cli/prune.ts'
import type { ArchiveConfig } from '../src/lib/hostConfig.ts'
import { bareRemote, hostRepo, memoryStore, printed, refsOf, writeStudy } from './support.ts'

const STUDIES = ['2026-11/receipt', '2026-12/checkout', '2026-12/search']
const R2: ArchiveConfig = { in: 'r2', bucket: 'acme-archive', account: null }

/** Every round drawn, with a picture that is not text. */
const render: Render = (study) =>
  Promise.resolve(
    study.rounds.map((round) => ({
      html: Buffer.from(`<p>${study.slug}</p>`),
      missing: null,
      designs: round.designs.map(() => ({
        title: null,
        claim: null,
        why: null,
        picture: Buffer.from([0, 0xff, 0x0a]),
        problem: null,
      })),
    })),
  )

/** A repository with three studies archived where `config` says, and a remote to move to. */
async function filled(config: unknown, open?: OpenStore) {
  const root = hostRepo('copy', { archive: config })
  const origin = bareRemote()
  execFileSync('git', ['-C', root, 'remote', 'set-url', 'origin', origin])
  const run = (...argv: string[]) =>
    printed(() => archive(argv, root, { render, ...(open === undefined ? {} : { open }) }))
  for (const id of STUDIES) {
    writeStudy(root, id, { '2026-12-01-v1/one.tsx': `// ${id}\n` })
    // oxlint-disable-next-line eslint/no-await-in-loop -- oldest first
    await run(id)
  }
  const dir = path.join(root, '.atelier')
  const moveTo = (next: unknown): void =>
    fs.writeFileSync(path.join(dir, 'atelier.config.json'), JSON.stringify({ archive: next }))
  return { root, origin, dir, run, moveTo }
}

/** Every file of every record in one place, by its address without the place's prefix. */
async function contents(dir: string, config: ArchiveConfig, open?: OpenStore) {
  const shelf = openPlace(dir, config, open)
  const found: Record<string, string> = {}
  for (const record of (await listRecords(shelf)).records) {
    const [round] = record.rounds
    for (const part of [MANIFEST, record.source, round?.html, round?.designs[0]?.picture]) {
      assert.ok(typeof part === 'string')
      // oxlint-disable-next-line eslint/no-await-in-loop -- few and small
      const body = await shelf.store.get(recordPrefix(shelf.prefix, record), part)
      found[`${recordPrefix('', record)}${part}`] = body?.toString('hex') ?? 'gone'
    }
  }
  return found
}

const REFS: ArchiveConfig = { in: 'refs', remote: null, confirmed: null }

it('brings a clone’s own records to a remote, once each, and leaves them where they were', async () => {
  const { root, origin, dir, run, moveTo } = await filled({ in: 'local' })
  const before = await contents(dir, { in: 'local' })
  assert.equal(Object.keys(before).length, 12)

  moveTo({ in: 'refs' })
  await assert.rejects(run('--copy-from', 'local'), /^StoreError: nothing was sent.*--confirm/)
  assert.deepEqual(refsOf(origin), [])
  // Not counted as kept until it is in the place named now.
  await assert.rejects(
    printed(() => prune(['receipt'], root)),
    /only copy/,
  )

  await run('--confirm')
  assert.match(await run('--copy-from', 'local'), /3 copied, 0 already there/)
  assert.deepEqual(await contents(dir, REFS), before)
  assert.deepEqual(await contents(dir, { in: 'local' }), before)
  assert.match(await run('--copy-from', 'local'), /0 copied, 3 already there/)
  assert.equal(refsOf(origin).length, 6)
  await printed(() => prune(['receipt'], root))
})

it('brings a bucket’s records to a remote, carrying on after a stop', async () => {
  const { objects, open } = memoryStore()
  const { origin, dir, run, moveTo } = await filled({ bucket: 'acme-archive' }, open)
  const originals = new Map(objects)
  const before = await contents(dir, R2, open)

  moveTo({ in: 'refs' })
  await run('--confirm')
  const from = ['--copy-from', 'r2', '--bucket', 'acme-archive']
  // The second record's source never arrives.
  let sources = 0
  const dropping: OpenStore = (config) => {
    const store = open(config)
    return {
      ...store,
      get: (key) => {
        if (key.endsWith('.tar.gz') && (sources += 1) === 2) {
          return Promise.reject(new StoreError('offline', 'could not reach Cloudflare'))
        }
        return store.get(key)
      },
    }
  }
  const root = path.dirname(dir)
  await assert.rejects(
    printed(() => archive(from, root, { open: dropping })),
    /could not reach Cloudflare[^]*run it again/,
  )
  assert.equal(refsOf(origin).length, 2)

  assert.match(await run(...from), /2 copied, 1 already there/)
  assert.deepEqual(await contents(dir, REFS), before)
  assert.deepEqual(objects, originals)
})

it('finishes a record that only part of reached a bucket, under the name it has now', async () => {
  const { origin, dir, moveTo } = await filled({ in: 'local' })
  const before = await contents(dir, { in: 'local' })
  const { objects, open } = memoryStore()
  moveTo({ bucket: 'acme-archive' })
  const root = path.dirname(dir)
  execFileSync('git', ['-C', root, 'remote', 'set-url', 'origin', `${origin}/../renamed.git`])
  const failing = (after: number): OpenStore => {
    const store = open({ in: 'r2', bucket: 'acme-archive', account: null })
    return () => ({
      ...store,
      put: (key, body, type) =>
        objects.size < after
          ? store.put(key, body, type)
          : Promise.reject(new StoreError('offline', 'dropped')),
    })
  }
  const copy = (opened: OpenStore) =>
    printed(() => archive(['--copy-from', 'local'], root, { open: opened }))
  await assert.rejects(copy(failing(6)), /dropped/)
  assert.match(await copy(open), /2 copied, 1 already there/)
  assert.deepEqual(await contents(dir, R2, open), before)
  assert.ok([...objects.keys()].every((key) => key.includes('/renamed/')))
  assert.equal((await listRecords(openShelf(dir, open))).unreadable.length, 0)
})

it('leaves out a record that has lost its source, saying so, and copies the rest', async () => {
  const { objects, open } = memoryStore()
  const { run, moveTo, origin } = await filled({ bucket: 'acme-archive' }, open)
  for (const key of objects.keys()) {
    if (key.includes('/checkout/') && key.endsWith('.tar.gz')) objects.delete(key)
  }
  moveTo({ in: 'refs' })
  await run('--confirm')
  await assert.rejects(
    run('--copy-from', 'r2', '--bucket', 'acme-archive'),
    /1 could not be copied:\n +2026-12\/checkout@\S+ — its source is gone/,
  )
  assert.equal(refsOf(origin).length, 4)
})

/** A place to copy into, and how to take a part of a record out of it. */
type Target = { config: unknown; reads: ArchiveConfig; lose: (kind: 'manifest' | 'source') => void }

/** Deletes one of the checkout record's two refs, by what is on it. */
const dropRef = (at: string, under: string) => (kind: 'manifest' | 'source') => {
  const folder = `${under}${kind === 'manifest' ? 'manifests' : 'records'}/`
  const ref = refsOf(at).find((one) => one.startsWith(folder) && one.includes('/checkout/'))
  assert.ok(ref !== undefined)
  execFileSync('git', ['-C', at, 'update-ref', '-d', ref])
}

/** The three places a copy can go, in the order the tests name them. */
const targets = (dir: string, origin: string, objects: Map<string, Buffer>): Target[] => {
  const root = path.dirname(dir)
  return [
    { config: { in: 'local' }, reads: { in: 'local' }, lose: dropRef(root, 'refs/atelier/local/') },
    { config: { in: 'refs' }, reads: REFS, lose: dropRef(origin, 'refs/atelier/') },
    {
      config: { bucket: 'acme-archive' },
      reads: R2,
      lose: (kind) => {
        const tail = kind === 'manifest' ? MANIFEST : 'source.tar.gz'
        for (const key of objects.keys()) {
          if (key.includes('/checkout/') && key.endsWith(tail)) objects.delete(key)
        }
      },
    },
  ]
}

for (const [i, place] of ['local refs', 'pushed refs', 'R2'].entries()) {
  it(`completes a record that has lost a part in ${place}, moving nothing`, async () => {
    // Filled from another remote, so that all three places are somewhere new.
    const { objects, open } = memoryStore()
    const { root, origin, dir, run, moveTo } = await filled({ bucket: 'old-archive' }, open)
    const from = ['--copy-from', 'refs', '--remote', bareRemote('old')]
    moveTo({ in: 'refs', remote: from[3] })
    await run('--confirm')
    await run('--copy-from', 'r2', '--bucket', 'old-archive')
    const whole = await contents(dir, { in: 'refs', remote: from[3] ?? null, confirmed: null })
    objects.clear()

    const target = targets(dir, origin, objects)[i]
    assert.ok(target !== undefined)
    moveTo(target.config)
    if (place === 'pushed refs') await run('--confirm')
    assert.match(await run(...from), /3 copied, 0 already there/)
    const held = () =>
      [root, origin].map((at) => execFileSync('git', ['-C', at, 'for-each-ref']).toString())
    const before = held()

    for (const kind of ['source', 'manifest'] as const) {
      target.lose(kind)
      // oxlint-disable-next-line eslint/no-await-in-loop -- one loss at a time
      assert.match(await run(...from), /1 copied, 2 already there/, kind)
      // oxlint-disable-next-line eslint/no-await-in-loop -- as above
      assert.deepEqual(await contents(dir, target.reads, open), whole)
      assert.deepEqual(held(), before)
    }
  })

  it(`reports a different record at the same address in ${place}, and leaves it`, async () => {
    const { objects, open } = memoryStore()
    const { origin, dir, run, moveTo } = await filled({ bucket: 'old-archive' }, open)
    const old = bareRemote('old')
    moveTo({ in: 'refs', remote: old })
    await run('--confirm')
    await run('--copy-from', 'r2', '--bucket', 'old-archive')
    objects.clear()

    const target = targets(dir, origin, objects)[i]
    assert.ok(target !== undefined)
    moveTo(target.config)
    if (place === 'pushed refs') await run('--confirm')
    // The same record but for a space in its manifest, which is then all that is left of it.
    const source = openPlace(dir, { in: 'refs', remote: old, confirmed: null })
    const record = (await listRecords(source)).records.find(
      ({ study }) => study.slug === 'checkout',
    )
    assert.ok(record !== undefined)
    const to = openShelf(dir, open)
    const at = recordPrefix(to.prefix, record)
    const body = Buffer.from(`${JSON.stringify(record)} `)
    const part = { at: 'source.tar.gz', body: Buffer.from('x'), type: 'application/gzip' }
    const manifest = { at: MANIFEST, body, type: 'application/json' }
    await to.store.add(at, { record, parts: [part], manifest })
    target.lose('source')

    await assert.rejects(
      run('--copy-from', 'refs', '--remote', old),
      /1 could not be copied:\n +2026-12\/checkout@\S+ — another record is already at its address/,
    )
    const now = openShelf(dir, open)
    assert.deepEqual(await now.store.get(at, MANIFEST), body)
    assert.equal(await now.store.get(at, 'source.tar.gz'), null)
    assert.equal((await listRecords(now)).records.length, 3)
  })
}

it('needs the old bucket named, and somewhere else to copy from', async () => {
  const { run } = await filled({ in: 'local' })
  await assert.rejects(run('--copy-from', 'r2'), /usage/)
  await assert.rejects(run('--copy-from'), /usage/)
  await assert.rejects(run('--copy-from', 'local', '--bucket', 'acme-archive'), /usage/)
  await assert.rejects(run('--copy-from', 'local'), /nothing to copy/)
  await assert.rejects(
    run('--copy-from', 'refs', '--remote', 'https://t0ken@github.com/a/b'),
    (err: Error) => !err.message.includes('t0ken'),
  )
})
