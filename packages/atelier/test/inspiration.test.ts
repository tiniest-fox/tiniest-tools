// # A study's references
//
// Gathering, approving, removing and reading them back, with a stand-in for the browser. What
// must hold whatever order two writers arrive in is tested with real processes.

import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, mock } from 'node:test'
import { promisify } from 'node:util'
import { isObject } from '@tiniestfox/kit/json'
import { hashFiles } from '../src/archive/contents.ts'
import { parseRecord } from '../src/archive/record.ts'
import { archive } from '../src/cli/archive.ts'
import { brief } from '../src/cli/brief.ts'
import { check } from '../src/cli/check.ts'
import { exportRound } from '../src/cli/export.ts'
import { history } from '../src/cli/history.ts'
import { type Capture, inspiration } from '../src/cli/inspiration.ts'
import { list } from '../src/cli/list.ts'
import { newStudy } from '../src/cli/new.ts'
import { note } from '../src/cli/note.ts'
import { pick } from '../src/cli/pick.ts'
import { prune } from '../src/cli/prune.ts'
import { read } from '../src/cli/read.ts'
import { restore } from '../src/cli/restore.ts'
import { shot } from '../src/cli/shot.ts'
import {
  addReference,
  type Reference,
  referencesOf,
  removeReference,
  setApproval,
} from '../src/lib/inspiration.ts'
import { addNotes, noteLines, readNotes } from '../src/lib/notes.ts'
import { discover, PKG_ROOT, roundDirFrom, type Study } from '../src/lib/paths.ts'
import { pictureOf } from '../src/lib/picture.ts'
import { hostRepo, memoryStore, printed, tmpDir, writeStudy } from './support.ts'

/** The start of a PNG of this size, which is all that is ever read of one. */
function png(width: number, height: number): Buffer {
  const bytes = Buffer.alloc(33)
  bytes.write('\x89PNG\r\n\x1a\n', 0, 'latin1')
  bytes.write('IHDR', 12, 'latin1')
  bytes.writeUInt32BE(width, 16)
  bytes.writeUInt32BE(height, 20)
  return bytes
}

/** Every site is a tall page, but for the one that turns visitors away. */
const capture: Capture = (url, words) =>
  Promise.resolve(
    url.includes('refuses')
      ? { picture: null, problem: 'the site answered 403' }
      : {
          picture: png(1440, 9000),
          problem: null,
          at: words === null || url.includes('hides') ? null : 0.4,
          cut: false,
          covered: url.includes('covers') ? 'a login dialog' : null,
        },
  )

/** Runs `atelier inspiration` with that stand-in, answering with what it printed. */
const run = (root: string, ...argv: string[]) => printed(() => inspiration(argv, root, capture))

/** A study as it is on disk now. */
const studyIn = (root: string, slug = 'checkout'): Study => {
  const found = discover(path.join(root, '.atelier')).find((one) => one.slug === slug)
  assert.ok(found !== undefined, `no study called ${slug}`)
  return found
}

/** One reference as it is on disk now. */
const one = (root: string, n: number): Reference => {
  const found = referencesOf(studyIn(root)).find((reference) => reference.n === n)
  assert.ok(found !== undefined, `no reference ${n}`)
  return found
}

/** The numbers in the set. */
const numbers = (root: string): number[] => studyIn(root).references.map(({ n }) => n)

/** A study with three references and no round: two captured, and one site that refused. */
async function gathered(config: unknown = {}): Promise<string> {
  const root = hostRepo('inspiration', config)
  await run(root, 'add', 'checkout', 'https://www.one.example/', '--line', 'Totals stay put')
  await run(root, 'add', 'checkout', 'https://refuses.example/', '--line', 'Cards scroll')
  await run(root, 'add', 'checkout', 'https://three.example/', '--line', 'One grid', '--at', 'Grid')
  return root
}

/** What the gallery does when the person adds a picture of their own. */
const personAdds = (root: string): number =>
  addReference(studyIn(root), {
    name: 'Mine',
    url: null,
    line: null,
    addedBy: 'you',
    at: null,
    words: null,
    picture: png(800, 600),
    problem: null,
    covered: null,
  })

describe('gathering', () => {
  it('starts a study from nothing, and keeps a site that refused', async () => {
    const root = tmpDir('fresh')
    await run(root, 'add', 'Checkout Flow', 'https://refuses.example/a', '--line', 'Look here')
    const [only] = referencesOf(studyIn(root, 'checkout-flow'))
    assert.equal(only?.problem, 'the site answered 403')
    assert.equal(only.url, 'https://refuses.example/a')
    assert.equal(only.line, 'Look here')
    assert.equal(only.approval, null)
  })

  it('takes a picture instead of a capture, and refuses what is not one', async () => {
    const root = await gathered()
    fs.writeFileSync(path.join(root, 'mine.png'), png(300, 200))
    fs.writeFileSync(path.join(root, 'bad.png'), '<svg/>')
    await run(root, 'picture', 'checkout', '2', 'mine.png')
    assert.equal(one(root, 2).picture?.width, 300)
    assert.equal(one(root, 2).problem, null)
    const bad = ['add', 'checkout', '--image', 'bad.png', '--line', 'x']
    await assert.rejects(run(root, ...bad), /not a PNG/)
    assert.deepEqual(numbers(root), [1, 2, 3])
  })

  it('keeps the picture somebody reacted to', async () => {
    const root = await gathered()
    fs.writeFileSync(path.join(root, 'new.png'), png(300, 200))
    await run(root, 'picture', 'checkout', '1', 'new.png')
    await run(root, 'approve', 'checkout', '3')
    await assert.rejects(run(root, 'picture', 'checkout', '3', 'new.png'), /it is approved/)
    assert.equal(one(root, 3).picture?.height, 9000)
  })

  it('says a picture is probably covered, and how to take it again, until it is', async () => {
    const root = hostRepo('covered', {})
    const url = 'https://covers.example/'
    const retake = 'atelier inspiration picture checkout 1'
    const added = await run(root, 'add', 'checkout', url, '--line', 'x')
    assert.match(added, /probably covered — a login dialog/)
    assert.ok(added.includes(`To take it again:  ${retake}\n`))

    assert.match(await run(root, 'picture', 'checkout', '1'), /probably covered/)
    const told = (await run(root, 'read', 'checkout')).replaceAll(/\s+/g, ' ')
    assert.ok(told.includes(`probably — a login dialog; look at it, then take it again: ${retake}`))
    const data = await run(root, 'read', 'checkout', '--json')
    assert.match(data, /"covered": "a login dialog"/)
    assert.ok(data.includes(`"retake": "${retake}"`))

    // An approved one keeps its picture, so it is not told to be taken again.
    await run(root, 'approve', 'checkout', '1')
    const kept = await run(root, 'read', 'checkout')
    assert.match(kept, /probably — a login dialog/)
    assert.doesNotMatch(kept, /inspiration picture/)
    await run(root, 'approve', 'checkout', '1', '--undo')

    fs.writeFileSync(path.join(root, 'mine.png'), png(300, 200))
    await run(root, 'picture', 'checkout', '1', 'mine.png')
    assert.doesNotMatch(await run(root, 'read', 'checkout'), /covered/)
  })

  it('keeps where the line points when its picture is taken again', async () => {
    const root = hostRepo('again', {})
    const url = 'https://covers.example/'
    await run(root, 'add', 'checkout', url, '--line', 'x', '--at', '30%')
    await run(root, 'add', 'checkout', url, '--line', 'x', '--at', 'Grid')
    // Words a dialog may have hidden the first time are looked for again too.
    await run(root, 'add', 'checkout', 'https://hides.example/', '--line', 'x', '--at', 'Late')
    assert.deepEqual(
      [1, 2, 3].map((n) => one(root, n).at),
      [0.3, 0.4, null],
    )

    // The command as `read` prints it, which says nothing of where.
    assert.match(await run(root, 'picture', 'checkout', '1'), /still about 30% down; --at moves it/)
    assert.equal(one(root, 1).at, 0.3)
    const asked: (string | null)[] = []
    const later: Capture = (_, words) => {
      asked.push(words)
      return Promise.resolve({
        picture: png(1440, 900),
        problem: null,
        at: 0.7,
        cut: false,
        covered: null,
      })
    }
    for (const n of ['2', '3']) {
      // oxlint-disable-next-line eslint/no-await-in-loop -- each is its own case
      await printed(() => inspiration(['picture', 'checkout', n], root, later))
    }
    assert.deepEqual(asked, ['Grid', 'Late'])
    assert.deepEqual([one(root, 2).at, one(root, 3).at], [0.7, 0.7])

    // A supplied picture cannot be searched, so it keeps the share of the way down.
    fs.writeFileSync(path.join(root, 'mine.png'), png(300, 200))
    assert.match(await run(root, 'picture', 'checkout', '2', 'mine.png'), /still about 70% down/)
    assert.equal(one(root, 2).at, 0.7)
    await run(root, 'picture', 'checkout', '2', 'mine.png', '--at', '10%')
    assert.deepEqual([one(root, 2).at, one(root, 2).words], [0.1, null])
  })

  it('says so when the words are not on the page the second time', async () => {
    const root = await gathered()
    const gone: Capture = () =>
      Promise.resolve({
        picture: png(1440, 900),
        problem: null,
        at: null,
        cut: false,
        covered: null,
      })
    const said = await printed(() => inspiration(['picture', 'checkout', '3'], root, gone))
    assert.match(said, /"Grid" was not found on it, so it opens at the top/)
  })

  it('reads a reference written before pictures could be called covered', async () => {
    const root = await gathered()
    const file = path.join(one(root, 1).dir, 'reference.json')
    const text = fs.readFileSync(file, 'utf8')
    const older = text.replace(/,\s*"covered": null/, '')
    assert.notEqual(older, text)
    fs.writeFileSync(file, older)
    assert.equal(one(root, 1).covered, null)
  })

  it('refuses a file address, a missing line and a round', async () => {
    const root = await gathered()
    await assert.rejects(run(root, 'add', 'checkout', 'file:///etc', '--line', 'x'), /web address/)
    await assert.rejects(run(root, 'add', 'checkout', 'https://a.example'), /--line/)
    await assert.rejects(run(root, 'read', 'checkout/v1'), /belong to a study/)
  })

  it('gives every one of several adds running at once its own number', async () => {
    const root = hostRepo('at-once', {})
    fs.writeFileSync(path.join(root, 'a.png'), png(10, 10))
    const bin = path.join(PKG_ROOT, 'bin', 'atelier.ts')
    const argv = ['inspiration', 'add', 'checkout', '--image', 'a.png', '--line', 'x']
    await Promise.all(
      Array.from({ length: 6 }, () =>
        promisify(execFile)(process.execPath, [bin, ...argv], { cwd: root }),
      ),
    )
    assert.deepEqual(numbers(root), [1, 2, 3, 4, 5, 6])
  })
})

describe('reading the set back', () => {
  it('has approved, not approved, and every note with its place on the picture', async () => {
    const root = await gathered()
    personAdds(root)
    await run(root, 'approve', 'checkout', '3')
    addNotes(one(root, 1), [
      { text: 'this row, not the header', state: { anchor: { spot: { x: 0.25, y: 0.6 } } } },
    ])
    await printed(() => Promise.resolve(note(['checkout', 'keep it calm'], root)))
    await printed(() => Promise.resolve(note(['checkout/inspiration/2', 'the footer'], root)))

    const text = await run(root, 'read', 'checkout')
    assert.match(
      text,
      /approved {2}· {2}2 ·[^]*3 {2}three\.example {2}· {2}approval recorded by the agent/,
    )
    assert.match(text, /4 {2}Mine {2}· {2}added by the person\n/)
    assert.match(text, /not approved {2}· {2}2 · leave out of the design; this is not a dislike/)
    assert.match(text, /none — the site answered 403/)
    assert.match(
      text.replaceAll(/\s+/g, ' '),
      /1 one\.example: \S+ this row, not the header — pinned 25% across and 60% down, at pixel 360,5400 of \S+-1\/picture\.png/,
    )
    assert.match(text, /the whole set: \S+ {2}keep it calm/)
    assert.match(text, /2 refuses\.example: \S+ {2}the footer/)
    assert.doesNotMatch(text, /reject/i)

    const said: unknown = JSON.parse(await run(root, 'read', 'checkout', '--json'))
    assert.partialDeepStrictEqual(said, {
      approved: [{ n: 3, at: 0.4, approval: { approved: true, by: 'agent' } }, { n: 4 }],
      notApproved: [
        { n: 1, notes: [{ pixel: { x: 360, y: 5400 } }] },
        { n: 2, picture: null },
      ],
      notes: [{ text: 'keep it calm' }],
    })
    // `brief` tells it in the same words.
    const told = await printed(() => brief(['checkout'], root))
    assert.match(told, /references only, no round yet/)
    assert.ok(told.includes(text.slice(text.indexOf('  approved'), text.indexOf('keep it calm'))))
  })

  it('says who took an approval back, and leaves the person’s own record alone', async () => {
    const root = await gathered()
    setApproval(one(root, 1), true, 'you')
    assert.match(await run(root, 'approve', 'checkout', '1'), /already approved/)
    assert.equal(one(root, 1).approval?.by, 'you')
    await run(root, 'approve', 'checkout', '1', '--undo')
    assert.match(await run(root, 'read', 'checkout'), /1 .*approval taken back by the agent/)
    await assert.rejects(run(root, 'approve', 'checkout', '2', '9'), /no reference 9/)
    assert.equal(one(root, 2).approval, null)
  })
})

describe('removing', () => {
  it('refuses what is approved, added by the person or has a note, and removes none', async () => {
    const root = await gathered()
    setApproval(one(root, 1), true, 'you')
    addNotes(one(root, 2), [{ text: 'hm' }])
    personAdds(root)
    // Taking the approval back does not make the person's own picture removable.
    setApproval(one(root, 4), false, 'you')
    for (const [n, why] of [
      ['1', /it is approved/],
      ['2', /it has a note/],
      ['4', /the person added it/],
    ] as const) {
      // oxlint-disable-next-line eslint/no-await-in-loop -- each is its own case
      await assert.rejects(run(root, 'remove', 'checkout', '3', n), why)
    }
    assert.deepEqual(numbers(root), [1, 2, 3, 4])
  })

  it('leaves the other numbers alone and never gives one out again', async () => {
    const root = await gathered()
    await run(root, 'remove', 'checkout', '3', '1')
    assert.deepEqual(numbers(root), [2])
    await run(root, 'add', 'checkout', 'https://four.example/', '--line', 'x')
    assert.deepEqual(numbers(root), [2, 4])
  })

  it('puts one back when the person approves it at that moment', async () => {
    const root = await gathered()
    const reference = one(root, 1)
    const rename = fs.renameSync
    let done = false
    const slow = mock.method(fs, 'renameSync', (from: string, to: string) => {
      if (!done && from === reference.dir) {
        done = true
        setApproval(reference, true, 'you')
      }
      rename(from, to)
    })
    try {
      assert.throws(() => removeReference(studyIn(root), reference), /it is approved/)
    } finally {
      slow.mock.restore()
    }
    assert.equal(one(root, 1).approval?.approved, true)
    // And the other way round, the person is told rather than ignored.
    const gone = one(root, 3)
    removeReference(studyIn(root), gone)
    assert.throws(() => setApproval(gone, true, 'you'), /no longer in the set/)
  })
})

describe('a study with no round', () => {
  it('is said to be one by every command that needs a round, never another study', async () => {
    const root = await gathered()
    writeStudy(root, '2026-01/older', { '2026-01-02-v1/a.tsx': 'export default () => null\n' })
    const only = /checkout has no round yet.*atelier new checkout/
    const commands: ((ref: string[]) => void | Promise<void>)[] = [
      (ref) => read(ref, root),
      (ref) => check(ref, root),
      (ref) => shot(ref, root),
      (ref) => exportRound(ref, root),
    ]
    for (const command of commands) {
      for (const ref of [[], ['checkout'], ['checkout/v1'], ['checkout/ledger']]) {
        // oxlint-disable-next-line eslint/no-await-in-loop -- each is its own case
        await assert.rejects(async () => command(ref), only)
      }
    }
    await assert.rejects(pick(['checkout'], root), only)
    await assert.rejects(brief(['checkout/v1'], root), only)
    const dir = path.join(root, '.atelier')
    assert.throws(() => roundDirFrom(dir, discover(dir), undefined), only)
    assert.throws(() => roundDirFrom(dir, discover(dir), 'checkout'), only)
  })

  it('is listed, and opens v1 beside its references', async () => {
    const root = await gathered()
    assert.match(await printed(() => Promise.resolve(list([], root))), /inspiration {2}3/)
    const said = await printed(() => Promise.resolve(newStudy(['checkout'], root)))
    assert.match(said, /round v1 of checkout, alongside 3 references/)
    const study = studyIn(root)
    assert.equal(study.latest?.name, 'v1')
    assert.equal(study.references.length, 3)
    await printed(() => Promise.resolve(note(['on the round'], root)))
    assert.equal(noteLines(study.latest).length, 1)
  })
})

/** Every note on a round here, which is where a misfiled one would be. The examples ship some. */
const onRounds = (root: string): string[] =>
  discover(path.join(root, '.atelier'))
    .filter(({ slug }) => !slug.startsWith('example-'))
    .flatMap(({ rounds }) => rounds.flatMap(noteLines))

describe('a set with every reference removed', () => {
  const ROUND = { '2026-12-01-v1/a.tsx': 'export default () => null\n' }

  /** A set given a note and then emptied, beside an older study with a round of its own. */
  async function emptied(withRound: boolean): Promise<string> {
    const root = await gathered({ archive: { bucket: 'acme-archive' } })
    writeStudy(root, '2026-01/older', { '2026-01-02-v1/a.tsx': 'export default () => null\n' })
    if (withRound) writeStudy(root, studyIn(root).id, ROUND)
    await printed(() => Promise.resolve(note(['checkout/inspiration', 'none of these'], root)))
    await run(root, 'remove', 'checkout', '1', '2', '3')
    return root
  }

  for (const withRound of [false, true]) {
    const how = withRound ? 'with a round' : 'with no round'

    it(`is still found, with its notes, ${how}`, async () => {
      const root = await emptied(withRound)
      assert.match(await run(root, 'read', 'checkout'), /0 references[^]*none of these/)
      assert.match(await printed(() => brief(['checkout'], root)), /the whole set: .*none of these/)
      assert.match(await printed(() => Promise.resolve(list([], root))), /inspiration {2}0/)
      assert.match(await printed(() => prune([], root)), withRound ? /1 round\n/ : /0 references/)
      await assert.rejects(prune(['checkout'], root), /only copy:[^]*inspiration/)
    })

    it(`takes a note on itself or refuses it, ${how}`, async () => {
      const root = await emptied(withRound)
      const say = (...argv: string[]) => printed(() => Promise.resolve(note(argv, root)))
      assert.match(
        await say('checkout/inspiration', 'darker'),
        /noted on \S+checkout\/inspiration\n/,
      )
      assert.equal(noteLines({ dir: path.join(studyIn(root).dir, 'inspiration') }).length, 2)
      for (const [argv, why] of [
        [['checkout/inspiration/2', 'x'], /no reference 2/],
        [['checkout/inspiration/two', 'x'], /no reference two/],
        [['checkout/inspiration'], /nothing to note/],
        [['older/inspiration', 'x'], /older has no references/],
        [['nowhere/inspiration', 'x'], /no study called "nowhere"/],
      ] as const) {
        // oxlint-disable-next-line eslint/no-await-in-loop -- each is its own case
        await assert.rejects(async () => say(...argv), why)
      }
      assert.deepEqual(onRounds(root), [])
    })

    it(`is archived with its notes, and restored, ${how}`, async () => {
      const root = await emptied(withRound)
      const { open } = memoryStore()
      const drawn = { html: null, missing: 'not drawn here', designs: [] }
      const render = () => Promise.resolve(withRound ? [drawn] : [])
      await printed(() => archive([studyIn(root).id], root, { open, render }))
      const other = hostRepo('clone', { archive: { bucket: 'acme-archive' } })
      const said: unknown = JSON.parse(
        await printed(() => history(['checkout', '--json'], other, open)),
      )
      assert.ok(isObject(said) && isObject(said['inspiration']))
      assert.deepEqual(said['inspiration']['references'], [])
      assert.match(String(said['inspiration']['notes']), /none of these/)
      await printed(() => restore(['checkout'], other, open))
      assert.match(await run(other, 'read', 'checkout'), /none of these/)
    })
  }

  it('is what a bare note means while it is the newest work and has no round', async () => {
    const root = await emptied(false)
    await printed(() => Promise.resolve(note(['start over'], root)))
    assert.deepEqual(onRounds(root), [])
    assert.match(await run(root, 'read', 'checkout'), /start over/)
    const opened = await printed(() => Promise.resolve(newStudy(['checkout'], root)))
    assert.match(opened, /v1 of checkout, alongside a set with no references left/)
  })

  it('is added to again in a later month, from the number after its last', async () => {
    const root = await emptied(false)
    const [month] = studyIn(root).id.split('/')
    const old = path.join(root, '.atelier', '2025-03')
    fs.mkdirSync(old)
    fs.renameSync(path.join(root, '.atelier', month ?? '', 'checkout'), path.join(old, 'checkout'))
    await run(root, 'add', 'checkout', 'https://four.example/', '--line', 'x')
    assert.equal(studyIn(root).id, '2025-03/checkout')
    assert.deepEqual(numbers(root), [4])
  })

  it('is one while only its numbers are left, and none once its folder is empty', async () => {
    const root = await gathered()
    await run(root, 'remove', 'checkout', '1', '2', '3')
    const { dir } = studyIn(root)
    assert.equal(noteLines({ dir: path.join(dir, 'inspiration') }).length, 0)
    // Written by hand, or before a number's file said its day.
    for (const n of ['1', '2', '3']) fs.writeFileSync(path.join(dir, 'inspiration/numbers', n), '')
    assert.ok(studyIn(root).created > 0)
    fs.rmSync(path.join(dir, 'inspiration/numbers'), { recursive: true })
    assert.ok(!discover(path.join(root, '.atelier')).some(({ slug }) => slug === 'checkout'))
  })
})

describe('keeping', () => {
  const ARCHIVED = { archive: { bucket: 'acme-archive' } }

  it('archives and restores every reference, and lists them without restoring', async () => {
    const root = await gathered(ARCHIVED)
    await run(root, 'approve', 'checkout', '1')
    addNotes(one(root, 3), [{ text: 'the grid', state: { anchor: { spot: { x: 0.5, y: 0.5 } } } }])
    const { id } = studyIn(root)
    const { open, objects } = memoryStore()
    // No stand-in for drawing: there is nothing to draw, so no browser may be started.
    await printed(() => archive([id], root, { open }))

    const other = hostRepo('clone', ARCHIVED)
    const text = await printed(() => history(['checkout'], other, open))
    assert.match(text, /references only/)
    assert.match(text, /1 {2}one\.example {2}· {2}approved, recorded by the agent/)
    assert.match(text, /3 {2}three\.example {2}· {2}not approved[^]*One grid[^]*the grid/)
    await assert.rejects(history(['checkout', '--open'], other, open), /only references/)

    await printed(() => restore(['checkout'], other, open))
    assert.deepEqual(hashFiles(studyIn(other).dir), hashFiles(studyIn(root).dir))
    const strip = (at: string) =>
      referencesOf(studyIn(at)).map(({ dir: _, picture, ...rest }) => [rest, picture?.height])
    assert.deepEqual(strip(other), strip(root))

    // A manifest from before there were references.
    const manifest = [...objects].find(([key]) => key.endsWith('manifest.json'))?.[1]
    const written: unknown = JSON.parse(manifest?.toString() ?? '')
    assert.ok(isObject(written) && delete written['inspiration'])
    assert.equal(parseRecord(JSON.stringify(written)).inspiration, null)
  })

  it('will not prune references that are only here', async () => {
    const root = await gathered()
    await assert.rejects(prune(['checkout'], root), /only copy:[^]*inspiration/)
    assert.match(await printed(() => prune([], root)), /checkout .* 3 references/)
    await printed(() => prune(['--derived'], root))
    assert.deepEqual(numbers(root), [1, 2, 3])
  })
})

it('exports a round with nothing of the set in it', { timeout: 120_000 }, async () => {
  const root = await gathered()
  const v1 = '2026-12-01-v1/ledger.tsx'
  writeStudy(root, studyIn(root).id, { [v1]: 'export default () => <p>Ledger</p>\n' })
  fs.symlinkSync(path.join(PKG_ROOT, 'node_modules'), path.join(root, 'node_modules'))
  addNotes(one(root, 1), [{ text: 'zebra-note' }])
  await printed(() => Promise.resolve(note(['checkout/inspiration', 'zebra-set-note'], root)))
  await Promise.all(
    [['checkout'], ['checkout', '--tweakable'], ['checkout/ledger']].map(async (argv, i) => {
      const out = path.join(root, `${i}.html`)
      await exportRound([...argv, '--out', out], root)
      const page = fs.readFileSync(out, 'utf8')
      assert.match(page, /Ledger/)
      // The flag the gallery draws the set's tab from; a design alone has no gallery round it.
      if (i < 2) assert.match(page, /inspiration["']?:\s*(?:false|!1)/)
      // Compared as a list, so a failure prints what was found and not a megabyte of page.
      const found = page.match(/.{0,40}(?:one\.example|Totals stay put|zebra-).{0,40}/gi)
      assert.deepEqual(found, null)
    }),
  )
})

it('keeps a pin with its own line when another process writes in between', () => {
  const dir = tmpDir('notes')
  const append = fs.appendFileSync
  const busy = mock.method(fs, 'appendFileSync', (file: string, text: string) => {
    append(file, '- 2026-12-29  from elsewhere\n')
    append(file, text)
  })
  try {
    addNotes({ dir }, [{ text: 'mine', state: { designId: 'a' } }])
  } finally {
    busy.mock.restore()
  }
  assert.match(noteLines({ dir })[1] ?? '', /mine/)
  assert.deepEqual(Object.keys(readNotes({ dir })), ['1'])
})

/** A JPEG made of these segments. */
const jpg = (...parts: Buffer[]): Buffer => Buffer.concat([Buffer.from([0xff, 0xd8]), ...parts])

it('measures a picture from its bytes, turned as its camera said', () => {
  const frame = Buffer.from([0xff, 0xc0, 0, 17, 8, 0, 100, 1, 44, 3])
  const exif = Buffer.from(
    'ffe1001e4578696600004d4d002a000000080001011200030000000100060000',
    'hex',
  )
  assert.deepEqual(pictureOf(jpg(frame)), { type: 'jpg', width: 300, height: 100 })
  assert.deepEqual(pictureOf(jpg(exif, frame)), { type: 'jpg', width: 100, height: 300 })
  assert.equal(pictureOf(Buffer.from('<svg/>')), null)
  assert.equal(pictureOf(Buffer.alloc(0)), null)
})
