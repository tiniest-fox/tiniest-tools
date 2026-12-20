// # A design whose code lands in a shared chunk
//
// Under `atelier dev --built`, a round's build is free to put a design's module in a chunk
// it shares with other code, and reach it there as one export of that chunk rather than as
// a chunk of its own. That happens when something the design loads lazily imports back out
// of the design's own graph — a host app's routes pulling in lazily loaded grammars or
// diagram renderers is the case met in the wild. The build finishes, the round reads as
// built, and the frame still has to draw the design rather than `Unknown design`.

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { after, before, describe, it } from 'node:test'
import { isObject } from '@tiniestfox/kit/json'
import type { Browser } from 'playwright'
import { ensureInit } from '../src/cli/init.ts'
import { launch } from '../src/cli/manifest.ts'
import { startServer, type Started } from '../src/vite/server.ts'
import { tmpDir } from './support.ts'

/** Long enough for the shared build and the round's, on a slow machine. */
const PATIENCE = 30_000

/** The round's files: one design, and fixtures shaped so the design shares a chunk. */
const FILES: Record<string, string> = {
  'todays-drawer.tsx': `import { live } from './_live'

export default function Drawer() {
  return <main>{live('drawer')}</main>
}
`,
  // Loads `_lazy` on demand, and `_lazy` imports `_helper` back: so `_helper` has to be
  // exported from the chunk holding the design, which then cannot be the design's alone.
  '_live.tsx': `import { helper } from './_helper'

export function live(text: string): string {
  void import('./_lazy')
  return helper(text)
}
`,
  '_helper.ts': `export function helper(text: string): string {
  return text + ' drawn'
}
`,
  '_lazy.ts': `import { helper } from './_helper'

export const lazy = helper('lazy')
`,
}

const ID = '2026-12/inbox/v2/todays-drawer'

describe('a built gallery draws a design whose code shares a chunk', () => {
  let started: Started | undefined
  let browser: Browser | undefined

  before(async () => {
    const root = tmpDir('built-shared-chunk')
    ensureInit(root)
    const round = path.join(root, '.atelier', '2026-12', 'inbox', '2026-12-20-v2')
    fs.mkdirSync(round, { recursive: true })
    for (const [name, text] of Object.entries(FILES)) {
      fs.writeFileSync(path.join(round, name), text)
    }
    started = await startServer({
      dir: path.join(root, '.atelier'),
      port: 0,
      built: { log: () => {} },
    })
    browser = await launch()
  })

  after(async () => {
    await browser?.close()
    // `init` seeds example rounds, still building when this fails fast; a server closed
    // mid-build keeps the process alive, so the queue is let empty first.
    const url = started?.url
    if (url === undefined) return
    const deadline = Date.now() + PATIENCE
    while (Date.now() < deadline) {
      // oxlint-disable-next-line eslint/no-await-in-loop -- polling, one ask at a time
      const state: unknown = await fetch(`${url}/__atelier/built/state`).then((res) => res.json())
      const units = isObject(state) && isObject(state['units']) ? Object.values(state['units']) : []
      if (
        units.every((unit) => isObject(unit) && unit['queued'] !== true && unit['started'] === null)
      )
        break
      // oxlint-disable-next-line eslint/no-await-in-loop -- polling, one ask at a time
      await new Promise((resolve) => setTimeout(resolve, 200))
    }
    await started?.server.close()
  })

  it('renders the design rather than reporting it unknown', async () => {
    if (started === undefined || browser === undefined) throw new Error('no gallery')
    const page = await browser.newPage()
    // The headless frame's address: the server holds it until the round has a build.
    await page.goto(`${started.url}/frame.html?d=${encodeURIComponent(ID)}`)
    // Either answer ends the wait: a missing loader never sets the ready mark.
    await page.locator('body', { hasText: /drawn|Unknown design/ }).waitFor({ timeout: PATIENCE })
    const text = await page.locator('body').innerText()
    assert.doesNotMatch(text, /Unknown design/, 'the frame was handed no loader for the design')
    assert.match(text, /drawer drawn/)
  })
})
