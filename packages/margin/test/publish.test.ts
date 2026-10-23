import assert from 'node:assert/strict'
import { webcrypto } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { describe, it } from 'node:test'
import { isSealed, type Sealed } from '@tiniestfox/kit/ui/sealed'
import { PUBLISHED_ID, PUBLISHED_SEALED, type Review } from '../src/record/model.ts'
import { isPublished } from '../src/page/api.ts'
import { publishedOf, renderSealedPage, sealPublished } from '../src/serve/publish.ts'
import { REVIEW } from './support.ts'

/*
 * What `publish` makes of a review before it goes to R2: the publisher taken out, a stale
 * record refused, the review sealed under the head the record was written at, and a page
 * that names nothing of the change until it is opened.
 */

/** What the kit's gate does in a browser, done here with the same WebCrypto. */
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

/** The record written at one head, and the pull request's head since moved to another. */
const WRITTEN_AT = 'a'.repeat(40)
const REV: Review = {
  ...REVIEW,
  title: 'Change the app </script> here',
  record: { commit: 'c'.repeat(40), head: WRITTEN_AT },
}
const AT = new Date('2026-10-23T12:00:00Z')

describe('publish', () => {
  it('takes the publisher out of the review, and stamps when it was published', () => {
    const published = publishedOf({ ...REV, viewer: 'publisher', own: true }, AT)
    assert.equal(published.review.viewer, '')
    assert.equal(published.review.own, false)
    assert.equal(published.at, '2026-10-23T12:00:00.000Z')
    assert.ok(isPublished(published))
  })

  it('refuses a stale record, naming why', () => {
    const stale: Review = {
      ...REV,
      freshness: {
        fresh: false,
        reasons: [{ kind: 'range', where: 'src/a.ts:4', message: 'line 4 moved' }],
      },
    }
    assert.throws(() => publishedOf(stale, AT), /no longer describes its head[\s\S]*line 4 moved/)
  })

  it('seals under the full SHA of the head the record was written at, and nothing else', async () => {
    const published = publishedOf(REV, AT)
    const sealed = await sealPublished(published)
    assert.ok(isSealed(sealed))
    const plain: unknown = JSON.parse(await open(sealed, WRITTEN_AT))
    assert.deepEqual(plain, published)
    await assert.rejects(open(sealed, REV.pr.head))
    await assert.rejects(open(sealed, WRITTEN_AT.slice(0, 7)))
  })

  it('draws a page that names nothing of the change until it is opened', async () => {
    const sealed = await sealPublished(publishedOf(REV, AT))
    const html = renderSealedPage(sealed, {
      script: 'console.log("</script>")',
      style: 'b{}</style>',
    })
    assert.match(html, /<title>margin<\/title>/)
    assert.match(html, /<meta name="robots" content="noindex, nofollow">/)
    assert.ok(!html.includes('Change the app'))
    assert.ok(!html.includes(WRITTEN_AT))
    const element = new RegExp(
      `<script type="application/json" id="${PUBLISHED_ID}" ${PUBLISHED_SEALED}>(.*?)</script>`,
    ).exec(html)
    assert.deepEqual(JSON.parse(element?.[1] ?? 'null'), sealed)
    // The inlined script and stylesheet cannot end their elements early.
    assert.ok(html.includes('console.log("<\\/script>")'))
    assert.ok(html.includes('b{}<\\/style>'))
  })
})
