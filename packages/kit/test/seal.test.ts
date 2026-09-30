import assert from 'node:assert/strict'
import { webcrypto } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { describe, it } from 'node:test'
import { seal } from '../src/seal.ts'
import { isSealed, type Sealed } from '../src/ui/sealed.ts'

/** What the gate does in a browser, done here with the same WebCrypto. */
async function open(sealed: Sealed, password: string): Promise<string> {
  const base = await webcrypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  const key = await webcrypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: Buffer.from(sealed.salt, 'base64'),
      iterations: sealed.iterations,
      hash: 'SHA-256',
    },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt'],
  )
  const plain = await webcrypto.subtle.decrypt(
    { name: 'AES-GCM', iv: Buffer.from(sealed.iv, 'base64') },
    key,
    Buffer.from(sealed.data, 'base64'),
  )
  return gunzipSync(Buffer.from(plain)).toString('utf8')
}

describe('seal', () => {
  it('opens with its password, and with nothing else', async () => {
    const text = '{"record":"a change — with </script> in it"}'
    const sealed = await seal(text, 'the password')
    assert.ok(isSealed(sealed))
    assert.equal(sealed.iterations, 600_000)
    assert.ok(!sealed.data.includes('<'))
    assert.equal(await open(sealed, 'the password'), text)
    await assert.rejects(open(sealed, 'the passwore'))
  })

  it('salts every seal afresh', async () => {
    const [a, b] = await Promise.all([seal('same', 'pw'), seal('same', 'pw')])
    assert.notEqual(a.salt, b.salt)
    assert.notEqual(a.data, b.data)
  })

  it('tells a seal from anything else', () => {
    assert.equal(isSealed({ salt: 'a', iv: 'b', data: 'c' }), false)
    assert.equal(isSealed({ record: {} }), false)
    assert.equal(isSealed(null), false)
  })
})
