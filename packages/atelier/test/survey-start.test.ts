// # A server that does not wait for its catalogue
//
// A survey of a large catalogue takes seconds, and the checker it runs on blocks whoever
// asks it. So what a start owes is held against a survey that will not finish until the test
// says so: the port opens, requests are answered, and the catalogue reaches a page already
// open once it is let go. Live and built, since each brings a page its catalogue its own way,
// and in a browser, since only an open page can show that it arrived.
//
// The survey is held by the host's own TypeScript, which the survey prefers: a stand-in that
// notes each session opened, blocks its thread until a file appears, and then is the real one.

import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { after, before, describe, it } from 'node:test'
import { pathToFileURL } from 'node:url'
import type { Browser } from 'playwright'
import { ensureInit } from '../src/cli/init.ts'
import { launch } from '../src/cli/manifest.ts'
import { startServer, type Started } from '../src/vite/server.ts'
import { tmpDir } from './support.ts'

/** How long the stand-in holds on for, so a server that does wait fails rather than hangs. */
const HELD = 20_000

/** The real checker, held: see the head of this file. */
function checker(root: string): string {
  const real = pathToFileURL(createRequire(import.meta.url).resolve('typescript/unstable/sync'))
  return `import fs from 'node:fs'
import { API as Real } from '${real.href}'
export * from '${real.href}'
export class API extends Real {
  constructor(options) {
    fs.appendFileSync(${JSON.stringify(path.join(root, 'sessions'))}, 'one\\n')
    const until = Date.now() + ${HELD}
    while (!fs.existsSync(${JSON.stringify(path.join(root, 'go'))}) && Date.now() < until) {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20)
    }
    if (Date.now() >= until) fs.writeFileSync(${JSON.stringify(path.join(root, 'gave-up'))}, '')
    super(options)
  }
}
`
}

/** A repository under test, and the hold on its surveys. */
type Host = {
  root: string
  dir: string
  write: (file: string, text: string) => void
  /** Let every survey finish, this one and those after it. */
  release: () => void
  /** How many surveys have begun. */
  sessions: () => number
}

/** A repository with one component in its catalogue, and its survey held. */
function host(name: string): Host {
  const root = tmpDir(name)
  ensureInit(root)
  const write = (file: string, text: string): void => {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
    fs.writeFileSync(path.join(root, file), text)
  }
  write('.atelier/atelier.config.json', '{ "catalogue": { "include": ["src/ui"] } }\n')
  write('tsconfig.json', '{ "compilerOptions": { "jsx": "react-jsx", "strict": true } }\n')
  write('src/ui/Badge.tsx', component('Badge'))
  write('node_modules/typescript/package.json', '{ "name": "typescript", "type": "module" }\n')
  write('node_modules/typescript/dist/api/sync/api.js', checker(root))
  for (const pkg of ['react', '@types/react']) {
    const link = path.join(root, 'node_modules', pkg)
    fs.mkdirSync(path.dirname(link), { recursive: true })
    fs.symlinkSync(fs.realpathSync(path.join('node_modules', pkg)), link)
  }
  return {
    root,
    dir: path.join(root, '.atelier'),
    write,
    release: () => write('go', ''),
    sessions: () => {
      const file = path.join(root, 'sessions')
      return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n').length : 0
    },
  }
}

/** A component's source, with one toggle to derive a knob from. */
function component(name: string): string {
  return `export function ${name}({ on = false }: { on?: boolean }) {\n  return <b>{on ? 1 : 0}</b>\n}\n`
}

/** Poll until it holds, or fail saying what never did. */
async function until(what: string, holds: () => boolean): Promise<void> {
  const deadline = Date.now() + HELD
  while (!holds()) {
    assert.ok(Date.now() < deadline, `never happened: ${what}`)
    // oxlint-disable-next-line eslint/no-await-in-loop -- polling, one look at a time
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
}

for (const mode of ['live', 'built'] as const) {
  describe(`a ${mode} gallery whose catalogue is still being surveyed`, () => {
    const at = host(`survey-${mode}`)
    let started: Started | undefined
    let browser: Browser | undefined

    before(async () => {
      browser = await launch()
    })
    after(async () => {
      at.release()
      await browser?.close()
      await started?.server.close()
    })

    const gallery = (): { url: string; browser: Browser } => {
      if (started === undefined || browser === undefined) throw new Error('never opened')
      return { url: started.url, browser }
    }

    it('opens its port and answers while the survey runs', async () => {
      const built = mode === 'built' ? { log: () => {} } : null
      started = await startServer({ dir: at.dir, port: 0, built })
      // Running, so what is answered below is answered beside it.
      await until('the survey began', () => at.sessions() > 0)
      const answer = await fetch(`${started.url}/__atelier/whoami`)
      assert.equal(answer.status, 200)
      assert.ok(!fs.existsSync(path.join(at.root, 'gave-up')), 'the answer waited for the survey')
    })

    it('draws an open page without the catalogue, then with it once surveyed', async () => {
      const { url } = gallery()
      const page = await gallery().browser.newPage({ viewport: { width: 390, height: 844 } })
      await page.goto(url)
      await page.locator('.at-phone__study').first().waitFor()
      const components = page.getByRole('button', { name: 'Components' })
      assert.equal(await components.count(), 0)

      // An address inside the catalogue has nothing to draw yet, so it waits for it.
      const entry = encodeURIComponent('src/ui/Badge#Badge')
      const frame = await gallery().browser.newPage()
      const opened = frame.goto(`${url}/frame.html?cat=${entry}`)

      at.release()
      await components.waitFor()
      await opened
      await frame.locator('html[data-atelier-ready]').waitFor({ state: 'attached' })
      assert.equal(await frame.locator('b').first().textContent(), '0')
      await frame.close()
      assert.equal(at.sessions(), 1, 'the start surveyed more than once')
    })

    it('surveys an edit once, and the open page follows it', async () => {
      const { url } = gallery()
      const page = await gallery().browser.newPage({ viewport: { width: 390, height: 844 } })
      await page.goto(`${url}/?cat=src/ui`)
      await page.getByRole('button', { name: /^Badge/ }).waitFor()
      at.write('src/ui/Chip.tsx', component('Chip'))
      await page.getByRole('button', { name: /^Chip/ }).waitFor()
      assert.equal(at.sessions(), 2)
    })
  })
}

describe('closing a server mid-survey', () => {
  it('does not wait for the survey', async () => {
    const at = host('survey-close')
    // Built, since a live one closed this early has Vite print its abandoned import scan.
    const started = await startServer({ dir: at.dir, port: 0, built: { log: () => {} } })
    await until('the survey began', () => at.sessions() > 0)
    const began = Date.now()
    await started.server.close()
    assert.ok(Date.now() - began < HELD / 2, 'the close waited for the survey')
  })
})

describe('atelier dev', () => {
  it('says it is starting before its gallery is up', async () => {
    const at = host('survey-line')
    const child = spawn(
      process.execPath,
      [path.resolve('bin/atelier.ts'), 'dev', '--port', '0', '--no-shot'],
      { cwd: at.root, stdio: ['ignore', 'pipe', 'ignore'] },
    )
    try {
      const said: string[] = []
      child.stdout.on('data', (chunk: Buffer) => said.push(chunk.toString()))
      await until('the gallery printed its address', () => said.join('').includes('http://'))
      const text = said.join('')
      assert.match(said[0] ?? '', /atelier {2}starting/)
      assert.doesNotMatch(said[0] ?? '', /http:/, 'the first line waited for the gallery')
      assert.ok(text.indexOf('starting') < text.indexOf('http://'))
    } finally {
      const gone = new Promise((resolve) => child.once('exit', resolve))
      child.kill('SIGTERM')
      await gone
    }
  })
})
