// # Pictures that wait, and come back
//
// A picture follows its round's folder whatever the last build read of it, and a design that
// fails for something outside its folder is not marked as broken: it is taken again when that
// is put right. In a browser, since whether a design draws is what is in question.

import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createServer, type Server } from 'node:http'
import path from 'node:path'
import { after, describe, it } from 'node:test'
import { design, edit, library, linked, type Library, post, roundId, until } from './library.ts'
import { count, pause, photographed, pictured } from './photographed.ts'
import { tmpDir } from './support.ts'

const { gallery } = photographed()

const hosts: Server[] = []
after(() => {
  for (const one of hosts) one.close()
})

/** Every design marked as broken on disk. */
function marks({ dir }: Library): string[] {
  const folder = path.join(dir, '.cache/previews')
  if (!fs.existsSync(folder)) return []
  return fs
    .readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.failed'))
}

/** A stand-in for the host's own server: one fragment, whatever is asked for. */
const HOST = `(req, res) => res.end('<b>From the host</b>')`

/** Start that stand-in in this process, on a port. */
function host(port: number): Promise<Server> {
  const server = createServer((_req, res) => void res.end('<b>From the host</b>'))
  hosts.push(server)
  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => resolve(server))
  })
}

/** A port nothing is on. */
async function free(): Promise<number> {
  const server = await host(0)
  const at = server.address()
  await new Promise((resolve) => server.close(resolve))
  assert.ok(typeof at === 'object' && at !== null)
  return at.port
}

/** Two studies, the likelier one drawing a component of the host's, which `command` starts. */
function hosted(name: string, port: number, command: string): Library {
  const at = library(name, { studies: 2 })
  const remote = { url: `http://127.0.0.1:${port}/render`, command }
  at.write('atelier.config.json', JSON.stringify({ remoteComponent: remote }), 0)
  const drawn = `<RemoteComponent component="Button" />`
  const from = `import { RemoteComponent } from 'atelier'`
  at.write('2026-02/study-1/2026-02-01-v1/a.tsx', design('Study 1', from, drawn), 1)
  return at
}

// Both ways of serving at once: most of each is waiting for what should not happen.
describe('pictures that wait, and come back', { concurrency: 2 }, () => {
  for (const mode of ['live', 'built'] as const) {
    describe(`a ${mode} gallery's pictures`, { concurrency: false }, () => {
      it('follow files in the folder that no build reads', async () => {
        const at = library(`causes-folder-${mode}`, { studies: 1 })
        const round = '2026-02/study-1/2026-02-01-v1'
        const types = at.write(`${round}/types.ts`, 'export type Size = 1', 5)
        const text = design('Study 1', `import type { Size } from './types'\nexport type S = Size`)
        at.write(`${round}/a.tsx`, text, 5)
        const unused = path.join(path.dirname(types), 'unused.ts')
        await gallery(at.dir, mode)
        await until('the study was pictured', () => count(at.dir) === 1)

        for (const [what, change] of [
          ['a file read only for its types', () => edit(types, 'export type Size = 2')],
          ['a file nothing imports, added', () => edit(unused, 'export {}')],
          ['and removed', () => fs.rmSync(unused)],
        ] as const) {
          change()
          assert.equal(count(at.dir), 0, `still pictured after ${what}`)
          // oxlint-disable-next-line eslint/no-await-in-loop -- each edit on top of the last
          await until(`pictured again after ${what}`, () => count(at.dir) === 1)
        }
      })

      for (const [cause, breaks] of [
        ['a linked package', linked],
        ['atelier.ts', ({ dir }: Library) => path.join(dir, 'atelier.ts')],
      ] as const) {
        it(`come back once ${cause} is mended, having marked nothing`, async () => {
          const at = library(`causes-outside-${mode}`, { studies: 1 })
          const from = cause === 'atelier.ts' ? '' : `import { word } from '@acme/ui'`
          const drawn = from === '' ? '' : '{word}'
          at.write('2026-02/study-1/2026-02-01-v1/a.tsx', design('Study 1', from, drawn), 5)
          const file = breaks(at)
          const whole = fs.readFileSync(file, 'utf8')
          edit(file, 'export const = broken')

          const running = await gallery(at.dir, mode)
          const tries = (): number =>
            mode === 'live'
              ? running.taken.length
              : running.built.filter((line) => line.includes('failed')).length
          const once = mode === 'live' ? 2 : 1
          await until('it was tried', () => tries() === once)
          await pause(7000)
          assert.equal(tries(), once, 'tried over and over')
          assert.deepEqual(marks(at), [])

          const before = running.taken.length
          edit(file, whole)
          await until('it was pictured', () => count(at.dir) === 1)
          await pause(4000)
          assert.equal(running.taken.length, before + 1, 'taken more than once')
          assert.deepEqual(marks(at), [])
        })
      }

      it('wait for a host that is slow to come up', async () => {
        const port = await free()
        const go = path.join(tmpDir(`causes-go-${mode}`), 'go')
        const serves = `require('http').createServer(${HOST}).listen(${port}, '127.0.0.1')`
        // Up when the test says, however slow the machine is.
        const boots = `until [ -f '${go}' ]; do sleep 0.2; done; exec node -e "${serves}"`
        const at = hosted(`causes-slow-${mode}`, port, boots)
        const running = await gallery(at.dir, mode)
        await until('the other study was pictured', () => count(at.dir) === 1)
        assert.deepEqual([...new Set(running.taken)], [`${roundId(2)}/a`], 'did not wait')
        await pause(3000)
        assert.ok(!running.taken.includes(`${roundId(1)}/a`), 'tried before the host was up')
        edit(go, '')
        await until('the host’s was pictured', () => count(at.dir) === 2)
        assert.equal(running.taken.filter((id) => id.includes('study-1')).length, 1)
        assert.deepEqual(marks(at), [])
      })

      it('come back when a host that gave up is there after all', async () => {
        const port = await free()
        const at = hosted(`causes-late-${mode}`, port, 'exit 3')
        const running = await gallery(at.dir, mode)
        const tries = (): number => running.taken.filter((id) => id.includes('study-1')).length
        await until('it was tried', () => tries() === 2)
        await until('the other study was pictured', () => count(at.dir) === 1)
        await pause(7000)
        assert.equal(tries(), 2, 'tried over and over')
        assert.deepEqual(marks(at), [])
        await host(port)
        await until('the host’s was pictured', () => count(at.dir) === 2)
      })

      it('outlast the app breaking, and are taken again once it is mended', async () => {
        const at = library(`causes-app-${mode}`, { studies: 2, imports: true })
        const from = `import { later } from '../../../../src/later'`
        at.write('2026-02/study-2/2026-02-01-v1/a.tsx', design('Study 2', from, '{later}'), 20)
        const running = await gallery(at.dir, mode)
        await until('the sound study was pictured', () => count(at.dir) === 1)
        const first = pictured(at.dir)['study-1']
        await until('the other was tried', () =>
          mode === 'live'
            ? running.taken.filter((id) => id.includes('study-2')).length === 2
            : running.built.some((line) => line.includes('study-2/v1 failed')),
        )

        // Opened while the app is broken: what is there stays, and is not tried over and over.
        edit(at.app, 'export const label = ')
        // Live, in the browser, and once more to be sure; built, by the one build.
        const tries = (): number =>
          mode === 'live'
            ? running.taken.filter((id) => id.includes('study-1')).length
            : running.built.filter((line) => line.includes('study-1/v1 failed')).length
        const tried = tries() + (mode === 'live' ? 2 : 1)
        await post(running, '/__atelier/opened', { round: roundId(1) })
        await until('it was tried', () => tries() === tried)
        await pause(7000)
        assert.equal(tries(), tried, 'tried over and over')
        assert.equal(pictured(at.dir)['study-1'], first, 'the good picture went')
        assert.deepEqual(marks(at), [])

        edit(at.app, `export const label = 'Mended'\n`)
        await until('the mended study was pictured again', () => {
          const now = pictured(at.dir)['study-1']
          return now !== undefined && now !== first
        })
        // A file that was never there, so neither a build nor the watcher knew of it.
        edit(path.join(path.dirname(at.app), 'later.ts'), `export const later = 'Here'\n`)
        await until('the other was pictured', () => count(at.dir) === 2)
        assert.deepEqual(marks(at), [])
      })
    })
  }

  it('do not blame a design for what its neighbour in a build read', async () => {
    const at = library('causes-neighbour', { studies: 1 })
    edit(at.app, 'export const label = ')
    const from = `import { label } from '../../../../src/label'`
    at.write('2026-02/study-1/2026-02-01-v1/b.tsx', design('Beside', from, '{label}'), 5)
    const running = await gallery(at.dir, 'built')
    await until('the build failed', () => running.built.some((line) => line.includes('failed')))
    await pause(6000)
    assert.deepEqual(marks(at), [])
    edit(at.app, `export const label = 'Mended'\n`)
    const both = [`${roundId(1)}/a`, `${roundId(1)}/b`]
    await until('both were pictured', () => both.every((id) => running.taken.includes(id)))
  })
})
