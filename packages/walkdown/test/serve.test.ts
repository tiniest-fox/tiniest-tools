import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { after, describe, it, mock } from 'node:test'
import { buildPage } from '../src/cli/build.ts'
import { check } from '../src/cli/check.ts'
import { rebuildOf, startServe } from '../src/cli/serve.ts'
import { readAssets } from '../src/html/page.ts'
import { EMBED_ID, EMBED_LIVE, type Embedded, readEmbedded } from '../src/record/embed.ts'
import { type Listing, readListing } from '../src/record/listing.ts'
import { LIVE_EVENTS, type Live, readLive } from '../src/record/live.ts'
import { serveIndex } from '../src/serve/index.ts'
import { PKG_ROOT } from '../src/lib/paths.ts'
import { type LiveServer, serveLive } from '../src/serve/live.ts'
import { UsageError } from '@tiniestfox/kit/errors'
import { fixtureHistory, fixtureRepo, git, minimalRecord, tmpDir, writeRecord } from './support.ts'

/*
 * `serve` end to end over a real port and a real watcher: a write to the record folder is
 * what the server answers, and an event is what the page reads.
 */

const running: LiveServer[] = []
after(async () => {
  await Promise.all(running.map((s) => s.stop()))
})

function get(port: number, at: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    http
      .get({ host: '127.0.0.1', port, path: at }, (res) => {
        let body = ''
        res.setEncoding('utf8')
        res.on('data', (c: string) => (body += c))
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body }))
      })
      .on('error', reject)
  })
}

/** The page's event stream, as a queue a test waits on for the event it expects. */
function listenTo(
  port: number,
  at = LIVE_EVENTS,
): { until: (want: (l: Live) => boolean) => Promise<Live>; count: () => number } {
  const seen: Live[] = []
  let count = 0
  const waiting: { want: (l: Live) => boolean; resolve: (l: Live) => void }[] = []
  let buffer = ''
  const offer = (live: Live): void => {
    const i = waiting.findIndex((w) => w.want(live))
    count += 1
    if (i < 0) seen.push(live)
    else waiting.splice(i, 1)[0]?.resolve(live)
  }
  http.get({ host: '127.0.0.1', port, path: at }, (res) => {
    res.setEncoding('utf8')
    res.on('data', (chunk: string) => {
      buffer += chunk
      let end = buffer.indexOf('\n\n')
      while (end >= 0) {
        const data = buffer.slice(0, end).replace(/^data: /, '')
        buffer = buffer.slice(end + 2)
        const live = readLive(JSON.parse(data))
        if (live === null) throw new Error(`not an event the page reads: ${data}`)
        offer(live)
        end = buffer.indexOf('\n\n')
      }
    })
  })
  return {
    count: () => count,
    until: (want) => {
      const i = seen.findIndex(want)
      if (i >= 0) return Promise.resolve(seen.splice(0, i + 1)[i] ?? assert.fail())
      return new Promise((resolve) => waiting.push({ want, resolve }))
    },
  }
}

/** The JSON element of a page, and whether it is marked live. */
function embedOf(html: string): { live: boolean; raw: unknown } {
  const m = new RegExp(
    `<script type="application/json" id="${EMBED_ID}" ([^>]*)>(.*?)</script>`,
    's',
  ).exec(html)
  if (m?.[1] === undefined || m[2] === undefined) throw new Error('no embedded element')
  return { live: m[1].includes(EMBED_LIVE), raw: JSON.parse(m[2]) }
}

const quietly = <T>(f: () => T): T => {
  const log = mock.method(console, 'log', () => {})
  try {
    return f()
  } finally {
    log.mock.restore()
  }
}

/** What `check --json` says about the record, as `check` prints it. */
function checked(record: string, repo: string): unknown {
  const lines: string[] = []
  const log = mock.method(console, 'log', (s: string) => lines.push(s))
  const code = process.exitCode
  try {
    check([record, '--repo', repo, '--json'])
  } finally {
    log.mock.restore()
    process.exitCode = code
  }
  const out: unknown = JSON.parse(lines.join('\n'))
  assert.ok(typeof out === 'object' && out !== null)
  return Reflect.get(out, 'diagnostics')
}

/** Whether the page's first hunk of `a.txt` holds the third commit's change. */
const changedAgain = (embedded: Embedded): boolean =>
  embedded.hunks.some((h) => h.id === 'a.txt#1' && h.lines.some((l) => l.includes('changed again')))

async function served(repoOf?: (repo: string) => string) {
  const { repo, commit } = fixtureRepo()
  const dir = tmpDir('serve')
  const record = writeRecord(dir, minimalRecord(commit))
  const index = path.join(record, 'index.md')
  const server = await serveLive({
    folder: record,
    assets: readAssets(),
    rebuild: rebuildOf(record, repoOf === undefined ? repo : repoOf(repo)),
    port: 0,
    tries: 0,
    settle: 30,
  })
  running.push(server)
  const edit = (from: string, to: string): void => {
    const text = fs.readFileSync(index, 'utf8')
    assert.ok(text.includes(from), `index.md has no ${from}`)
    fs.writeFileSync(index, text.replace(from, to))
  }
  return { repo, dir, record, head: commit, port: server.port, edit, events: listenTo(server.port) }
}

describe('serve', () => {
  it('serves the page build writes, marked live, and sends a new one on a save', async () => {
    const { repo, dir, record, port, edit, events } = await served()
    const first = await events.until((l) => l.ok)
    assert.ok(first.ok)

    const page = embedOf((await get(port, '/')).body)
    assert.equal(page.live, true)
    const built = quietly(() => buildPage({ record, repo, out: path.join(dir, 'page.html') }))
    // One preparation for both: the served page embeds exactly what the built page does.
    assert.deepEqual(page.raw, JSON.parse(JSON.stringify(built)))
    assert.equal(embedOf(fs.readFileSync(path.join(dir, 'page.html'), 'utf8')).live, false)

    edit('title: A change', 'title: A change, saved')
    const saved = await events.until((l) => l.ok && l.embedded.record.title === 'A change, saved')
    assert.ok(saved.ok)
    assert.equal(
      readEmbedded(embedOf((await get(port, '/')).body).raw)?.record.title,
      'A change, saved',
    )
  })

  it('sends check’s diagnostics for a save that breaks the record, keeps the last good page, and recovers', async () => {
    const { repo, record, port, edit, events } = await served()
    await events.until((l) => l.ok)

    edit('title: A change', 'titel: A change')
    const failing = await events.until((l) => !l.ok)
    assert.deepEqual(failing.diagnostics, checked(record, repo))
    assert.ok(failing.diagnostics.some((d) => d.message.includes('titel')))
    // A reload mid-failure still draws the last good record.
    assert.equal(readEmbedded(embedOf((await get(port, '/')).body).raw)?.record.title, 'A change')

    // A second failing save keeps the time the record first failed.
    edit('line: What it does.', 'line: What it does, still broken.')
    const still = await events.until(
      (l) => !l.ok && l.diagnostics.length === failing.diagnostics.length && l !== failing,
    )
    assert.equal(still.at, failing.at)

    edit('titel: A change', 'title: A change')
    const fixed = await events.until((l) => l.ok)
    assert.ok(fixed.ok)
    assert.equal(fixed.embedded.record.title, 'A change')
  })

  it('reads git again on every save, so a new commit named as head draws its hunks', async () => {
    const { repo, edit, events, head } = await served()
    const before = await events.until((l) => l.ok)
    assert.ok(before.ok)

    // `head` is a full SHA, so the record names the new commit; nothing watches the repository.
    const a = path.join(repo, 'a.txt')
    const lines = fs.readFileSync(a, 'utf8').split('\n')
    lines[0] = 'a line 1 changed again'
    fs.writeFileSync(a, lines.join('\n'))
    git(repo, ['commit', '-q', '-am', 'third'])
    const third = git(repo, ['rev-parse', 'HEAD']).trim()
    edit(`head: ${head}`, `head: ${third}`)

    const moved = await events.until((l) => l.ok && l.embedded.record.head === third)
    assert.ok(moved.ok)
    assert.equal(changedAgain(moved.embedded), true)
    assert.equal(changedAgain(before.embedded), false)
  })

  it('draws a repository git cannot read as one error, and keeps serving', async () => {
    const { port, events } = await served((repo) => path.join(repo, 'not-a-repo'))
    const failing = await events.until((l) => !l.ok)
    assert.deepEqual(
      failing.diagnostics.map((d) => [d.level, d.where]),
      [['error', null]],
    )
    const page = await get(port, '/')
    assert.equal(page.status, 200)
    // No version has passed, so the page holds no record yet.
    assert.equal(embedOf(page.body).raw, null)
    assert.equal((await get(port, '/nothing')).status, 404)
  })

  it('refuses two folders, a file, and a bare call where the repository has no records', async () => {
    const { repo } = fixtureRepo()
    await assert.rejects(startServe([repo, repo], repo), UsageError)
    await assert.rejects(
      startServe([path.join(repo, 'a.txt'), '--repo', repo], repo),
      /is not a record folder/,
    )
    await assert.rejects(startServe([], repo), /\.walkdowns is not a record folder/)
  })
})

/** The listing an index page embeds. */
async function listingAt(port: number): Promise<Listing> {
  const listing = readListing(embedOf((await get(port, '/')).body).raw)
  if (listing === null) throw new Error('the index embeds no listing')
  return listing
}

/** `.walkdowns/` in a fresh repository, holding a record for each date given. */
function walkdowns(...dates: string[]) {
  const { repo, commit } = fixtureRepo()
  const dir = path.join(repo, '.walkdowns')
  const add = (date: string, id: string, title = `Record ${id}`): string =>
    writeRecord(path.join(dir, date), { ...minimalRecord(commit), id, slug: id, title })
  const records = dates.map((d, i) => add(d, `r${i}`))
  return { repo, dir, commit, records, add }
}

describe('serve over a folder of records', () => {
  it('redraws only the record a save was to', async () => {
    const { repo, dir, records } = walkdowns('2026-10-01', '2026-10-02')
    const server = await serveIndex({
      folder: dir,
      label: '.walkdowns',
      assets: readAssets(),
      rebuildOf: (record) => rebuildOf(record, repo),
      port: 0,
      tries: 0,
      settle: 30,
    })
    running.push(server)
    const first = listenTo(server.port, `/2026-10-01/r0${LIVE_EVENTS}`)
    const second = listenTo(server.port, `/2026-10-02/r1${LIVE_EVENTS}`)
    await first.until((l) => l.ok)
    await second.until((l) => l.ok)

    const index = path.join(records[0] ?? assert.fail(), 'index.md')
    fs.writeFileSync(
      index,
      fs.readFileSync(index, 'utf8').replace('title: Record r0', 'title: Record r0, saved'),
    )
    await first.until((l) => l.ok && l.embedded.record.title === 'Record r0, saved')
    // Long past the settle, so a rebuild of the other record would have been sent by now.
    await new Promise((resolve) => setTimeout(resolve, 300))
    assert.equal(second.count(), 1)

    const page = embedOf((await get(server.port, '/2026-10-01/r0/')).body)
    assert.equal(page.live, true)
    assert.equal(readEmbedded(page.raw)?.record.title, 'Record r0, saved')
  })

  it('lists every record under .walkdowns/ when given nothing, newest first, with one added while it runs', async () => {
    const { repo, add } = walkdowns('2026-09-08', '2026-10-01')
    const sub = path.join(repo, 'src')
    const { served: server, label, one } = await startServe(['--port', '0'], sub)
    running.push(server)
    assert.equal(label, '.walkdowns')
    assert.equal(one, false)

    const before = await listingAt(server.port)
    assert.equal(before.folder, '.walkdowns')
    assert.deepEqual(
      before.records.map((r) => [r.group, r.path, r.title, r.failing]),
      [
        ['2026-10-01', '2026-10-01/r1', 'Record r1', false],
        ['2026-09-08', '2026-09-08/r0', 'Record r0', false],
      ],
    )

    add('2026-10-08', 'late')
    const later = await listingAt(server.port)
    assert.deepEqual(
      later.records.map((r) => r.path),
      ['2026-10-08/late', '2026-10-01/r1', '2026-09-08/r0'],
    )
    const late = await get(server.port, '/2026-10-08/late/')
    assert.equal(readEmbedded(embedOf(late.body).raw)?.record.title, 'Record late')
  })

  it('lists a failing record as failing, with its title, and redirects a record’s address to its slash', async () => {
    const { repo, add } = walkdowns('2026-10-01')
    add('2026-10-02', 'elsewhere')
    const elsewhere = path.join(repo, '.walkdowns', '2026-10-02', 'elsewhere', 'index.md')
    // A commit this repository does not have, as every record in this checkout's own .walkdowns/ names.
    fs.writeFileSync(
      elsewhere,
      fs.readFileSync(elsewhere, 'utf8').replace(/^head: .*$/m, `head: ${'deadbeef'.repeat(5)}`),
    )
    const { served: server } = await startServe(['--port', '0'], repo)
    running.push(server)

    const { records } = await listingAt(server.port)
    assert.deepEqual(
      records.map((r) => [r.path, r.title, r.failing, r.errors]),
      [
        ['2026-10-02/elsewhere', 'Record elsewhere', true, 1],
        ['2026-10-01/r0', 'Record r0', false, 0],
      ],
    )
    const bare = await get(server.port, '/2026-10-01/r0')
    assert.equal(bare.status, 308)
    assert.equal((await get(server.port, '/2026-10-01/nothing/')).status, 404)
  })

  it('serves the fixtures as the Orkestra process does, with orkestra-ts-78 listed as failing', async () => {
    const { served: server, label } = await startServe(
      ['packages/walkdown/fixtures', '--repo', fixtureHistory(), '--port', '0'],
      path.resolve(PKG_ROOT, '..', '..'),
    )
    running.push(server)
    assert.equal(label, 'packages/walkdown/fixtures')
    const { records } = await listingAt(server.port)
    assert.deepEqual(
      records.map((r) => [r.group, r.path, r.failing]),
      [
        [null, 'atlas', false],
        [null, 'compare', false],
        [null, 'decision', false],
        [null, 'evidence', false],
        [null, 'gallery', false],
        [null, 'guide', false],
        [null, 'guide-snapshot', false],
        [null, 'orkestra-ts-78', true],
        [null, 'orkestra-ts-91', false],
      ],
    )
  })
})
