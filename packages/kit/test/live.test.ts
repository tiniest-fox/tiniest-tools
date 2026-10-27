import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { it } from 'node:test'
import { channel, watchSettled } from '../src/live.ts'

const later = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

it('reports a burst of writes once it settles, naming each path, and skips what it ignores', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-live-'))
  fs.mkdirSync(path.join(dir, 'sub'))
  fs.mkdirSync(path.join(dir, 'skip'))
  const bursts: (readonly string[])[] = []
  const watch = watchSettled({
    folder: dir,
    settle: 60,
    ignore: (p) => p.startsWith('skip/'),
    onBurst: (paths) => bursts.push(paths),
    onError: (err) => assert.fail(String(err)),
  })
  try {
    // Let the watcher start before the first write, or the platform may miss it.
    await later(50)
    fs.writeFileSync(path.join(dir, 'a.txt'), 'a')
    fs.writeFileSync(path.join(dir, 'sub', 'b.txt'), 'b')
    fs.writeFileSync(path.join(dir, 'a.txt'), 'a again')
    await later(400)
    assert.equal(bursts.length, 1)
    const burst = bursts[0] ?? assert.fail('no burst')
    assert.equal(burst.includes('a.txt'), true)
    assert.equal(burst.includes('sub/b.txt'), true)

    fs.writeFileSync(path.join(dir, 'skip', 'c.txt'), 'c')
    await later(300)
    assert.equal(bursts.length, 1)
  } finally {
    watch.close()
  }
})

it('sends each value to every open stream, and the last one to a stream that opens later', async () => {
  const events = channel<{ n: number }>()
  const server = http.createServer((req, res) => events.add(req, res))
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (address === null || typeof address === 'string') assert.fail('no port')
  const open = (want: number): Promise<string> =>
    new Promise((resolve) => {
      http.get({ host: '127.0.0.1', port: address.port, path: '/' }, (res) => {
        let body = ''
        res.setEncoding('utf8')
        res.on('data', (c: string) => {
          body += c
          if (body.split('\n\n').length > want) resolve(body)
        })
      })
    })

  assert.equal(events.last(), null)
  const first = open(2)
  await later(50)
  events.publish({ n: 1 })
  events.publish({ n: 2 })
  assert.equal(await first, 'data: {"n":1}\n\ndata: {"n":2}\n\n')
  assert.deepEqual(events.last(), { n: 2 })
  assert.equal(await open(1), 'data: {"n":2}\n\n')

  events.close()
  await new Promise<void>((resolve) => {
    server.close(() => resolve())
    server.closeAllConnections()
  })
})
