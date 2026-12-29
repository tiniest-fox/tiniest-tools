// # What the gallery's guard lets through
//
// Every route that starts something, writes something or answers with something private takes
// requests from the gallery alone. A proxy in front of it rewrites `Host`, so the gallery's own
// address and the one the server sees differ, and only what the browser says about where a
// request came from still tells the two apart.

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { after, before, describe, it } from 'node:test'
import { startServer, type Started } from '../src/vite/server.ts'
import { hostRepo } from './support.ts'

const PROXIED = 'https://gallery.example.com'

/** Each guarded route, asked for something it will answer without doing anything. */
const ROUTES = [
  ['GET', 'inspiration'],
  ['GET', 'inspiration/picture'],
  ['GET', 'inspiration/events'],
  ['POST', 'inspiration/approve'],
  ['POST', 'inspiration/add'],
  ['GET', 'archive'],
  ['GET', 'archive/picture'],
  ['POST', 'archive/restore'],
  ['POST', 'export'],
  ['POST', 'unsaved'],
  ['POST', 'publish'],
  ['GET', 'open'],
] as const

/** Who is asking, by the headers a browser or a script sends, and whether they may. */
const ASKING: [who: string, headers: Record<string, string>, may: boolean][] = [
  ['the gallery through a proxy', { 'sec-fetch-site': 'same-origin', origin: PROXIED }, true],
  ['the gallery, its address withheld', { 'sec-fetch-site': 'same-origin', origin: 'null' }, true],
  ['a script', {}, true],
  ['another site', { 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' }, false],
  ['a neighbour of the proxy', { 'sec-fetch-site': 'same-site', origin: PROXIED }, false],
  ['a pasted address', { 'sec-fetch-site': 'none' }, false],
  ['a browser that names only the origin', { origin: 'https://evil.example' }, false],
  ['a page with no origin, unplaced', { origin: 'null' }, false],
]

describe('the guard on the gallery’s routes', () => {
  let started: Started | undefined

  before(async () => {
    const root = hostRepo('gallery-guard', { archive: { in: 'local' } })
    fs.rmSync(path.join(root, '.atelier', '2026-01'), { recursive: true, force: true })
    const dir = path.join(root, '.atelier')
    started = await startServer({ dir, port: 0 })
    // The event stream answers nothing at all until a set has changed once.
    started.server.watcher.emit('all', 'add', path.join(dir, '2026-12/checkout/inspiration/x'))
  })
  after(async () => {
    // Closed part way through its first look at the chrome's imports, Vite prints an error.
    await started?.server.environments.client.depsOptimizer?.scanProcessing
    await started?.server.close()
  })

  /** Whether the guard refused, whatever the route went on to say about an empty request. */
  const refused = async (method: string, route: string, headers: Record<string, string>) => {
    const answer = await fetch(`${started?.url ?? ''}/__atelier/${route}`, { method, headers })
    // An event stream never ends, so its status is all there is to read.
    if (answer.status !== 403) {
      await answer.body?.cancel()
      return false
    }
    assert.match(await answer.text(), /only the gallery may ask for this/)
    return true
  }

  for (const [who, headers, may] of ASKING) {
    it(`${may ? 'answers' : 'refuses'} ${who}`, async () => {
      const wrong = await Promise.all(
        ROUTES.map(async ([method, route]) =>
          (await refused(method, route, headers)) === may ? `${method} ${route}` : null,
        ),
      )
      assert.deepEqual(
        wrong.filter((route) => route !== null),
        [],
      )
    })
  }

  it('answers a browser that names only the gallery’s own origin', async () => {
    const origin = started?.url ?? ''
    assert.equal(await refused('POST', 'inspiration/approve', { origin }), false)
  })
})
