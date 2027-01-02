// # What a start prepares
//
// A gallery prepares the studies somebody is likely to open and leaves the rest, so a start
// costs the same however many there are. Here is which studies those are, and that a started
// gallery, live and built, prepares them and no others.

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { after, describe, it } from 'node:test'
import { byActivity, LIKELY, likelyRounds, noteOpened } from '../src/lib/activity.ts'
import { discover } from '../src/lib/paths.ts'
import { startServer, type Started } from '../src/vite/server.ts'
import { builtState, design, edit, library, post, roundId, until } from './library.ts'

/** The likely rounds, by id. */
const ids = (dir: string): string[] => likelyRounds(dir).map(({ id }) => id)

describe('the likely rounds', () => {
  it('are the newest round of the studies worked on last, then the proofs', () => {
    const at = library('likely-set', { studies: 9 })
    at.write('2026-02/study-2/2026-02-02-v2/a.tsx', design('Second round'), 2)
    at.write('proof/look.tsx', design('A look'), 400)
    const found = ids(at.dir)
    assert.equal(found.length, LIKELY + 1)
    assert.deepEqual(found.slice(0, 3), ['2026-02/study-2/v2', roundId(1), roundId(3)])
    assert.equal(found.at(-1), 'proof/v1')
  })

  it('follow an edit to a shared file, and not one to a note or a save', () => {
    const at = library('likely-edit', { studies: 9 })
    at.write('2026-02/study-8/2026-02-01-v1/notes.md', '- liked it', 0)
    at.write('2026-02/study-8/2026-02-01-v1/saved/a.json', '{}', 0)
    assert.ok(!ids(at.dir).includes(roundId(8)))
    at.write('2026-02/study-9/2026-02-01-v1/shared.ts', 'export const a = 1', 0)
    assert.equal(ids(at.dir)[0], roundId(9))
  })

  it('follow what was opened', () => {
    const at = library('likely-opened', { studies: 9 })
    noteOpened(at.dir, '2026-02/study-9')
    assert.equal(ids(at.dir)[0], roundId(9))
  })

  it('go by date when every study was written at once, as by a checkout', () => {
    const at = library('likely-checkout', { studies: 3 })
    // Written last to first, moments apart, which says nothing about the work.
    for (const [n, day] of [
      [1, '2026-02-05'],
      [2, '2026-02-09'],
      [3, '2026-02-07'],
    ] as const) {
      fs.rmSync(path.join(at.dir, `2026-02/study-${n}`), { recursive: true })
      at.write(`2026-02/study-${n}/${day}-v1/a.tsx`, design('One'), 5 + n / 100)
    }
    assert.deepEqual(
      byActivity(at.dir)
        .map(({ slug }) => slug)
        .filter((slug) => slug.startsWith('study-')),
      ['study-2', 'study-3', 'study-1'],
    )
  })
})

/** Which rounds a live server has transformed a design of. */
const warmed = (dir: string, { server }: Started): string[] =>
  discover(dir)
    .flatMap(({ rounds }) => rounds)
    .filter((round) =>
      round.designs.some(({ file }) =>
        [...(server.moduleGraph.getModulesByFile(file) ?? [])].some(
          (mod) => mod.transformResult !== null,
        ),
      ),
    )
    .map(({ id }) => id)
    .toSorted()

describe('a started gallery', () => {
  const open: Started[] = []
  after(async () => {
    for (const one of open) {
      // oxlint-disable-next-line eslint/no-await-in-loop -- closing a handful in turn
      await one.server.close()
    }
  })

  it('live, loads only the likely designs, and one opened before a restart', async () => {
    const at = library('likely-live', { studies: 9 })
    const first = await startServer({ dir: at.dir, port: 0 })
    open.push(first)
    const expected = (): string[] => ids(at.dir).toSorted()
    await until('the likely were loaded', () => warmed(at.dir, first).length >= LIKELY)
    await new Promise((resolve) => setTimeout(resolve, 1000))
    assert.deepEqual(warmed(at.dir, first), expected())
    assert.ok(!expected().includes(roundId(9)))

    await post(first, '/__atelier/opened', { round: roundId(9) })
    const again = await startServer({ dir: at.dir, port: 0 })
    open.push(again)
    await until('the opened one was loaded', () => warmed(at.dir, again).includes(roundId(9)))
  })

  it('built, builds only the likely, then what is opened, and edits rebuild no more', async () => {
    const at = library('likely-built', { studies: 9, imports: true })
    at.write('2026-02/study-1/2026-01-20-v0/a.tsx', design('An older round'), 90)
    const built: string[] = []
    const started = await startServer({
      dir: at.dir,
      port: 0,
      built: { log: (line) => built.push(/built (\S+)/.exec(line)?.[1] ?? line) },
    })
    open.push(started)
    const expected = ids(at.dir)
    await until('the likely were built', () => built.length === LIKELY)
    await new Promise((resolve) => setTimeout(resolve, 1000))
    assert.deepEqual(built, expected)
    const state = await builtState(started)
    assert.deepEqual(state[roundId(9)], { good: null, failure: null, started: null, queued: false })

    await post(started, '/__atelier/built/look', { units: [roundId(9)] })
    await until('the opened one was built', () => built.length === LIKELY + 1)
    assert.equal(built.at(-1), roundId(9))

    // The app's own code, which every design imports.
    built.length = 0
    edit(at.app, `export const label = 'After'\n`)
    await until('the app edit was built', () => built.length >= LIKELY + 1)
    await new Promise((resolve) => setTimeout(resolve, 1500))
    assert.deepEqual(built.toSorted(), [...expected, roundId(9)].toSorted())

    // An edit makes its own study a likely one, and no other round of it.
    built.length = 0
    at.write('2026-02/study-1/2026-01-20-v0/a.tsx', design('An older round, edited'), 0)
    at.write('2026-02/study-8/2026-02-01-v1/shared.ts', 'export const a = 2', 0)
    await until('the edited study was built', () => built.includes(roundId(8)))
    await new Promise((resolve) => setTimeout(resolve, 1000))
    assert.deepEqual(built, [roundId(8)])
  })
})
