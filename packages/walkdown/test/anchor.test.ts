import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { after, describe, it, mock } from 'node:test'
import { pathToFileURL } from 'node:url'
import { launch } from '../src/audit/launch.ts'
import { buildPage } from '../src/cli/build.ts'
import { checkRecord, codeOf } from '../src/cli/check.ts'
import { publishedPage } from '../src/cli/publish.ts'
import { hunksOf } from '../src/git/hunks.ts'
import { coverage } from '../src/record/coverage.ts'
import { formatProblem } from '../src/record/problems.ts'
import { RecordHeader } from '../src/record/schema.ts'
import { parseHunkRef } from '../src/record/walk.ts'
import type { BodyBlock, FoldedHunk } from '../src/view/model.ts'
import { buildView } from '../src/view/model.ts'
import { renderText } from '../src/view/text.ts'
import type { LooseRecord } from './support.ts'
import {
  at,
  FIXTURE_BASE,
  fixtureRepo,
  flat,
  git,
  minimalRecord,
  tmpDir,
  topPage,
  writeRecord,
} from './support.ts'

/*
 * What a record anchors to: a diff, `base..head`, or a snapshot, `head` alone, and source
 * references to files at `head`. The fixture repository's `a.txt` is forty lines at its
 * second commit, `a line 1` to `a line 40` with lines 5 and 31 changed.
 */

const quietly = <T>(f: () => T): T => {
  const log = mock.method(console, 'log', () => {})
  try {
    return f()
  } finally {
    log.mock.restore()
  }
}

/** Every problem `check --repo` finds, errors and warnings both, as it prints them. */
function checked(repo: string, folder: string): { errors: string[]; warnings: string[] } {
  const loaded = checkRecord(folder)
  assert.ok(loaded.ok, JSON.stringify(loaded.problems.map(formatProblem)))
  const problems = [
    ...loaded.problems,
    ...coverage(loaded.record, loaded.sources, codeOf(repo, loaded.record)),
  ]
  const of = (level: string) => problems.filter((p) => p.level === level).map(formatProblem)
  return { errors: of('error'), warnings: of('warning') }
}

function viewOf(repo: string, folder: string) {
  const loaded = checkRecord(folder)
  assert.ok(loaded.ok)
  const code = codeOf(repo, loaded.record)
  return buildView(
    loaded.record,
    [...code.hunks, ...code.sources],
    Object.fromEntries(loaded.payloads),
  )
}

/** A snapshot of the fixture repository's second commit: `minimalRecord` without a diff. */
function snapshot(head: string): LooseRecord {
  const { base: _b, before: _be, after: _a, prs: _p, ...rest } = minimalRecord(head)
  return rest
}

const snippetOn = (blocks: readonly BodyBlock[]): FoldedHunk[] =>
  blocks.flatMap((b) => (b.kind === 'snippet' ? b.code : []))

/** A reference as `parseHunkRef` takes it apart: whether it is source, its id and its ranges. */
const partsOf = (raw: string) => {
  const r = parseHunkRef(raw)
  return [r.source, r.id, r.ranges]
}

describe('a reference', () => {
  it('is a hunk id with a `#n`, and a source reference without one', () => {
    assert.deepEqual(partsOf('a.txt#2:1-3'), [false, 'a.txt#2', [{ from: 1, to: 3 }]])
    assert.deepEqual(partsOf('src/a.ts'), [true, 'src/a.ts', null])
    assert.deepEqual(partsOf('src/a.ts:82-92,95'), [
      true,
      'src/a.ts',
      [
        { from: 82, to: 92 },
        { from: 95, to: 95 },
      ],
    ])
    // A `#` not followed by a hunk's number is part of the path.
    assert.deepEqual(partsOf('docs/c#.md:2'), [true, 'docs/c#.md', [{ from: 2, to: 2 }]])
  })

  it('is refused by the schema when it is neither', () => {
    const header = { ...minimalRecord('f'.repeat(40)), code: ['a b.txt', 'a.txt:x'] }
    const { id: _id, claims: _c, ...fields } = header
    const parsed = RecordHeader.safeParse({ ...fields, claims: ['one'] })
    assert.equal(parsed.success, false)
    assert.deepEqual(
      parsed.error.issues.map((i) => i.path.join('.')),
      ['code.0', 'code.1'],
    )
  })
})

describe('source references', () => {
  const { repo, commit } = fixtureRepo()

  it('resolve to the file at head, numbered as the file numbers it, with no diff', () => {
    const record = snapshot(commit)
    record.body = [
      { type: 'snippet', code: ['a.txt:30-32'] },
      { type: 'snippet', code: ['src/b.txt'] },
    ]
    record.claims = record.claims.map(({ id, title, line }) => ({ id, title, line: line ?? '' }))
    const folder = writeRecord(tmpDir('source'), record)
    assert.deepEqual(checked(repo, folder), { errors: [], warnings: [] })
    const [range, whole] = snippetOn(topPage(viewOf(repo, folder)).body)
    assert.ok(range?.state === 'read' && whole?.state === 'read')
    assert.deepEqual(range.source, { sha: commit, whole: false })
    assert.deepEqual(
      range.runs.flat().map((l) => [l.kind, l.new, l.text]),
      [
        ['context', 30, 'a line 30'],
        ['context', 31, 'a line 31 changed'],
        ['context', 32, 'a line 32'],
      ],
    )
    assert.deepEqual(whole.source, { sha: commit, whole: true })
    assert.equal(whole.runs.flat().length, 6)
    // `read` says the commit where the page's switch would be, and a whole file's path alone.
    const text = flat(renderText(viewOf(repo, folder)))
    assert.ok(text.includes(`  Code · a.txt L30–32 · @ ${commit.slice(0, 7)}\n`), text)
    assert.ok(text.includes(`  Code · src/b.txt · @ ${commit.slice(0, 7)}\n`), text)
  })

  it('are errors from check --repo past the end of their file, or to a file head lacks', () => {
    const record = minimalRecord(commit)
    at(record.claims, 0).code = ['a.txt:39-41', 'gone.txt', 'src', 'a.txt:40']
    const folder = writeRecord(tmpDir('source-missing'), record)
    assert.deepEqual(checked(repo, folder).errors, [
      'one/index.md:5  code[0]: a.txt has 40 lines; the slice 39-41 is outside them',
      'one/index.md:6  code[1]: no text file gone.txt at this commit',
      'one/index.md:7  code[2]: no text file src at this commit',
    ])
  })

  it('take annotations and key lines by the file’s own numbers, in a diff record', () => {
    const record = minimalRecord(commit)
    record.claims.push({
      id: 'c',
      title: 'Code',
      line: 'Shows code.',
      body: [
        { type: 'snippet', code: ['a.txt:28-33'], annotations: [{ lines: '31', claim: 'n' }] },
        {
          type: 'flow',
          steps: ['x', 'y'],
          code: { x: { lines: ['a.txt:1-6'], key: ['a.txt:5'] } },
        },
      ],
      claims: [
        { id: 'n', title: 'N', line: 'n.' },
        { id: 'x', title: 'X', line: 'x.' },
        { id: 'y', title: 'Y', line: 'y.' },
      ],
    })
    const folder = writeRecord(tmpDir('source-diff'), record)
    const { errors } = checked(repo, folder)
    assert.deepEqual(errors, [])
    const view = viewOf(repo, folder)
    const c = view.pages.find((p) => p.id === 'c')
    assert.ok(c !== undefined)
    const annotated = c.body.find((b) => b.kind === 'snippet')
    assert.ok(annotated?.kind === 'snippet')
    assert.deepEqual(
      annotated.annotations.map((a) => a.tag),
      ['L31'],
    )
  })
})

describe('a diff record', () => {
  it('written before its pull request checks and builds, its own files outside its diff', () => {
    const { repo, commit } = fixtureRepo()
    // The record is committed after `head`, as it is when it ships inside its own PR.
    const folder = writeRecord(path.join(repo, '.walkdowns'), {
      ...minimalRecord(commit),
      prs: [],
    })
    git(repo, ['add', '-A'])
    git(repo, ['commit', '-q', '-m', 'the record'])
    const { errors } = checked(repo, folder)
    assert.deepEqual(errors, [])
    const out = path.join(tmpDir('pre-pr'), 'page.html')
    const embedded = quietly(() => buildPage({ record: folder, repo, out }))
    assert.ok(embedded.files !== undefined)
    assert.ok(!embedded.files.some((f) => f.startsWith('.walkdowns/')), embedded.files.join(', '))
    assert.ok(fs.existsSync(out))
  })

  it('across two pull requests merged in a row resolves ids from both, and links both', () => {
    const { repo, commit: first } = fixtureRepo()
    // A second pull request after the first: one more line on `src/b.txt`, which the first changed too.
    fs.appendFileSync(path.join(repo, 'src', 'b.txt'), 'b line 7\n')
    fs.writeFileSync(path.join(repo, 'later.txt'), 'later\n')
    git(repo, ['add', '-A'])
    git(repo, ['commit', '-q', '-m', 'second pull request'])
    const head = git(repo, ['rev-parse', 'HEAD']).trim()
    const ids = hunksOf(repo, `${FIXTURE_BASE}..${head}`).hunks.map((h) => h.id)
    assert.deepEqual(ids, [
      'a.txt#1',
      'a.txt#2',
      'gone.txt#1',
      'later.txt#1',
      'new.txt#1',
      'src/b.txt#1',
    ])
    const record = minimalRecord(head)
    record.prs = ['https://github.com/owner/repo/pull/1', 'https://github.com/owner/repo/pull/2']
    // `a.txt#1` is the first pull request's; `later.txt#1` the second's.
    at(record.claims, 0).code = ['a.txt#1', 'later.txt#1']
    const folder = writeRecord(tmpDir('two-prs'), record)
    assert.deepEqual(checked(repo, folder).errors, [])
    const header = viewOf(repo, folder).header
    assert.ok(header !== null)
    assert.deepEqual(
      header.prs.map((p) => p.label),
      ['#1', '#2'],
    )
    assert.deepEqual([header.base?.sha, header.head.sha], [FIXTURE_BASE, head])
    assert.notEqual(head, first)
  })

  it('publishes at its slug, sealed with its head, with no pull request', async () => {
    const { repo, commit } = fixtureRepo()
    const folder = writeRecord(tmpDir('publish-slug'), {
      ...minimalRecord(commit),
      slug: 'pre-pr',
      prs: [],
    })
    const log = mock.method(console, 'log', () => {})
    try {
      const page = await publishedPage({ record: folder, repo, unsealed: false })
      assert.equal(page.slug, 'pre-pr')
      assert.equal(page.password, commit)
    } finally {
      log.mock.restore()
    }
  })
})

describe('a snapshot', () => {
  it('has no diff, so nothing is uncovered, and builds with its source', () => {
    const { repo, commit } = fixtureRepo()
    const record = snapshot(commit)
    record.claims = [
      { id: 'one', title: 'Claim one', line: 'Why one.', code: ['a.txt:1-3'] },
      { id: 'two', title: 'Claim two', line: 'Why two.', code: ['src/b.txt'] },
    ]
    const folder = writeRecord(tmpDir('snapshot'), record)
    assert.deepEqual(checked(repo, folder), { errors: [], warnings: [] })
    // A hunk id has nothing to resolve against.
    at(record.claims, 0).code = ['a.txt#1']
    const withHunk = writeRecord(tmpDir('snapshot-hunk'), record)
    assert.deepEqual(checked(repo, withHunk).errors, [
      'one.md:5  code[0]: no hunk a.txt#1 in this diff',
    ])
    const out = path.join(tmpDir('snapshot-page'), 'page.html')
    const embedded = quietly(() => buildPage({ record: folder, repo, out }))
    assert.deepEqual(embedded.files, [])
    assert.deepEqual(
      embedded.hunks.map((h) => [h.id, h.at]),
      [
        ['a.txt', commit],
        ['src/b.txt', commit],
      ],
    )
  })
})

const browser = await launch().catch(() => null)
const skip = browser === null ? 'no browser launches: npx playwright install chromium' : false
after(async () => {
  await browser?.close()
})

describe('a source block on a built page', { skip }, () => {
  it('draws in a snippet, an annotated snippet and a flow step with no diff switch', async () => {
    if (browser === null) throw new Error('unreachable: the test is skipped')
    const { repo, commit } = fixtureRepo()
    const record = minimalRecord(commit)
    record.body = [
      { type: 'snippet', code: ['a.txt#1', 'a.txt:30-32'] },
      { type: 'snippet', code: ['src/b.txt'] },
    ]
    record.claims.push({
      id: 'c',
      title: 'Code',
      line: 'Shows code.',
      body: [
        { type: 'snippet', code: ['a.txt:28-33'], annotations: [{ lines: '31', claim: 'n' }] },
        { type: 'flow', steps: ['x', 'y'], code: { x: { lines: ['a.txt:1-6'] } } },
      ],
      claims: [
        { id: 'n', title: 'N', line: 'n.' },
        { id: 'x', title: 'X', line: 'x.' },
        { id: 'y', title: 'Y', line: 'y.' },
      ],
    })
    const folder = writeRecord(tmpDir('source-page'), record)
    const html = path.join(tmpDir('source-page-out'), 'page.html')
    quietly(() => buildPage({ record: folder, repo, out: html }))
    const tab = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    try {
      const short = `@ ${commit.slice(0, 7)}`
      const head = (ref: string) => tab.locator(`[data-code="${ref}"]`).first()
      await tab.goto(pathToFileURL(html).href)
      assert.equal(await head('a.txt#1').locator('[data-switch]').count(), 1)
      /** A block's head as drawn: whether it has a switch, what its `@` says, and whether a line is tinted. */
      const drawn = async (ref: string) => {
        await head(ref).waitFor()
        return {
          switches: await head(ref).locator('[data-switch]').count(),
          at: (await head(ref).locator('[data-at]').textContent())?.trim() ?? null,
          added: await head(ref).locator('[data-kind="added"]').count(),
        }
      }
      const source = { switches: 0, at: short, added: 0 }
      assert.deepEqual(await Promise.all(['a.txt:30-32', 'src/b.txt'].map(drawn)), [source, source])
      assert.match((await head('a.txt:30-32').textContent()) ?? '', /L30–32/)
      assert.doesNotMatch((await head('src/b.txt').textContent()) ?? '', /L\d/)
      await tab.goto(`${pathToFileURL(html).href}#c`)
      assert.deepEqual(await Promise.all(['a.txt:28-33', 'a.txt:1-6'].map(drawn)), [source, source])
    } finally {
      await tab.close()
    }
  })
})
