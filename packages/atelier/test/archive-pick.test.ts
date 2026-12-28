// # Picking into an archive, drawn for real
//
// `atelier pick` with a browser and a build behind it: what it stores when the repository
// names an archive, what it does when the upload fails, and that a repository without one is
// left exactly as before.

import assert from 'node:assert/strict'
import path from 'node:path'
import { it } from 'node:test'
import { hashFiles } from '../src/archive/contents.ts'
import type { Render } from '../src/archive/build.ts'
import { listRecords, openShelf } from '../src/archive/shelf.ts'
import { pick } from '../src/cli/pick.ts'
import { hostRepo, memoryStore, printed, writeStudy } from './support.ts'

const STUDY = '2026-12/checkout'

/** A page with one knob. */
const design = (name: string): string => `import { defineControls, defineMeta } from 'atelier'

export const meta = defineMeta({
  name: '${name}',
  claim: 'The ${name} claim',
  why: 'A fixture.',
})

export const controls = defineControls({
  gap: { type: 'range', default: 8, min: 0, max: 40 },
})

export default function Page({ gap }: { gap: number }) {
  return <main style={{ padding: gap }}>${name}</main>
}
`

/** One good round, and one whose design imports a file that is gone. */
const FILES = {
  '2026-12-01-v1/broken.tsx': `import { gone } from './gone'\n${design('Broken')}\nvoid gone\n`,
  '2026-12-01-v1/notes.md': '- 2026-12-01  kept anyway\n',
  '2026-12-02-v2/ledger.tsx': design('Ledger'),
}

/** Drawn as nothing, for the tests that are not about the drawing. */
const render: Render = (study) =>
  Promise.resolve(
    study.rounds.map((round) => ({
      html: Buffer.from('page'),
      missing: null,
      designs: round.designs.map(() => ({
        title: null,
        claim: null,
        why: null,
        picture: null,
        problem: null,
      })),
    })),
  )

/** The width and height a PNG says it is. */
const sizeOf = (png: Buffer): [number, number] => [png.readUInt32BE(16), png.readUInt32BE(20)]

it('stores the whole study with each pick, and never touches an earlier record', async () => {
  const root = hostRepo('archive-pick')
  writeStudy(root, STUDY, FILES)
  const { objects, open } = memoryStore()

  const said = await printed(() => pick(['checkout/ledger'], root, { open }))
  assert.match(said, /archived {2}2026-12\/checkout@/)
  assert.match(said, /! v1 has no page/)
  const first = new Map(objects)

  const shelf = openShelf(path.join(root, '.atelier'), open)
  const [record] = (await listRecords(shelf)).records
  assert.ok(record !== undefined)
  assert.equal(record.settled, true)
  assert.deepEqual(record.chosen, ['v2/ledger'])
  const [v1, v2, final] = record.rounds
  assert.equal(v1?.html, null)
  assert.match(v1.missing ?? '', /render/)
  assert.deepEqual(v1.notes, ['2026-12-01  kept anyway'])
  assert.equal(v2?.designs[0]?.claim, 'The Ledger claim')
  assert.equal(final?.name, 'final')

  const part = (at: string | null | undefined): Buffer => {
    const key = [...objects.keys()].find((one) => one.endsWith(`/${at ?? ''}`))
    return objects.get(key ?? '') ?? Buffer.alloc(0)
  }
  assert.deepEqual(sizeOf(part(v2.designs[0].picture)), [640, 450])
  const page = part(v2.html).toString()
  assert.match(page, /The Ledger claim/)
  // Development React says so in its own warnings, and would half as much again to each page.
  assert.doesNotMatch(page, /Each child in a list should have a unique/)

  await printed(() => pick(['checkout/ledger', '--set', 'gap=20'], root, { open, render }))
  assert.equal((await listRecords(shelf)).records.length, 2)
  for (const [key, body] of first) assert.equal(objects.get(key), body, key)
})

it('keeps the pick when the archive cannot be reached, and says how to try again', async () => {
  const root = hostRepo('archive-pick')
  const home = writeStudy(root, STUDY, { '2026-12-02-v2/ledger.tsx': design('Ledger') })
  const { open } = memoryStore(2)
  const said = await printed(() => pick(['checkout/ledger'], root, { open, render }))

  assert.match(said, /! not archived — could not reach Cloudflare/)
  assert.match(said, /atelier archive 2026-12\/checkout/)
  assert.ok(Object.keys(hashFiles(home)).some((file) => file.endsWith('-final/ledger.tsx')))
  const { records } = await listRecords(openShelf(path.join(root, '.atelier'), open))
  assert.deepEqual(records, [])
})

it('contacts nothing without an archive, and writes the same files as with one', async () => {
  const trees = []
  for (const config of [{}, undefined]) {
    const root = hostRepo('archive-pick', config)
    const home = writeStudy(root, STUDY, { '2026-12-02-v2/ledger.tsx': design('Ledger') })
    const { open, opened } = memoryStore()
    // oxlint-disable-next-line eslint/no-await-in-loop -- one browser at a time
    const said = await printed(() => pick(['checkout/ledger'], root, { open, render }))
    assert.equal(opened(), config === undefined ? 1 : 0)
    if (config !== undefined) assert.doesNotMatch(said, /archive/)
    trees.push(hashFiles(home))
  }
  assert.deepEqual(trees[0], trees[1])
})
