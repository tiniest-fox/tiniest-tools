import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, mock } from 'node:test'
import { faviconLink } from '@tiniestfox/kit/ui/favicon'
import { exportRound } from '../src/cli/export.ts'
import { ensureInit } from '../src/cli/init.ts'
import { seal } from '../src/cli/seal.ts'
import { FAVICON } from '../src/lib/mark.ts'
import { tmpDir } from './support.ts'

/*
 * # atelier's favicon in the pages it writes
 *
 * Every page atelier writes from `src/` carries its favicon embedded, because each one
 * travels as a file: an export is opened over `file://`, and a sealed one is a gate
 * nobody has unlocked yet. The dev gallery links `public/favicon.svg`, which is the same
 * mark from the same generator.
 */

const DESIGN = `import { defineMeta } from 'atelier'

export const meta = defineMeta({
  name: 'Ledger',
  claim: 'A page for an export to carry',
  why: 'A fixture, not a design: it gives export something to build.',
})

export default function Page() {
  return <main>Ledger</main>
}
`

/** The page's head, where a browser looks for the icon. */
function headOf(html: string): string {
  const end = html.indexOf('</head>')
  assert.ok(end > 0, 'the page has no head')
  return html.slice(0, end)
}

/** One icon, embedded: nothing a page opened from disk would have to go and fetch. */
function assertIcon(html: string): void {
  assert.ok(headOf(html).includes(faviconLink(FAVICON)))
  assert.equal(html.split('rel="icon"').length, 2, 'a second icon link')
  assert.doesNotMatch(html, /rel="(icon|apple-touch-icon)"[^>]*href="(?!data:)/)
}

describe('the favicon', () => {
  it('is in the gate of a sealed page, outside the encryption', async () => {
    assertIcon(await seal('<p>the work</p>', 'a password'))
  })

  it('is embedded in an exported round and an exported design', async () => {
    const root = tmpDir('favicon')
    ensureInit(root)
    const dir = path.join(root, '.atelier', '2026-10', 'checkout', '2026-10-27-v1')
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'ledger.tsx'), DESIGN)
    const round = path.join(root, 'round.html')
    const alone = path.join(root, 'alone.html')
    mock.method(console, 'log', () => undefined)
    try {
      await exportRound(['checkout', '--out', round], root)
      await exportRound(['checkout/ledger', '--out', alone], root)
    } finally {
      mock.restoreAll()
    }
    assertIcon(fs.readFileSync(round, 'utf8'))
    assertIcon(fs.readFileSync(alone, 'utf8'))
  })
})
