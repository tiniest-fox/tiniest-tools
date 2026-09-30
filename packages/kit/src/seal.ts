import { webcrypto } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import type { Sealed } from './ui/sealed.ts'

/*
 * The one encryption format every tool's sealed page carries: gzip, then AES-256-GCM under
 * a key PBKDF2-SHA256 derives from the password. What is sealed is each tool's choice —
 * atelier seals a whole document, walkdown only the record its page embeds — and the gate
 * that opens either is `ui/gate.ts`, which reads what this writes.
 *
 * The gate is *in the file* rather than in front of it, which is the entire point: every
 * hosted equivalent — Netlify's site password, Cloudflare Access — is a paid tier, and none
 * of them survive the file being emailed, dropped on a disk or opened over `file://`, which
 * is how a page mostly travels. Sealing moves the guarantee into the artifact, so it holds
 * everywhere the artifact does.
 *
 * What that costs is the thing to be honest about. The whole ciphertext is in the reader's
 * hands, so guesses are unlimited and free; the password is the only secret and there is
 * no revoking it short of publishing again. That is a gate against someone who should not
 * stumble in, not a control on someone determined to get past, and it is sized for the
 * first.
 */

/**
 * How hard one guess is made to be.
 *
 * This is the only number standing between a page and whoever has the file, because the
 * guessing happens on their machine: there is no server to notice a million attempts and
 * no account to lock. Every other defence a hosted password gets for free is absent here,
 * so the cost per attempt is the whole of it.
 *
 * OWASP's current floor for PBKDF2-SHA256 is what it is set to. It is paid once, by the
 * person unlocking, in the time it takes them to let go of the return key.
 */
const ITERATIONS = 600_000

/**
 * `plain`, compressed and encrypted under `password`. It comes out smaller than the text it
 * seals, which is not a trick: compressing before encrypting more than pays for base64.
 */
export async function seal(plain: string, password: string): Promise<Sealed> {
  const salt = webcrypto.getRandomValues(new Uint8Array(16))
  const iv = webcrypto.getRandomValues(new Uint8Array(12))

  const base = await webcrypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  const key = await webcrypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt'],
  )

  const packed = gzipSync(Buffer.from(plain, 'utf8'))
  const sealed = await webcrypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, packed)

  return {
    salt: Buffer.from(salt).toString('base64'),
    iv: Buffer.from(iv).toString('base64'),
    data: Buffer.from(sealed).toString('base64'),
    iterations: ITERATIONS,
  }
}
