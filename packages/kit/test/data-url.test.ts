import assert from 'node:assert/strict'
import { it } from 'node:test'
import { dataUrl, mimeOf } from '../src/data-url.ts'

it('names a type from the extension, whatever its case', () => {
  assert.equal(mimeOf('a/b/shot.PNG'), 'image/png')
  assert.equal(mimeOf('face.woff2'), 'font/woff2')
  assert.equal(mimeOf('notes.txt'), 'application/octet-stream')
})

it('encodes the bytes', () => {
  assert.equal(dataUrl(Buffer.from('hi'), 'text/plain'), 'data:text/plain;base64,aGk=')
})
