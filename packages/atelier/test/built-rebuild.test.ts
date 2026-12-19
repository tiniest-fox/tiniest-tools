// # A failed round, rebuilt once it is fixed
//
// Under `atelier dev --built`, a round whose newest build failed has to build again once the
// file at fault is fixed, so its failure note clears. Both ways a round fails are here: its
// first build, before anything about it was known, and a rebuild that failed on a file the
// last good build never read.

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { after, before, describe, it } from 'node:test'
import { isObject } from '@tiniestfox/kit/json'
import { ensureInit } from '../src/cli/init.ts'
import { startServer, type Started } from '../src/vite/server.ts'
import { tmpDir } from './support.ts'

/** Long enough for the settle window, the build and a margin, on a slow machine. */
const PATIENCE = 30_000

/** A design that renders `text`. */
function design(text: string, imports = ''): string {
  return `import { defineMeta } from 'atelier'
${imports}

export const meta = defineMeta({
  name: '${text}',
  claim: 'A fixture for a failed build',
  why: 'Not a design: it breaks and is mended, and the gallery has to notice both.',
})

export default function Probe() {
  return <main>${text}</main>
}
`
}

/** What the gallery's state says of one unit, as far as the chrome's note reads it. */
type Seen = { good: number | null; failure: string | null; busy: boolean }

describe('a built gallery rebuilds a failed round once it is fixed', () => {
  let started: Started | undefined
  let root = ''
  let dir = ''
  /** A round's folder, by the slug of its study. */
  const folder = (study: string): string => path.join(dir, '2026-12', study, '2026-12-19-v1')

  before(async () => {
    root = tmpDir('built-rebuild')
    ensureInit(root)
    dir = path.join(root, '.atelier')
    fs.mkdirSync(folder('first'), { recursive: true })
    // A syntax error: the round's first build fails, and nothing of it has been built.
    fs.writeFileSync(path.join(folder('first'), 'broken.tsx'), `${design('First')}\n<main`)
    fs.mkdirSync(folder('later'), { recursive: true })
    fs.writeFileSync(path.join(folder('later'), 'page.tsx'), design('Later'))
    started = await startServer({ dir, port: 0, built: { log: () => {} } })
  })

  after(async () => {
    await started?.server.close()
  })

  /** One unit's build, off the state the chrome is sent. */
  const unit = async (id: string): Promise<Seen> => {
    if (started === undefined) throw new Error('no gallery')
    const state: unknown = await fetch(`${started.url}/__atelier/built/state`).then((res) =>
      res.json(),
    )
    const units = isObject(state) && isObject(state['units']) ? state['units'] : {}
    const found = units[id]
    if (!isObject(found)) return { good: null, failure: null, busy: true }
    const good = isObject(found['good']) ? found['good']['at'] : null
    const failure = isObject(found['failure']) ? found['failure']['file'] : null
    return {
      good: typeof good === 'number' ? good : null,
      failure: typeof failure === 'string' ? failure : null,
      busy: found['queued'] === true || found['started'] !== null,
    }
  }

  /** Ask until the unit reads as `done` says, or give up with what it last read. */
  const until = async (id: string, done: (seen: Seen) => boolean): Promise<Seen> => {
    const deadline = Date.now() + PATIENCE
    let seen = await unit(id)
    while (!done(seen)) {
      assert.ok(Date.now() < deadline, `${id} never settled: ${JSON.stringify(seen)}`)
      // oxlint-disable-next-line eslint/no-await-in-loop -- polling, one ask at a time
      await new Promise((resolve) => setTimeout(resolve, 200))
      // oxlint-disable-next-line eslint/no-await-in-loop -- polling, one ask at a time
      seen = await unit(id)
    }
    return seen
  }

  it('rebuilds a round whose first build failed', async () => {
    const failed = await until('2026-12/first/v1', (seen) => !seen.busy && seen.failure !== null)
    assert.equal(failed.good, null)
    assert.match(failed.failure ?? '', /broken\.tsx$/)

    fs.writeFileSync(path.join(folder('first'), 'broken.tsx'), design('First'))
    const mended = await until('2026-12/first/v1', (seen) => !seen.busy && seen.good !== null)
    assert.equal(mended.failure, null, 'the failure note is still there')
  })

  it('rebuilds a round that failed on a file it newly imported', async () => {
    const id = '2026-12/later/v1'
    const first = await until(id, (seen) => !seen.busy && seen.good !== null)
    assert.equal(first.failure, null)

    // In the host's source rather than the round's folder, so only what the failed build
    // read can say that this file's next edit may be the fix.
    const helper = path.join(root, 'src', 'helper.ts')
    fs.mkdirSync(path.dirname(helper), { recursive: true })
    fs.writeFileSync(helper, `export const label = 'Helper' +\n`)
    fs.writeFileSync(
      path.join(folder('later'), 'page.tsx'),
      design('Later', `import { label } from '../../../../src/helper'\nvoid label`),
    )
    const failed = await until(id, (seen) => !seen.busy && seen.failure !== null)
    assert.match(failed.failure ?? '', /helper\.ts$/)
    assert.equal(failed.good, first.good, 'the last good build is no longer served')

    fs.writeFileSync(helper, `export const label = 'Helper'\n`)
    const mended = await until(
      id,
      (seen) => !seen.busy && seen.good !== null && seen.good !== first.good,
    )
    assert.equal(mended.failure, null, 'the failure note is still there')
  })
})
