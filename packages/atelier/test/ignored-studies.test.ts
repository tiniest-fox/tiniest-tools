// # Designs git ignores are still styled
//
// Tailwind stays out of folders git ignores, and a design it never read renders without the
// classes only it uses, with nothing said. So the same study is drawn under rules that hide
// the studies and leave `.atelier/` itself visible, each way atelier draws one: live, built
// ahead, and exported. What a class computes to in a browser is the only honest answer.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { after, before, describe, it } from 'node:test'
import type { Browser, FrameLocator, Page } from 'playwright'
import { exportRound } from '../src/cli/export.ts'
import { ensureInit } from '../src/cli/init.ts'
import { launch } from '../src/cli/manifest.ts'
import { startServer, type Started } from '../src/vite/server.ts'
import { printed, tmpDir } from './support.ts'

// What a page can be asked for, so the reads are typed without the DOM's library.
declare function getComputedStyle(el: unknown): { paddingLeft: string }

/** Long enough for a build on a slow machine. */
const PATIENCE = 30_000

/** The two ways a repository keeps its studies out of git and its config in. */
const RULES = {
  'all but the config': '.atelier/*\n!.atelier/atelier.config.json\n',
  'the months': '.atelier/20*/\n',
}

const V1 = '2026-12/basket/v1/card'
const V2 = '2026-12/basket/v2/card'
const PROOF = 'proof/v1/look'

/**
 * A design padded by a class of its own, beside a part padded by another.
 *
 * The widths are the test's: no file atelier ships uses them, so only reading these files
 * can have made their classes.
 */
function files(own: number, part: number): Record<string, string> {
  return {
    'card.tsx': `import { Part } from './parts/part'

export default function Card() {
  return <main data-pad className="pl-[${own}px]"><Part /></main>
}
`,
    'parts/part.tsx': `export function Part() {
  return <p data-pad className="pl-[${part}px]">part</p>
}
`,
  }
}

/** Files put in a folder, by path inside it. */
function write(folder: string, texts: Record<string, string>): void {
  for (const [name, text] of Object.entries(texts)) {
    fs.mkdirSync(path.dirname(path.join(folder, name)), { recursive: true })
    fs.writeFileSync(path.join(folder, name), text)
  }
}

/** A repository with one study, one proof and the rule, holding none of the shipped examples. */
function repo(rule: string): string {
  const root = tmpDir('ignored-studies')
  execFileSync('git', ['init', '-q', root])
  ensureInit(root)
  fs.rmSync(path.join(root, '.atelier', '2026-01'), { recursive: true, force: true })
  fs.appendFileSync(path.join(root, '.gitignore'), rule)
  write(path.join(root, '.atelier', '2026-12', 'basket', '2026-12-20-v1'), files(41, 43))
  write(path.join(root, '.atelier', 'proof'), {
    'look.tsx': `export default () => <main data-pad className="pl-[47px]">look</main>\n`,
  })
  return root
}

/** The left padding of everything the fixture marked, once it is drawn. */
async function paddings(drawn: Page | FrameLocator, timeout = PATIENCE): Promise<string[]> {
  const marked = drawn.locator('[data-pad]')
  await marked.first().waitFor({ timeout })
  return marked.evaluateAll((found) => found.map((el): string => getComputedStyle(el).paddingLeft))
}

for (const [name, rule] of Object.entries(RULES)) {
  describe(`a repository whose .gitignore hides ${name}`, () => {
    let root = ''
    let browser: Browser | undefined
    const started: Started[] = []

    before(async () => {
      root = repo(rule)
      browser = await launch()
    })

    after(async () => {
      await browser?.close()
      await Promise.all(started.map(({ server }) => server.close()))
    })

    const open = async (url: string): Promise<Page> => {
      if (browser === undefined) throw new Error('no browser')
      const page = await browser.newPage()
      await page.goto(url)
      return page
    }

    const serve = async (
      built: boolean,
    ): Promise<(id: string, timeout?: number) => Promise<string[]>> => {
      const gallery = await startServer({
        dir: path.join(root, '.atelier'),
        port: 0,
        built: built ? { log: () => {} } : null,
      })
      started.push(gallery)
      return async (id, timeout) =>
        paddings(await open(`${gallery.url}/frame.html?d=${encodeURIComponent(id)}`), timeout)
    }

    const exported = async (ref: string): Promise<Page> => {
      const out = path.join(root, `${path.basename(ref)}.html`)
      await printed(() => exportRound([ref, '--out', out], root))
      return open(pathToFileURL(out).href)
    }

    it('styles a design and a proof live, and a round made while it runs', async () => {
      const draw = await serve(false)
      assert.deepEqual(await draw(V1), ['41px', '43px'])
      assert.deepEqual(await draw(PROOF), ['47px'])

      write(path.join(root, '.atelier', '2026-12', 'basket', '2026-12-21-v2'), files(53, 59))
      // The files reach the server through its watcher, so the first ask may come too soon,
      // and find no such design.
      const deadline = Date.now() + PATIENCE
      let seen: string[] = []
      while (seen.join() !== '53px,59px' && Date.now() < deadline) {
        // oxlint-disable-next-line eslint/no-await-in-loop -- polling, one ask at a time
        seen = await draw(V2, 5000).catch(() => [])
      }
      assert.deepEqual(seen, ['53px', '59px'])
    })

    // Every way of drawing reads the one generated entry, so the second rule is asked live
    // only: these builds take the machine from the browser tests that time themselves.
    if (rule !== RULES['all but the config']) return

    it('styles a design and a proof built ahead', async () => {
      const draw = await serve(true)
      assert.deepEqual(await draw(V1), ['41px', '43px'])
      assert.deepEqual(await draw(PROOF), ['47px'])
    })

    it('styles an exported design, and an exported round', async () => {
      assert.deepEqual(await paddings(await exported(V1)), ['41px', '43px'])
      const round = await exported('basket/v1')
      assert.deepEqual(await paddings(round.frameLocator('iframe').first()), ['41px', '43px'])
    })
  })
}
