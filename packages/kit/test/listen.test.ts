import assert from 'node:assert/strict'
import { createServer, type Server } from 'node:http'
import { describe, it } from 'node:test'
import { UsageError } from '../src/errors.ts'
import { listen, portFlagOf } from '../src/listen.ts'

const close = (s: Server): Promise<void> => new Promise((resolve) => s.close(() => resolve()))

describe('listen', () => {
  it('moves past a taken port to the next, and refuses a taken port with no tries left', async () => {
    const first = createServer()
    const taken = await listen(first, 0, 0)
    const second = createServer()
    // Not `taken + 1` exactly: another process may hold that one too.
    assert.ok((await listen(second, taken, 5)) > taken)
    const third = createServer()
    await assert.rejects(listen(third, taken, 0), /EADDRINUSE/)
    await Promise.all([close(first), close(second)])
  })
})

describe('portFlagOf', () => {
  it('reads --port, and refuses what is not a port', () => {
    assert.equal(portFlagOf({}), undefined)
    assert.equal(portFlagOf({ port: '4100' }), 4100)
    assert.throws(() => portFlagOf({ port: 'x' }), UsageError)
    assert.throws(() => portFlagOf({ port: '70000' }), /--port takes a port, not 70000/)
  })
})
