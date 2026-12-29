// # Records, over an archive in memory
//
// Storing a study, finding it from another checkout and putting it back, and what must never
// happen on the way: a half record listed, a study written over, the archive published. The
// drawing is stood in for; `archive-pick.test.ts` does it for real.

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { gunzipSync } from 'node:zlib'
import type { OpenStore } from '@tiniestfox/kit/archive/shelf'
import { hashFiles } from '../src/archive/contents.ts'
import type { Render } from '../src/archive/build.ts'
import { parseRecord } from '../src/archive/record.ts'
import { findRecord, listRecords, openShelf } from '../src/archive/shelf.ts'
import { archive } from '../src/cli/archive.ts'
import { bucketFrom } from '../src/cli/bucket.ts'
import { exportRound } from '../src/cli/export.ts'
import { history } from '../src/cli/history.ts'
import { restore } from '../src/cli/restore.ts'
import { shot } from '../src/cli/shot.ts'
import { hostRepo, memoryStore, printed, writeStudy } from './support.ts'

const STUDY = '2026-12/checkout'
const FILES = {
  '2026-12-01-v1/ledger.tsx': 'export default function Ledger() { return null }\n',
  '2026-12-01-v1/shared.ts': 'export const total = 12\n',
  '2026-12-01-v1/notes.md': '- 2026-12-01  too busy\n',
  '2026-12-01-v1/saved/ledger.json': '{"values":{"gap":8}}',
  '2026-12-02-v2/odd name.tsx': 'export default function Odd() { return null }\n',
}

/** Every round drawn as a word, but for `v2`, which no longer renders. */
const render: Render = (study) =>
  Promise.resolve(
    study.rounds.map((round) => {
      const dead = round.name === 'v2' ? 'not rendering — gone' : null
      return {
        html: dead === null ? Buffer.from(`<p>${round.name}</p>`) : null,
        missing: dead,
        designs: round.designs.map(() => ({
          title: 'The ledger',
          claim: 'Totals first',
          why: null,
          picture: dead === null ? Buffer.from('png') : null,
          problem: dead,
        })),
      }
    }),
  )

/** A checkout with the study in it, archived into `held`. */
async function archived(
  held = memoryStore(),
): Promise<{ root: string; home: string } & typeof held> {
  const root = hostRepo('archive')
  const home = writeStudy(root, STUDY, FILES)
  await printed(() => archive([STUDY], root, { open: held.open, render }))
  return { root, home, ...held }
}

const recordsFor = async (root: string, open: OpenStore) =>
  (await listRecords(openShelf(path.join(root, '.atelier'), open))).records

describe('archiving', () => {
  it('stores the whole study under the repository, the study and the time', async () => {
    const { root, home, objects, open } = await archived()
    writeStudy(root, STUDY, { '2026-12-01-v1/.shots/ledger.png': 'png' })

    const [record] = await recordsFor(root, open)
    assert.ok(record !== undefined)
    const prefix = `acme/shop/2026-12/checkout/${record.archived.replace(/[:.]/g, '')}/`
    assert.deepEqual([...objects.keys()].map((key) => key.replace(prefix, '')).toSorted(), [
      'manifest.json',
      'pictures/v1/ledger.png',
      'rounds/v1.html',
      'source.tar.gz',
    ])
    assert.equal(record.by, 'Ada')
    assert.equal(record.settled, false)
    // The pictures `atelier shot` takes are not part of what is compared.
    assert.deepEqual(record.files, hashFiles(home))
    assert.deepEqual(record.rounds[0]?.notes, ['2026-12-01  too busy'])
    assert.deepEqual(record.rounds[0].designs[0]?.saved, { gap: 8 })
  })

  it('keeps a round that no longer renders, and says its page is missing', async () => {
    const root = hostRepo('archive')
    writeStudy(root, STUDY, FILES)
    const { objects, open } = memoryStore()
    const said = await printed(() => archive(['checkout'], root, { open, render }))

    assert.match(said, /! v2 has no page, only its source and notes — not rendering — gone/)
    const [record] = await recordsFor(root, open)
    assert.equal(record?.rounds[1]?.html, null)
    assert.equal(record.rounds[1].missing, 'not rendering — gone')
    const source = [...objects].find(([key]) => key.endsWith('source.tar.gz'))?.[1]
    assert.ok(source !== undefined && gunzipSync(source).includes('function Odd'))
  })

  it('lists nothing from an upload that stopped, wherever it stopped', async () => {
    // Three parts and then the manifest, so each of these leaves a different amount behind.
    for (const parts of [0, 1, 3]) {
      const root = hostRepo('archive')
      writeStudy(root, STUDY, FILES)
      const { objects, open } = memoryStore(parts)
      // oxlint-disable-next-line eslint/no-await-in-loop -- each is its own case
      await assert.rejects(
        printed(() => archive([STUDY], root, { open, render })),
        /reach/,
      )
      assert.equal(objects.size, parts)
      // oxlint-disable-next-line eslint/no-await-in-loop -- each is its own case
      assert.deepEqual(await recordsFor(root, open), [])
    }
  })

  it('refuses part of a study, a repository with no archive, and one with no remote', async () => {
    const { open } = memoryStore()
    const root = hostRepo('archive')
    writeStudy(root, STUDY, FILES)
    const run = (at: string, ref: string) => printed(() => archive([ref], at, { open, render }))
    await assert.rejects(run(root, 'checkout/v1'), /names part of a study/)

    const plain = hostRepo('archive', {})
    writeStudy(plain, STUDY, FILES)
    await assert.rejects(run(plain, STUDY), /names no archive/)

    fs.rmSync(path.join(root, '.git'), { recursive: true })
    await assert.rejects(run(root, STUDY), /no git remote/)
  })

  it('says when git would keep the archive setting from teammates', async () => {
    const root = hostRepo('archive')
    writeStudy(root, STUDY, FILES)
    const { open } = memoryStore()
    const run = () => printed(() => archive([STUDY], root, { open, render }))
    assert.doesNotMatch(await run(), /git ignores/)

    fs.writeFileSync(path.join(root, '.gitignore'), '.atelier/\n')
    assert.match(await run(), /git ignores .*replace "\.atelier\/" with "\.atelier\/\*"/)
    // What it says to write does what it says.
    fs.writeFileSync(path.join(root, '.gitignore'), '.atelier/*\n!.atelier/atelier.config.json\n')
    assert.doesNotMatch(await run(), /git ignores/)
  })
})

describe('from another checkout', () => {
  it('lists the records, reads one as text and fetches its page', async () => {
    const { open } = await archived()
    const other = hostRepo('clone')

    assert.match(await printed(() => history([], other, open)), /2026-12\/checkout@\S+ .*Ada/)
    const text = await printed(() => history(['checkout'], other, open))
    for (const part of [/Totals first/, /too busy/, /"gap":8/, /v2 .*its page is missing/]) {
      assert.match(text, part)
    }
    await assert.rejects(history(['checkout/v2', '--open'], other, open), /no page for v2/)
  })

  it('restores a study file for file', async () => {
    const { home, open } = await archived()
    const other = hostRepo('clone')
    await printed(() => restore(['checkout'], other, open))
    assert.deepEqual(hashFiles(path.join(other, '.atelier', STUDY)), hashFiles(home))
  })

  it('stops, changing nothing, when the study is already here', async () => {
    const { open } = await archived()
    const other = hostRepo('clone')
    const mine = writeStudy(other, STUDY, { '2026-12-03-v1/mine.tsx': 'mine' })
    const before = hashFiles(mine)
    await assert.rejects(
      printed(() => restore(['checkout'], other, open)),
      /already here, and restoring never writes over/,
    )
    assert.deepEqual(hashFiles(mine), before)
  })

  it('restores nothing from a source that is not what the manifest lists', async () => {
    const first = await archived()
    writeStudy(first.root, STUDY, { '2026-12-01-v1/extra.tsx': 'more' })
    await new Promise((wake) => setTimeout(wake, 5))
    await printed(() => archive([STUDY], first.root, { open: first.open, render }))
    const [older, newer] = [...first.objects.keys()].filter((key) => key.endsWith('.gz')).toSorted()
    assert.ok(older !== undefined && newer !== undefined)
    first.objects.set(newer, first.objects.get(older) ?? Buffer.alloc(0))

    const other = hostRepo('clone')
    await assert.rejects(
      printed(() => restore(['checkout'], other, first.open)),
      /does not match its manifest/,
    )
    assert.ok(!fs.existsSync(path.join(other, '.atelier', STUDY)))
  })
})

describe('reading a manifest', () => {
  it('names a record by its study, or by as much of its time as is needed', async () => {
    const { root, open } = await archived()
    await new Promise((wake) => setTimeout(wake, 5))
    await printed(() => archive([STUDY], root, { open, render }))
    const records = await recordsFor(root, open)
    const [newest, oldest] = records
    assert.ok(newest !== undefined && oldest !== undefined)

    assert.equal(findRecord(records, 'checkout').record, newest)
    assert.equal(findRecord(records, `checkout/v1@${oldest.archived}`).record, oldest)
    assert.throws(
      () => findRecord(records, `checkout@${oldest.archived.slice(0, 4)}`),
      /more than one record/,
    )
    assert.throws(() => findRecord(records, 'checkout@1999'), /no record of checkout/)
    assert.throws(() => findRecord(records, 'checkout/v9'), /has no v9/)
  })

  it('refuses a name that would leave the folder it is for, and a newer format', async () => {
    const { objects } = await archived()
    const text = [...objects].find(([key]) => key.endsWith('manifest.json'))?.[1].toString() ?? ''
    assert.ok(parseRecord(text).fingerprint !== '')
    for (const [from, to] of [
      ['"slug": "checkout"', '"slug": "../../src"'],
      ['"month": "2026-12"', '"month": ".."'],
      ['"2026-12-01-v1/ledger.tsx"', '"../ledger.tsx"'],
      ['"rounds/v1.html"', '"../../other/rounds/v1.html"'],
      ['"format": 1', '"format": 2'],
    ] as const) {
      assert.ok(text.includes(from), from)
      assert.throws(() => parseRecord(text.replace(from, to)), Error, to)
    }
  })

  it('reports a manifest it cannot read beside the ones it can', async () => {
    const { root, objects, open } = await archived()
    objects.set('acme/shop/2026-12/other/x/manifest.json', Buffer.from('{'))
    const said = await printed(() => history([], root, open))
    assert.match(said, /2026-12\/checkout@/)
    assert.match(said, /warning +acme\/shop\/2026-12\/other/)
  })
})

describe('publishing', () => {
  it('refuses the archive bucket from export and shot, before anything is built', async () => {
    const root = hostRepo('archive')
    writeStudy(root, STUDY, FILES)
    const says = /"acme-archive" is this repository's archive/
    const to = ['--r2', '--bucket', 'acme-archive']
    await assert.rejects(exportRound(['checkout', ...to], root), says)
    await assert.rejects(shot(['checkout/v1/ledger', ...to], root), says)
  })

  it('refuses it when it is the bucket a publish would use by default', () => {
    const root = hostRepo('archive', { archive: { bucket: 'atelier-exports--acme' } })
    const dir = path.join(root, '.atelier')
    assert.throws(() => bucketFrom(undefined, root, dir), /is this repository's archive/)
    assert.equal(bucketFrom('elsewhere', root, dir), 'elsewhere')
  })
})
