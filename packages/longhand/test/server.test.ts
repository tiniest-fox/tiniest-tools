import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { after, before, describe, it } from 'node:test'
import { isObject } from '@tiniestfox/kit/json'
import { faviconLink } from '@tiniestfox/kit/ui/favicon'
import { createShell, ignored, type Shell } from '../src/serve/server.ts'
import type { Model, Saved, Tree } from '../src/serve/wire.ts'
import { FAVICON } from '../src/view/config.ts'
import { scratchRepo } from './repo.ts'

/*
 * The server over a scratch checkout: the tree it lists, a file's model in either mode, what it
 * refuses, and the event a save sends.
 */

const LIB = `// # Shapes

// ## Sizes

/** How wide a column is. */
const WIDTH = 560

/** Places the rows, each below the last. */
export function place(rows: number[]): number[] {
  return rows
}
`

/** The body a route answered with, and its status. */
function get(
  port: number,
  url: string,
  method = 'GET',
): Promise<{ status: number; body: unknown }> {
  return new Promise((resolve, reject) => {
    const req = http.request({ port, path: url, method }, (res) => {
      let text = ''
      res.on('data', (c: Buffer) => (text += c.toString('utf8')))
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body: JSON.parse(text) }))
    })
    req.on('error', reject)
    req.end()
  })
}

const sleep = (ms: number): Promise<null> =>
  new Promise((resolve) => setTimeout(() => resolve(null), ms))

const isTree = (v: unknown): v is Tree => isObject(v) && Array.isArray(v['files'])
const isModel = (v: unknown): v is Model => isObject(v) && typeof v['mode'] === 'string'
const isSaved = (v: unknown): v is Saved => isObject(v) && Array.isArray(v['paths'])

describe('the server', () => {
  const repo = scratchRepo({
    'src/lib.ts': LIB,
    'README.md': '# A checkout\n',
    'gone.css': '/* # Gone */\n',
    '.gitignore': 'dist/\n',
  })
  let shell: Shell
  let port = 0

  before(async () => {
    repo.git('switch', '-q', '-c', 'work')
    // Committed on the branch: the function's doc. Left uncommitted: the constant, and a new file.
    repo.write('src/lib.ts', LIB.replace('each below the last', 'each one below the last'))
    repo.git('commit', '-qam', 'doc')
    repo.write(
      'src/lib.ts',
      LIB.replace('each below the last', 'each one below the last').replace('560', '600'),
    )
    repo.write('src/new.ts', '// # New\n')
    repo.write('dist/out.js', 'built\n')
    fs.rmSync(path.join(repo.dir, 'gone.css'))
    shell = createShell({ root: repo.dir, ref: 'main', pageDir: repo.dir, settle: 50 })
    await new Promise<void>((resolve) => shell.server.listen(0, '127.0.0.1', resolve))
    const address: AddressInfo | string | null = shell.server.address()
    port = typeof address === 'object' && address !== null ? address.port : 0
  })
  after(async () => {
    shell.close()
    await new Promise((resolve) => shell.server.close(resolve))
    repo.remove()
  })

  it('carries longhand’s favicon in the page head', async () => {
    const html = await (await fetch(`http://127.0.0.1:${port}/`)).text()
    assert.ok(html.includes(faviconLink(FAVICON)))
  })

  it('lists the working tree and what changed since the merge base', async () => {
    const { body } = await get(port, '/api/tree')
    assert.ok(isTree(body))
    assert.deepEqual(body.files, ['.gitignore', 'README.md', 'src/lib.ts', 'src/new.ts'])
    assert.equal(body.base?.ref, 'main')
    assert.deepEqual(
      body.changed.map((c) => `${c.status} ${c.path}`),
      ['deleted gone.css', 'modified src/lib.ts', 'added src/new.ts'],
    )
  })

  it('draws a file in the working tree', async () => {
    const { body } = await get(port, '/api/file?path=src/lib.ts&mode=working')
    assert.ok(isModel(body) && body.mode === 'working')
    assert.equal(body.doc.title, 'Shapes')
  })

  it('draws committed and uncommitted edits against the merge base, a constant as code', async () => {
    const { body } = await get(port, '/api/file?path=src/lib.ts&mode=diff')
    assert.ok(isModel(body) && body.mode === 'diff')
    assert.match(body.against, /^main @ [0-9a-f]{7}$/)
    const changes = body.diff.changes ?? []
    const place = changes.find((c) => c.t === 'section' && c.name === 'place')
    assert.ok(place?.t === 'section')
    assert.equal(place.kind, 'function')
    assert.ok(place.head.pieces?.some((p) => p.k === 'add' && p.s.includes('one')) === true)
    const code = changes.find((c) => c.t === 'code')
    assert.ok(code?.t === 'code')
    assert.ok(code.rows.some((r) => r.tone === 'add' && r.text.includes('600')))
    assert.ok(!changes.some((c) => c.t === 'section' && c.name === 'WIDTH'))
  })

  it('draws a deleted file in diff mode only', async () => {
    const diff = await get(port, '/api/file?path=gone.css&mode=diff')
    assert.equal(diff.status, 200)
    const working = await get(port, '/api/file?path=gone.css&mode=working')
    assert.equal(working.status, 404)
  })

  it('refuses a file the checkout does not list, and anything but reading', async () => {
    const files = ['dist/out.js', '../etc/passwd', '.git/HEAD']
    const answers = await Promise.all(
      files.map((file) => get(port, `/api/file?path=${file}&mode=working`)),
    )
    assert.deepEqual(
      answers.map((a) => a.status),
      [404, 404, 404],
    )
    assert.equal((await get(port, '/api/tree', 'POST')).status, 405)
  })

  it('sends a save of a listed file within a second, and not one of a built file', async () => {
    const events: Saved[] = []
    let heard: ((saved: Saved) => void) | null = null
    const req = http.get({ port, path: '/events' }, (res) => {
      res.on('data', (c: Buffer) => {
        for (const line of c.toString('utf8').split('\n'))
          if (line.startsWith('data: ')) {
            const value: unknown = JSON.parse(line.slice(6))
            if (isSaved(value)) {
              events.push(value)
              heard?.(value)
            }
          }
      })
    })
    await sleep(200)
    repo.write('dist/out.js', 'built again\n')
    await sleep(300)
    assert.equal(events.length, 0, 'a built file sent an event')
    const next = new Promise<Saved>((resolve) => {
      heard = resolve
    })
    repo.write('src/lib.ts', LIB)
    const first = await Promise.race([next, sleep(1000)])
    req.destroy()
    assert.ok(first !== null, 'no event within a second')
    assert.deepEqual(first.paths, ['src/lib.ts'])
  })

  it('ignores dependencies and the object store, and keeps what moves a ref', () => {
    assert.ok(ignored('node_modules/react/index.js'))
    assert.ok(ignored('packages/kit/node_modules/x.js'))
    assert.ok(ignored('.git/objects/ab/cdef'))
    assert.ok(!ignored('.git/HEAD'))
    assert.ok(!ignored('.git/refs/heads/main'))
    assert.ok(!ignored('src/lib.ts'))
  })
})
