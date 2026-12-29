// # What `atelier prune` will not delete
//
// A study whose only copy is the one on this disk. Each case is a way for that to be true, or
// to look true, over an archive in memory.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import type { OpenStore } from '@tiniestfox/kit/archive/shelf'
import { StoreError } from '@tiniestfox/kit/publish/private-store'
import type { Render } from '../src/archive/build.ts'
import { archive } from '../src/cli/archive.ts'
import { prune } from '../src/cli/prune.ts'
import { hostRepo, memoryStore, printed, writeStudy } from './support.ts'

const STUDY = '2026-12/checkout'
const V1 = '2026-12-01-v1'
const FILES = {
  [`${V1}/ledger.tsx`]: 'export default function Ledger() { return null }\n',
  [`${V1}/rail.tsx`]: 'export default function Rail() { return null }\n',
  [`${V1}/saved/ledger.json`]: '{"values":{"gap":8}}',
  [`${V1}/.shots/ledger.png`]: 'png',
  '2026-12-02-v2/ledger.tsx': 'export default function Second() { return null }\n',
}

/** Nothing drawn: what is compared is the source. */
const render: Render = (study) =>
  Promise.resolve(study.rounds.map(() => ({ html: null, missing: 'not drawn', designs: [] })))

/** An archive that must not be asked. */
const unasked: OpenStore = () => assert.fail('the archive was asked')

/** A new repository, so git ignores its studies, with one in it. */
function repo(config?: unknown): { root: string; home: string } {
  const root = hostRepo('prune', config)
  return { root, home: writeStudy(root, STUDY, FILES) }
}

/** Prunes with these arguments, answering with what was printed. */
const run = (root: string, open: OpenStore, ...argv: string[]) =>
  printed(() => prune(argv, root, open))

/** Commits everything, ignored or not, as a repository that keeps its studies in git has. */
function commit(root: string): void {
  execFileSync('git', ['-C', root, 'add', '-f', '.atelier/2026-12'])
  execFileSync('git', ['-C', root, '-c', 'user.email=ada@example.com', 'commit', '-qm', 'studies'])
}

describe('with no archive', () => {
  it('refuses a study, a round and a design git ignores, naming what would go', async () => {
    const { root, home } = repo({})
    for (const ref of ['checkout', 'checkout/v2', 'checkout/v1/ledger']) {
      // oxlint-disable-next-line eslint/no-await-in-loop -- each is its own case
      await assert.rejects(run(root, unasked, ref), /only copy:\n.*ledger\.tsx[^]*--force/)
    }
    assert.ok(Object.keys(FILES).every((file) => fs.existsSync(path.join(home, file))))
  })

  it('deletes it all the same with --force, asking nothing', async () => {
    const { root, home } = repo()
    await run(root, unasked, 'checkout', '--force')
    assert.ok(!fs.existsSync(home))
  })

  it('refuses in a folder that is not a repository, and before the first commit', async () => {
    const { root } = repo({})
    execFileSync('git', ['-C', root, 'add', '-f', '.atelier/2026-12'])
    await assert.rejects(run(root, unasked, 'checkout'), /only copy/)
    fs.rmSync(path.join(root, '.git'), { recursive: true })
    await assert.rejects(run(root, unasked, 'checkout'), /only copy/)
  })
})

describe('with the study in git', () => {
  it('deletes what is committed without asking the archive', async () => {
    const { root, home } = repo()
    commit(root)
    await run(root, unasked, 'checkout/v1/ledger')
    assert.ok(!fs.existsSync(path.join(home, V1, 'ledger.tsx')))
    await run(root, unasked, 'checkout')
    assert.ok(!fs.existsSync(home))
  })

  it('refuses an edit since the commit, staged, hidden from git or not', async () => {
    const { root } = repo({})
    commit(root)
    const at = `.atelier/${STUDY}/${V1}/rail.tsx`
    fs.writeFileSync(path.join(root, at), 'edited')
    const refused = () => assert.rejects(run(root, unasked, 'checkout'), /copy:\n +\S+rail\.tsx\n/)
    await refused()
    execFileSync('git', ['-C', root, 'add', '-f', at])
    await refused()
    execFileSync('git', ['-C', root, 'reset', '-q'])
    execFileSync('git', ['-C', root, 'update-index', '--assume-unchanged', at])
    await refused()
  })

  it('refuses an ignored file inside a committed study', async () => {
    const { root } = repo({})
    commit(root)
    writeStudy(root, STUDY, { [`${V1}/late.tsx`]: 'late' })
    await assert.rejects(run(root, unasked, 'checkout'), /copy:\n +\S+late\.tsx\n/)
  })

  it('finds the study in a repository whose root is further up', async () => {
    const { root } = repo({})
    const nested = path.join(root, 'web')
    fs.mkdirSync(nested)
    fs.renameSync(path.join(root, '.atelier'), path.join(nested, '.atelier'))
    execFileSync('git', ['-C', root, 'add', '-f', 'web'])
    execFileSync('git', ['-C', root, '-c', 'user.email=a@example.com', 'commit', '-qm', 'web'])
    fs.writeFileSync(path.join(nested, '.atelier', STUDY, V1, 'rail.tsx'), 'edited')
    await assert.rejects(run(nested, unasked, 'checkout'), /copy:\n +\S+rail\.tsx\n/)
    await run(nested, unasked, 'checkout/v2')
  })
})

describe('with the study archived', () => {
  /** A repository whose study is archived as it stands. */
  async function archived() {
    const made = repo()
    const held = memoryStore()
    await printed(() => archive([STUDY], made.root, { open: held.open, render }))
    return { ...made, ...held }
  }

  it('deletes what a record holds, a design, a round or all of it', async () => {
    const { root, home, open } = await archived()
    await run(root, open, 'checkout/v1/ledger')
    await run(root, open, 'checkout/v2')
    assert.deepEqual(fs.readdirSync(home), [V1])
    await run(root, open, 'checkout')
    assert.ok(!fs.existsSync(home))
  })

  it('refuses what changed since, and still deletes the round that did not', async () => {
    const { root, home, open } = await archived()
    writeStudy(root, STUDY, { [`${V1}/saved/ledger.json`]: '{"values":{"gap":9}}' })
    const says = /copy:\n +\S+ledger\.json\n +Keep it with `atelier archive 2026-12\/checkout`/
    await assert.rejects(run(root, open, 'checkout'), says)
    await assert.rejects(run(root, open, 'checkout/v1/ledger'), says)
    assert.ok(fs.existsSync(path.join(home, V1, 'ledger.tsx')))
    await run(root, open, 'checkout/v2')
  })

  it('refuses when the archive cannot be reached, saying why', async () => {
    const { root, home, open } = await archived()
    const offline: OpenStore = (config) => ({
      ...open(config),
      list: () => Promise.reject(new StoreError('offline', 'could not reach Cloudflare')),
    })
    await assert.rejects(run(root, offline, 'checkout'), /not be checked.*could not reach/)
    assert.ok(fs.existsSync(home))
  })

  it('refuses when the record has lost its source, or is of another study', async () => {
    const { root, objects, open } = await archived()
    writeStudy(root, '2026-12/basket', FILES)
    await assert.rejects(run(root, open, 'basket'), /only copy/)
    for (const key of objects.keys()) if (key.endsWith('.tar.gz')) objects.delete(key)
    await assert.rejects(run(root, open, 'checkout'), /only copy/)
  })

  it('refuses a design saved while the archive was being asked', async () => {
    const { root, open } = await archived()
    const slow: OpenStore = (config) => {
      const store = open(config)
      return {
        ...store,
        list: (prefix) => {
          writeStudy(root, STUDY, { [`${V1}/rail.tsx`]: 'saved just now' })
          return store.list(prefix)
        },
      }
    }
    await assert.rejects(run(root, slow, 'checkout'), /copy:\n +\S+rail\.tsx\n/)
  })
})

it('deletes a shipped example, which comes back, but not a choice saved in one', async () => {
  const { root } = repo({})
  const home = path.join(root, '.atelier', '2026-01', 'example-marketing')
  const [round] = fs.readdirSync(home)
  assert.ok(round !== undefined)
  fs.mkdirSync(path.join(home, round, 'saved'), { recursive: true })
  fs.writeFileSync(path.join(home, round, 'saved', 'mine.json'), '{}')
  await assert.rejects(run(root, unasked, 'example-marketing'), /copy:\n +\S+mine\.json\n/)
  fs.rmSync(path.join(home, round, 'saved', 'mine.json'))
  await run(root, unasked, 'example-marketing')
  assert.ok(!fs.existsSync(home))
})
