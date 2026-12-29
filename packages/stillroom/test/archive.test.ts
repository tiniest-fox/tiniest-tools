// # The archive, for experiments
//
// Whole experiments put away and brought back, over real git and a bucket in memory. What is
// asked is what a person relies on: nothing leaves before they agree, a record holds what they
// were shown and nothing hidden, and a clone that never had the experiment reads the same page.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import type http from 'node:http'
import path from 'node:path'
import { after, describe, it, mock } from 'node:test'
import type { OpenStore } from '@tiniestfox/kit/archive/shelf'
import { isObject } from '@tiniestfox/kit/json'
import { type PrivateStore, StoreError } from '@tiniestfox/kit/publish/private-store'
import { scratchDir } from '@tiniestfox/kit/scratch'
import { archive } from '../src/cli/archive.ts'
import { history } from '../src/cli/history.ts'
import { restore } from '../src/cli/restore.ts'
import { run as runCommand } from '../src/cli/run.ts'
import { take } from '../src/cli/take.ts'
import { ignoredConfig } from '../src/archive/config.ts'
import { type ExperimentRecord, EXPERIMENTS } from '../src/archive/record.ts'
import { listRecords, openShelf } from '../src/archive/shelf.ts'
import { checkExperiment } from '../src/experiment/check.ts'
import { readArchiveState } from '../src/experiment/leftout.ts'
import { ensureIgnored } from '../src/experiment/place.ts'
import { sizeOf } from '../src/page/lookups.ts'
import { PAGE_DIST } from '../src/lib/paths.ts'
import { archiveDesk } from '../src/serve/archive.ts'
import { createIndexServer } from '../src/serve/server.ts'
import { EXPERIMENT, GOLD, repoWith, snapshot } from './support.ts'

// ## A repository, a remote and a bucket

/** Runs git in a repository, throwing what it said when it fails. */
const git = (at: string, ...args: string[]): string =>
  execFileSync('git', ['-C', at, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })

/** Every ref of a repository but its branches. */
const refsOf = (at: string): string[] =>
  git(at, 'for-each-ref', '--format=%(refname)')
    .split('\n')
    .filter((ref) => ref.startsWith('refs/stillroom/'))

/** An empty repository to push to, at an address ending in `acme/<name>.git`. */
function bareRemote(name = 'shop'): string {
  const at = path.join(scratchDir('stillroom-remote'), 'acme', `${name}.git`)
  execFileSync('git', ['init', '-q', '--bare', at])
  return at
}

/** A checkout whose `origin` is that remote, with an archive setting and some experiments. */
function checkout(origin: string, setting: unknown, files: Record<string, string> = {}): string {
  const root = repoWith(files)
  git(root, 'remote', 'add', 'origin', origin)
  git(root, 'config', 'user.name', 'Ada')
  configure(root, setting)
  return root
}

/** Writes the archive setting. */
function configure(root: string, setting: unknown): void {
  ensureIgnored(root)
  fs.writeFileSync(
    path.join(root, '.experiments/stillroom.config.json'),
    JSON.stringify({ archive: setting }),
  )
}

/** A bucket in memory. */
function memory(): { objects: Map<string, Buffer>; open: OpenStore } {
  const objects = new Map<string, Buffer>()
  const store: PrivateStore = {
    prepare: () => Promise.resolve(),
    list: (prefix) => Promise.resolve([...objects.keys()].filter((key) => key.startsWith(prefix))),
    get: (key) => Promise.resolve(objects.get(key) ?? null),
    put: (key, body) => {
      objects.set(key, body)
      return Promise.resolve()
    },
  }
  return { objects, open: () => store }
}

/** What a command printed, or what it was refused with, after what it had printed. */
async function said(work: () => Promise<void>): Promise<string> {
  const lines: string[] = []
  const log = mock.method(console, 'log', (line = '') => void lines.push(line))
  try {
    await work()
  } catch (err) {
    lines.push(`refused: ${err instanceof Error ? err.message : String(err)}`)
  } finally {
    log.mock.restore()
  }
  return lines.join('\n')
}

/** An experiment's folder in a checkout. */
const experiment = (root: string, name = 'mite'): string => path.join(root, '.experiments', name)

/** An experiment's files without times, and without what is never in a record. */
const recorded = (dir: string): Record<string, string> =>
  Object.fromEntries(
    Object.entries(snapshot(dir))
      .filter(([file]) => !file.split('/').some((p) => p.startsWith('.') || p === '__pycache__'))
      .map(([file, text]) => [file, text.slice(text.indexOf(':') + 1)]),
  )

const HIDDEN = {
  'mite/.responses/ab.json': '{"secret":"cached"}',
  'mite/label/take-1/.env': 'KEY=hunter2',
  'mite/label/take-1/__pycache__/code.pyc': 'compiled',
}
const REFS = { in: 'refs' }
const BUCKET = { bucket: 'acme-data', account: 'acc-1' }

// ## Every place

describe('an experiment in each place', () => {
  for (const [kind, setting] of [
    ['this clone', { in: 'local' }],
    ['pushed refs', REFS],
    ['a bucket', BUCKET],
  ] as const) {
    it(`is stored, listed and restored from ${kind}, and never written over`, async () => {
      const { open } = memory()
      const root = checkout(bareRemote(), setting, { ...EXPERIMENT, ...HIDDEN })
      fs.chmodSync(path.join(experiment(root), 'label/take-1/code.py'), 0o755)
      const was = recorded(experiment(root))
      if (kind !== 'this clone') await said(() => archive(['mite', '--confirm'], root, open))
      const inHand = [git(root, 'status', '--porcelain'), git(root, 'ls-files', '-s')]
      const before = snapshot(experiment(root))
      assert.match(await said(() => archive(['mite'], root, open)), /archived {2}mite@\d{4}-/)
      assert.deepEqual([git(root, 'status', '--porcelain'), git(root, 'ls-files', '-s')], inHand)
      assert.deepEqual(snapshot(experiment(root)), before)

      const [record] = (await listRecords(openShelf(root, { open }))).records
      assert.ok(record !== undefined)
      assert.deepEqual(record.files.map((f) => f.path).toSorted(), Object.keys(was).toSorted())
      assert.deepEqual(
        record.stages.map(({ id, tone }) => [id, tone]),
        [
          ['label', 'kept'],
          ['score', 'unrun'],
        ],
      )
      assert.match(await said(() => history([], root, open)), /mite@\S+ .*Ada +1 of 2 +Reader/)

      assert.match(await said(() => restore(['mite'], root, open)), /never writes over/)
      assert.deepEqual(snapshot(experiment(root)), before)
      fs.rmSync(experiment(root), { recursive: true })
      await said(() => restore(['mite'], root, open))
      assert.deepEqual(recorded(experiment(root)), was)
      const mode = fs.statSync(path.join(experiment(root), 'label/take-1/code.py')).mode
      assert.equal(mode & 0o111, 0o111)
      assert.deepEqual(fs.readdirSync(path.join(root, '.experiments/.cache')), [])
    })
  }

  it('stores an unchanged table once, however often it is archived to refs', async () => {
    const origin = bareRemote()
    const root = checkout(origin, REFS, EXPERIMENT)
    await said(() => archive(['mite', '--confirm'], root))
    await said(() => archive(['mite'], root))
    const file = path.join(experiment(root), 'label/take-1/take.yaml')
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('labelled 3', 'labelled all 3'))
    await said(() => archive(['mite'], root))
    const [one, two] = refsOf(origin)
      .filter((ref) => /^refs\/stillroom\/records\/.*\/shop\/mite\//.test(ref))
      .map((ref) => git(origin, 'ls-tree', '-r', ref).trim().split('\n'))
    assert.ok(one !== undefined && two !== undefined)
    const changed = two.filter((line) => !one.includes(line)).map((line) => line.split('\t')[1])
    assert.deepEqual(changed, ['files/label/take-1/take.yaml', 'manifest.json'])
  })
})

// ## Agreement

/**
 * How the screen says each thing a manifest holds, by where it is there. A field with no entry
 * fails: say it on the screen, in `alsoSays`, and then here.
 */
const SAID: Record<string, (value: unknown) => string> = {
  format: (v) => `format ${String(v)}, the version of the record’s layout`,
  'experiment.name': (v) => `${String(v)} · `,
  'experiment.title': (v) => `title ${String(v)}`,
  'repository.owner': (v) => `repository ${String(v)}/`,
  'repository.name': (v) => `/${String(v)} title`,
  commit: (v) => `commit ${String(v)} — the ID`,
  archived: () => 'time when it was archived',
  by: (v) => `archived by ${String(v)} — the git name`,
  'stages[].id': (v) => `${String(v)}, `,
  'stages[].title': (v) => `, ${String(v)}: `,
  'stages[].tone': (v) => (v === 'kept' ? ': has a kept take' : ': not started'),
  'stages[].current': (v) => (v === true ? ', being worked on' : ''),
  'files[].path': (v) => `· ${String(v)} `,
  'files[].hash': () => 'SHA-256 hash',
  'files[].size': (v) => ` ${sizeOf(Number(v))}`,
  'files[].executable': () => 'whether it can be run',
  'leftOut[].path': (v) =>
    `each name and size is sent · what is in the file stays here · ${String(v)} `,
  'leftOut[].size': (v) => `stories.csv ${sizeOf(Number(v))}`,
  fingerprint: () => 'one hash of them all',
}

/** Every value in some JSON, with where it is; an entry of a list is `[]`, whichever it is. */
const leaves = (value: unknown, at = ''): [string, unknown][] => {
  if (Array.isArray(value)) return value.flatMap((one: unknown) => leaves(one, `${at}[]`))
  if (!isObject(value)) return [[at, value]]
  return Object.entries(value).flatMap(([key, one]) =>
    leaves(one, at === '' ? key : `${at}.${key}`),
  )
}

/** Holds each screen to all that a stored manifest says. */
function announced(manifestText: string, screens: readonly string[]): void {
  const found = leaves(JSON.parse(manifestText))
  // Each entry is met too, so a list that came out empty cannot pass by saying nothing.
  assert.deepEqual([...new Set(found.map(([at]) => at))].toSorted(), Object.keys(SAID).toSorted())
  for (const screen of screens) {
    const words = screen.replaceAll(/\s+/g, ' ')
    for (const [at, value] of found) {
      const expected = SAID[at]?.(value) ?? at
      assert.ok(words.includes(expected), `${at} is sent and not announced: "${expected}"`)
    }
  }
}

describe('leaving this machine', () => {
  it('waits for a person to agree to that experiment and that remote', async () => {
    const [origin, other] = [bareRemote(), bareRemote('elsewhere')]
    const root = checkout(origin, REFS, {
      ...EXPERIMENT,
      ...Object.fromEntries(
        Object.entries(EXPERIMENT).map(([file, text]) => [file.replace('mite', 'moth'), text]),
      ),
    })
    const asked = await said(() => archive(['mite'], root))
    assert.match(asked, /stories\.csv {2}\d+ B {2}— {2}story, readers, note/)
    assert.match(asked, /inputs\/prompt\.json/)
    assert.match(asked, /stdout\.log/)
    assert.match(asked, /refused: nothing was sent, because nobody has agreed to mite going to/)
    assert.deepEqual(refsOf(origin), [])

    assert.match(await said(() => archive(['mite', '--confirm'], root)), /Agreed: every record/)
    assert.deepEqual(refsOf(origin), [])
    await said(() => archive(['mite'], root))
    assert.equal(refsOf(origin).length, 2)

    // Another experiment, this one renamed, and this one going elsewhere.
    assert.match(await said(() => archive(['moth'], root)), /nobody has agreed to moth/)
    fs.cpSync(experiment(root), experiment(root, 'mote'), { recursive: true })
    assert.match(await said(() => archive(['mote'], root)), /nobody has agreed to mote/)
    git(root, 'remote', 'set-url', 'origin', other)
    assert.match(await said(() => archive(['mite'], root)), /nobody has agreed to mite/)
    assert.equal(refsOf(origin).length, 2)
    assert.deepEqual(refsOf(other), [])
  })

  it('waits for a bucket too, and asks again for another account', async () => {
    const { objects, open } = memory()
    const root = checkout(bareRemote(), BUCKET, EXPERIMENT)
    assert.match(await said(() => archive(['mite'], root, open)), /nobody has agreed/)
    const shelf = openShelf(root, { open, storing: { dir: experiment(root), name: 'mite' } })
    await assert.rejects(shelf.store.prepare(), /nobody has agreed/)
    assert.equal(objects.size, 0)
    await said(() => archive(['mite', '--confirm'], root, open))
    configure(root, { ...BUCKET, account: 'acc-2' })
    assert.match(await said(() => archive(['mite'], root, open)), /nobody has agreed/)
    assert.equal(objects.size, 0)
    configure(root, { bucket: 'acme-data' })
    assert.match(await said(() => archive(['mite'], root, open)), /name the bucket's Cloudflare/)
  })

  it('tells the person everything the manifest will say, in both places', async () => {
    const { objects, open } = memory()
    const origin = bareRemote()
    const root = checkout(origin, REFS, EXPERIMENT)
    fs.chmodSync(path.join(experiment(root), 'label/take-1/code.py'), 0o755)

    const out = ['--leave-out', 'label/take-1/exhibits/stories.csv']
    const asked = [await said(() => archive(['mite', ...out], root))]
    asked.push(await said(() => archive(['mite', '--confirm'], root)))
    await said(() => archive(['mite'], root))
    const [ref = ''] = refsOf(origin)
    announced(git(origin, 'show', `${ref}:manifest.json`), asked)

    configure(root, BUCKET)
    const again = [await said(() => archive(['mite'], root, open))]
    again.push(await said(() => archive(['mite', '--confirm'], root, open)))
    await said(() => archive(['mite'], root, open))
    const key = [...objects.keys()].find((one) => one.endsWith('manifest.json')) ?? ''
    announced(objects.get(key)?.toString('utf8') ?? '', again)
  })

  it('needs no agreement in this clone, and does not carry one into a restored copy', async () => {
    const root = checkout(bareRemote(), REFS, EXPERIMENT)
    await said(() => archive(['mite', '--confirm'], root))
    await said(() => archive(['mite'], root))
    fs.rmSync(experiment(root), { recursive: true })
    await said(() => restore(['mite'], root))
    assert.match(await said(() => archive(['mite'], root)), /nobody has agreed/)
    configure(root, { in: 'local' })
    assert.match(await said(() => archive(['mite'], root)), /archived {2}mite@/)
    assert.match(await said(() => archive(['mite', '--confirm'], root)), /needs no agreement/)
  })

  it('refuses a link, which could lead to a file nobody was shown', async () => {
    const root = checkout(bareRemote(), { in: 'local' }, EXPERIMENT)
    fs.symlinkSync('/etc/hostname', path.join(experiment(root), 'label/take-1/inputs/host.txt'))
    assert.match(await said(() => archive(['mite'], root)), /inputs\/host\.txt is a link/)
  })
})

// ## What was left out, wherever it goes

const CUSTOMERS = 'label/take-1/inputs/customers.csv'
const ROWS = 'name,mail\nSECRETROW,x@y\n'

/** What a test asks of one agreed experiment and the place it goes. */
type Destination = {
  run: (...args: string[]) => Promise<string>
  sent: () => string
  newest: () => Promise<ExperimentRecord | undefined>
}

/** Archives, and finds the edited file named, and its rows nowhere at the destination. */
const holds = async ({ run, sent, newest }: Destination, file: string): Promise<void> => {
  assert.match(await run(), /archived {2}mite@/)
  assert.ok((await newest())?.leftOut.some((one) => one.path === file) === true)
  assert.match(sent(), /labelled 3 stories/)
  assert.doesNotMatch(sent(), /SECRETROW/)
}

describe('contents a person was told stay here', () => {
  const places = [
    ['a pushed ref', REFS],
    ['a bucket', BUCKET],
  ] as const
  /** An experiment agreed to with its customers left out, and everything its destination holds. */
  const agreedWithout = async (setting: object) => {
    const { objects, open } = memory()
    const origin = bareRemote()
    const root = checkout(origin, setting, { ...EXPERIMENT, [`mite/${CUSTOMERS}`]: ROWS })
    const run = (...args: string[]): Promise<string> =>
      said(() => archive(['mite', ...args], root, open))
    await run('--leave-out', CUSTOMERS)
    await run('--confirm')
    // Every object, reachable or not, unpacked.
    const sent = (): string =>
      setting === REFS
        ? git(origin, 'cat-file', '--batch-all-objects', '--batch', '--unordered')
        : [...objects].map(([key, body]) => `${key}\n${body.toString('utf8')}`).join('\n')
    const move = (to: string): void =>
      fs.renameSync(path.join(experiment(root), CUSTOMERS), path.join(experiment(root), to))
    const newest = async () => (await listRecords(openShelf(root, { open }))).records.at(0)
    return { root, open, run, sent, move, newest }
  }
  const copyForward = (root: string): Promise<string> =>
    said(() => {
      take(['mite/label/take-2'], root)
      return Promise.resolve()
    })
  const edit = (root: string, file: string): void =>
    fs.appendFileSync(path.join(experiment(root), file), 'SECRETROW2,z@y\n')
  const COPY = 'label/take-2/inputs/customers.csv'
  const MOVED = 'label/take-1/inputs/people.csv'

  for (const [place, setting] of places) {
    for (const archivedFirst of [false, true]) {
      const when = archivedFirst ? 'after a first archive' : 'before any archive'
      it(`stay when take copies the file, ${when}, going to ${place}`, async () => {
        const { root, open, run, sent, newest } = await agreedWithout(setting)
        if (archivedFirst) assert.match(await run(), /archived {2}mite@/)
        await copyForward(root)
        const told = await run()
        assert.match(told, /archived {2}mite@/)
        assert.match(told, /left out {2}label\/take-2\/inputs\/customers\.csv/)
        assert.match(await run('--confirm'), /Agreed already/)
        assert.match(
          (await run('--confirm')).replaceAll(/\s+/g, ' '),
          /A copy made and edited outside stillroom’s commands, .* counts as a new file and would be sent.* anything a run’s own code writes from one/,
        )
        assert.match(await run('--confirm'), /stays here\s+· .*\s+· label\/take-2\/inputs/)
        assert.deepEqual(
          (await newest())?.leftOut.map((one) => one.path),
          [CUSTOMERS, COPY],
        )
        assert.match(sent(), /labelled 3 stories/)
        assert.doesNotMatch(sent(), /SECRETROW/)

        fs.rmSync(experiment(root), { recursive: true })
        assert.match(await said(() => restore(['mite'], root, open)), /archived {2}label\/take-2/)
        const { view } = checkExperiment(experiment(root), 'mite')
        const copy = view.stages.at(0)?.takes.find((one) => one.id === 'take-2')
        assert.deepEqual(copy?.leftOut, ['inputs/customers.csv'])
      })

      it(`stay when the file is renamed, ${when}, going to ${place}`, async () => {
        const { run, sent, move, newest } = await agreedWithout(setting)
        if (archivedFirst) assert.match(await run(), /archived {2}mite@/)
        move(MOVED)
        assert.match(await run(), /left out {2}label\/take-1\/inputs\/people\.csv/)
        assert.deepEqual(
          (await newest())?.leftOut.map((one) => one.path),
          [MOVED],
        )
        assert.match(sent(), /labelled 3 stories/)
        assert.doesNotMatch(sent(), /SECRETROW/)
      })
    }

    describe(`stay once a file holding them is edited, going to ${place}`, () => {
      it('a renamed file, copied by take', async () => {
        const made = await agreedWithout(setting)
        made.move(MOVED)
        await copyForward(made.root)
        edit(made.root, 'label/take-2/inputs/people.csv')
        edit(made.root, MOVED)
        await holds(made, 'label/take-2/inputs/people.csv')
        // Its contents are let go; what the edited copies hold now was never agreed to.
        await made.run('--put-back', CUSTOMERS)
        await made.run('--confirm')
        await holds(made, MOVED)
      })

      it('a renamed file, seen by a run', async () => {
        const made = await agreedWithout(setting)
        made.move(MOVED)
        const step = `steps:\n  - script: "echo '{}'"\n    writes: made\n`
        fs.writeFileSync(path.join(experiment(made.root), 'label/take-1/pipeline.yaml'), step)
        const quiet = mock.method(console, 'error', () => undefined)
        await runCommand(['mite/label/take-1'], made.root)
        quiet.mock.restore()
        process.exitCode = 0
        edit(made.root, MOVED)
        await holds(made, MOVED)
      })

      it('a file a run moved before it failed', async () => {
        const made = await agreedWithout(setting)
        const moving = `mv $STILLROOM_TAKE/inputs/customers.csv $STILLROOM_TAKE/inputs/people.csv; exit 1`
        const step = `steps:\n  - script: "${moving}"\n    writes: made\n`
        fs.writeFileSync(path.join(experiment(made.root), 'label/take-1/pipeline.yaml'), step)
        const quiet = mock.method(console, 'error', () => undefined)
        await runCommand(['mite/label/take-1'], made.root)
        quiet.mock.restore()
        process.exitCode = 0
        edit(made.root, MOVED)
        await holds(made, MOVED)
      })

      // Each refusal comes from a different place, and the copy is known before any of them.
      const refusals: [string, (root: string) => () => void][] = [
        [
          'a file that has to be sent holding the same',
          (root) => {
            const seed = path.join(experiment(root), 'label/take-1/seed.txt')
            fs.writeFileSync(seed, ROWS)
            return () => fs.rmSync(seed)
          },
        ],
        [
          'a link',
          (root) => {
            const link = path.join(experiment(root), 'aaa')
            fs.symlinkSync('/etc/hostname', link)
            return () => fs.rmSync(link)
          },
        ],
        [
          'a config that does not read',
          (root) => {
            configure(root, { in: 'nowhere' })
            return () => configure(root, setting)
          },
        ],
      ]
      for (const [why, spoil] of refusals) {
        it(`a copy, seen by an archive refused over ${why}`, async () => {
          const made = await agreedWithout(setting)
          const at = (file: string): string => path.join(experiment(made.root), file)
          fs.copyFileSync(at(CUSTOMERS), at(MOVED))
          const mend = spoil(made.root)
          assert.match(await made.run(), /refused: /)
          mend()
          edit(made.root, MOVED)
          await holds(made, MOVED)
        })
      }
    })

    it(`go to ${place} only once put back and agreed to again`, async () => {
      const { root, run, sent, move } = await agreedWithout(setting)
      await copyForward(root)
      move(MOVED)
      assert.match(await run('--put-back', MOVED), /nobody has agreed/)
      assert.match(await run(), /nobody has agreed/)
      assert.doesNotMatch(sent(), /SECRETROW/)
      await run('--confirm')
      assert.doesNotMatch(await run(), /left out/)
      assert.match(sent(), /SECRETROW/)
    })

    it(`are not sent to ${place} in a file that has to be there`, async () => {
      const { root, run, sent } = await agreedWithout(setting)
      fs.writeFileSync(path.join(experiment(root), 'label/take-1/seed.txt'), ROWS)
      const refused = await run()
      assert.match(
        refused,
        /label\/take-1\/seed\.txt, which cannot be left out: it is the take’s code/,
      )
      assert.doesNotMatch(refused, /archived {2}mite@/)
      assert.doesNotMatch(sent(), /SECRETROW/)
      assert.match(await run('--put-back', 'label/take-1/seed.txt'), /nobody has agreed/)
    })
  }

  it('are every version stillroom saw, and a copy take made stays once it is edited', async () => {
    const { root, run, sent, move } = await agreedWithout(REFS)
    const at = (file: string): string => path.join(experiment(root), file)
    fs.writeFileSync(at(CUSTOMERS), `${ROWS}SECRETROW2,z@y\n`)
    await copyForward(root)
    fs.appendFileSync(at(COPY), 'SECRETROW3,z@y\n')
    move(MOVED)
    fs.writeFileSync(at('label/take-1/inputs/old.csv'), ROWS)
    assert.match(await run(), /archived {2}mite@/)
    assert.doesNotMatch(sent(), /SECRETROW/)
  })

  it('are what a run last wrote, when its table is left out and then moved', async () => {
    const { root, run, sent } = await agreedWithout(REFS)
    const at = (file: string): string => path.join(experiment(root), 'label/take-1', file)
    const make = async (row: string): Promise<void> => {
      fs.writeFileSync(
        at('pipeline.yaml'),
        `steps:\n  - script: "echo '{\\"i\\": \\"${row}\\"}'"\n    writes: made\n`,
      )
      const quiet = mock.method(console, 'error', () => undefined)
      await runCommand(['mite/label/take-1'], root)
      quiet.mock.restore()
    }
    await make('first')
    await run('--leave-out', 'label/take-1/exhibits/made.jsonl')
    // The words a step runs are code, and code is sent; only what it wrote is looked for.
    await make('second')
    const written = fs.readFileSync(at('exhibits/made.jsonl'), 'utf8')
    assert.match(written, /second/)
    fs.renameSync(at('exhibits/made.jsonl'), at('exhibits/moved.jsonl'))
    assert.match(await run(), /left out {2}label\/take-1\/exhibits\/moved\.jsonl/)
    assert.ok(!sent().includes(written))
  })

  it('match no empty file, which holds nothing', async () => {
    const { root, run, newest } = await agreedWithout(REFS)
    for (const file of ['inputs/none.csv', 'empty.py']) {
      fs.writeFileSync(path.join(experiment(root), 'label/take-1', file), '')
    }
    assert.match(await run('--leave-out', 'label/take-1/inputs/none.csv'), /archived {2}mite@/)
    assert.ok((await newest())?.files.some((one) => one.path === 'label/take-1/empty.py') === true)
  })

  it('are learnt from a file remembered before hashes, or asked about once it is gone', async () => {
    for (const isGone of [false, true]) {
      // oxlint-disable-next-line eslint/no-await-in-loop -- one at a time reads clearer
      const { root, run, sent, move } = await agreedWithout(REFS)
      const state = path.join(experiment(root), '.archive.json')
      const { agreed } = readArchiveState(experiment(root))
      const old = { agreed, leftOut: [{ path: CUSTOMERS, size: ROWS.length }] }
      fs.writeFileSync(state, JSON.stringify(old))
      if (isGone) move(MOVED)
      else
        fs.copyFileSync(path.join(experiment(root), CUSTOMERS), path.join(experiment(root), MOVED))
      // oxlint-disable-next-line eslint/no-await-in-loop -- one at a time reads clearer
      const told = await run()
      assert.match(told, isGone ? /nothing says what it held/ : /left out {2}.*people\.csv/)
      assert.doesNotMatch(sent(), /SECRETROW/)
      if (!isGone) continue
      // oxlint-disable-next-line eslint/no-await-in-loop -- one at a time reads clearer
      assert.match(await run('--put-back', CUSTOMERS), /people\.csv[^]*nobody has agreed/)
    }
  })
})

// ## Too large

const BIG = 'label/take-1/exhibits/stories.csv'

/** A checkout with a limit the gold experiment is over until `stories.csv` is left out. */
function overLimit(setting: object = { in: 'local' }): string {
  const rows = Array.from({ length: 3000 }, (_, i) => `story-${i},${i},yes`).join('\n')
  return checkout(
    bareRemote(),
    { ...setting, limitMB: 0.02 },
    {
      ...GOLD,
      'mite/label/take-1/exhibits/stories.csv': `story,readers,verdict\n${rows}\n`,
      'mite/label/take-1/overview.yaml':
        'cards:\n  - {kind: table, title: Stories, of: stories.csv}\n',
      'mite/results.yaml':
        'cards:\n  - {kind: bar, title: Verdicts, of: label/kept/stories.csv, by: verdict}\n',
    },
  )
}

describe('a record over the limit', () => {
  it('is refused with its largest named, and goes once some are left out', async () => {
    const root = overLimit()
    const refused = await said(() => archive(['mite'], root))
    assert.match(refused, /the limit is 0\.0 MB|the limit is/)
    assert.match(refused, new RegExp(`KB {2}${BIG.replaceAll('.', '\\.')}`))
    assert.doesNotMatch(refused, /take\.yaml/)
    assert.match(
      await said(() => archive(['mite', '--leave-out', 'label/take-1/take.yaml'], root)),
      /cannot be left out/,
    )
    assert.match(await said(() => archive(['mite', '--leave-out', BIG], root)), /left out {2}label/)
    // Remembered, so the next one does not ask.
    assert.match(await said(() => archive(['mite'], root)), /archived {2}mite@/)
    assert.match(await said(() => history(['mite'], root)), /left out {2}· {2}not in the archive/)
  })

  it('asks a person again when a file they were told stays here is put back', async () => {
    const root = overLimit(REFS)
    await said(() => archive(['mite', '--leave-out', BIG], root))
    await said(() => archive(['mite', '--confirm'], root))
    configure(root, REFS)
    assert.match(await said(() => archive(['mite', '--put-back', BIG], root)), /nobody has agreed/)
  })

  it('says what is absent wherever a copy would draw it, and in that copy’s own record', async () => {
    const root = overLimit()
    await said(() => archive(['mite', '--leave-out', BIG], root))
    fs.rmSync(experiment(root), { recursive: true })
    await said(() => restore(['mite'], root))
    const { get, close } = await indexOf(root)
    after(close)
    const told = /was left out of the record this copy came from/
    for (const route of ['api/overview?take=label/take-1', 'api/results']) {
      // oxlint-disable-next-line eslint/no-await-in-loop -- one at a time reads clearer
      assert.match((await get(`mite/${route}`)).text, told)
    }
    const rows = await get('mite/api/rows?take=label/take-1&exhibit=stories.csv')
    assert.equal(rows.status, 410)
    assert.match(rows.text, told)
    assert.equal((await get('mite/api/counts?take=label/take-1')).text, '{}')
    assert.match(
      (await get('mite/api/experiment')).text,
      /"name":"stories.csv",[^}]*"leftOut":true/,
    )
    const { problems } = checkExperiment(experiment(root), 'mite')
    assert.deepEqual(
      problems.filter(({ level }) => level === 'error'),
      [],
    )

    await said(() => archive(['mite'], root))
    const { records } = await listRecords(openShelf(root))
    assert.deepEqual(
      records.map((one) => one.leftOut.map((file) => file.path)),
      [[BIG], [BIG]],
    )
  })

  it('compares no left-out input with another take’s, and draws a gold set’s absence', async () => {
    const root = checkout(bareRemote(), { in: 'local' }, GOLD)
    await said(() =>
      archive(
        [
          'mite',
          '--leave-out',
          'label/take-1/inputs/labels.csv',
          '--leave-out',
          'label/gold-1/exhibits/gold.csv',
          '--leave-out',
          'label/take-1/runs/1/stdout.log',
        ],
        root,
      ),
    )
    fs.rmSync(experiment(root), { recursive: true })
    await said(() => restore(['mite'], root))
    const { get, close } = await indexOf(root)
    after(close)
    assert.match(
      (await get('mite/api/changes?take=label/take-1')).text,
      /"inputs\/labels\.csv":\{"status":"left out"/,
    )
    assert.match(
      (await get('mite/api/log?take=label/take-1&run=1')).text,
      /"leftOut":\["stdout.log"\]/,
    )
    const rows = await get('mite/api/rows?take=label/take-1&exhibit=stories.csv')
    assert.match(rows.text, /"gold":null/)
    assert.match((await get('mite/api/experiment')).text, /"answer":"verdict","leftOut":true/)
  })
})

// ## From a clone that never had it

/** The index `open` serves over a checkout, asked by path. */
async function indexOf(root: string, open?: OpenStore) {
  const server: http.Server = createIndexServer({
    dir: path.join(root, '.experiments'),
    pageDir: PAGE_DIST,
    archive: archiveDesk(root, open),
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const at = server.address()
  const base = `http://127.0.0.1:${typeof at === 'object' && at !== null ? at.port : 0}/`
  return {
    get: async (route: string) => {
      const res = await fetch(base + route)
      return { status: res.status, text: await res.text() }
    },
    close: () => void server.close(),
  }
}

describe('a clone that never had the experiment', () => {
  it('lists it on the index and reads the same page, adding nothing to its own', async () => {
    const origin = bareRemote()
    const root = checkout(origin, REFS, GOLD)
    await said(() => archive(['mite', '--confirm'], root))
    await said(() => archive(['mite'], root))

    const clone = path.join(scratchDir('stillroom-clone'), 'clone')
    execFileSync('git', ['clone', '-q', origin, clone], { stdio: 'ignore' })
    configure(clone, REFS)
    const [mine, theirs] = [await indexOf(root), await indexOf(clone)]
    after(mine.close)
    after(theirs.close)

    const here: unknown = JSON.parse((await mine.get('api/archive')).text)
    assert.ok(typeof here === 'object' && here !== null && 'kept' in here)
    assert.deepEqual(here.kept, { mite: true })
    const seen = (await theirs.get('api/archive')).text
    const [, href = ''] = /"href":"([^"]+)"/.exec(seen) ?? []
    assert.match(href, /^~archive\/mite\/\d{4}-\d{2}-\d{2}T\d{9}Z\/$/)
    // The list brought the manifest and nothing else.
    assert.equal(fs.existsSync(path.join(clone, '.experiments/.cache')), false)

    assert.match((await theirs.get(href)).text, /data-indexed="true"/)
    const routes = [
      'api/rows?take=label/take-1&exhibit=stories.csv&lens=big',
      'api/counts?take=label/take-1',
      'api/profile?take=label/take-1&exhibit=stories.csv',
      'api/file?take=label/take-1&file=code.py',
      'api/log?take=label/take-1&run=1',
      'api/changes?take=label/take-1',
    ]
    const answers = await Promise.all(
      routes.map(async (route) => [
        await mine.get(`mite/${route}`),
        await theirs.get(href + route),
      ]),
    )
    for (const [one, other] of answers) {
      assert.equal(one?.status, 200)
      assert.deepEqual(other, one)
    }
    assert.match(
      (await theirs.get(`${href}api/experiment`)).text,
      /"past":\{"ref":"mite@.*"by":"Ada"/,
    )
    assert.equal((await theirs.get('api/experiments')).text, '[]')
    assert.deepEqual(fs.readdirSync(path.join(clone, '.experiments')).toSorted(), [
      '.cache',
      '.gitignore',
      'stillroom.config.json',
    ])
    assert.equal(
      (await theirs.get('~archive/mite/2020-01-01T000000000Z/api/experiment')).status,
      404,
    )
    assert.equal((await theirs.get('~archive/../mite/')).status, 404)
  })

  it('says why there is nothing to list, and lists what is here all the same', async () => {
    const root = checkout(bareRemote(), REFS, EXPERIMENT)
    const state = async (open?: OpenStore): Promise<string> => {
      const { get, close } = await indexOf(root, open)
      try {
        assert.match((await get('api/experiments')).text, /"name":"mite"/)
        const [, found = ''] = /"state":"([^"]+)"/.exec((await get('api/archive')).text) ?? []
        return found
      } finally {
        close()
      }
    }
    assert.equal(await state(), 'ready')
    configure(root, { in: 'refs', remote: 'http://127.0.0.1:1/acme/data.git' })
    assert.equal(await state(), 'offline')
    configure(root, BUCKET)
    const out: OpenStore = () => ({
      ...memory().open({ in: 'r2', bucket: 'b', account: null }),
      list: () => Promise.reject(new StoreError('logged-out', 'log in')),
    })
    assert.equal(await state(out), 'logged-out')
    configure(root, { in: 'nowhere' })
    assert.equal(await state(), 'refused')
    fs.rmSync(path.join(root, '.experiments/stillroom.config.json'))
    assert.equal(await state(), 'not-set-up')
  })
})

// ## Reading a manifest, and the config

/** A record's manifest, holding one file. */
const manifest = (file: string): string =>
  JSON.stringify({
    format: 1,
    experiment: { name: 'mite', title: 'Mite' },
    repository: { owner: 'acme', name: 'shop' },
    archived: '2026-12-01T09:00:00.000Z',
    by: 'Ada',
    stages: [],
    files: [{ path: file, hash: 'x', size: 1 }],
    leftOut: [],
    fingerprint: 'x',
  })

describe('what other people write', () => {
  it('names no file outside the experiment, and none stillroom keeps for itself', () => {
    assert.equal(EXPERIMENTS.parse(manifest('label/stage.yaml')).files.length, 1)
    for (const file of ['../x', '/etc/x', 'a/../../x', '.archive.json', 'a/.git/config', 'a\\b']) {
      assert.throws(() => EXPERIMENTS.parse(manifest(file)), /"path" cannot be/)
    }
  })

  it('is not kept when a file is not the one the manifest names', async () => {
    const { objects, open } = memory()
    const root = checkout(bareRemote(), BUCKET, EXPERIMENT)
    await said(() => archive(['mite', '--confirm'], root, open))
    await said(() => archive(['mite'], root, open))
    for (const key of objects.keys()) {
      if (key.endsWith('stories.csv')) objects.set(key, Buffer.from('story\nswapped\n'))
    }
    fs.rmSync(experiment(root), { recursive: true })
    assert.match(await said(() => restore(['mite'], root, open)), /does not match the record/)
    assert.equal(fs.existsSync(experiment(root)), false)
  })
})

describe('the config file', () => {
  it('is carried by git from a new folder, and an old one is told the line to add', () => {
    const root = checkout(bareRemote(), REFS)
    assert.equal(ignoredConfig(root), null)
    fs.writeFileSync(path.join(root, '.experiments/.gitignore'), '*\n')
    assert.match(ignoredConfig(root) ?? '', /add to \.experiments\/\.gitignore: {2}!stillroom/)
    fs.writeFileSync(path.join(root, '.gitignore'), '/.experiments/\n')
    assert.match(ignoredConfig(root) ?? '', /in \.gitignore, replace "\/\.experiments\/"/)
  })

  it('refuses a setting it does not know, by name', async () => {
    const root = checkout(bareRemote(), { in: 'local', limit: 5 }, EXPERIMENT)
    assert.match(await said(() => archive(['mite'], root)), /no setting "archive\.limit"/)
  })
})
