import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { loadRecord } from '../src/record/load.ts'
import { commitFiles, fetchRecord, pushRecord } from '../src/ref/transport.ts'
import { buildReview } from '../src/serve/review.ts'
import { commitEdit, fakeGh, git, RECORD, scratchRepo, tmpDir, writeRecord } from './support.ts'

/*
 * GitHub stood in for by a bare repository: the author's clone pushes its branch and the
 * record there, the pull request's head is a `refs/pull/7/head` written by hand as GitHub
 * would, and the reviewer's clone reads both through `margin review`'s own code, with a
 * fake `gh` answering for the pull request and the login.
 */

const PR = 7

function hosted(): {
  author: string
  reviewer: string
  remote: string
  head: string
  base: string
} {
  const { repo: author, base, head } = scratchRepo()
  const remote = path.join(tmpDir('remote'), 'origin.git')
  git(author, ['init', '-q', '--bare', remote])
  git(author, ['remote', 'add', 'origin', remote])
  git(author, ['push', '-q', 'origin', 'main', 'feature'])
  git(remote, ['update-ref', `refs/pull/${PR}/head`, head])
  const reviewer = path.join(tmpDir('reviewer'), 'clone')
  git(author, ['clone', '-q', remote, reviewer])
  return { author, reviewer, remote, head, base }
}

const prJson = (head: string, login = 'author'): string =>
  JSON.stringify({
    number: PR,
    title: 'Change the app',
    url: `https://github.com/o/r/pull/${PR}`,
    author: { login },
    baseRefName: 'main',
    headRefName: 'feature',
    headRefOid: head,
    isCrossRepository: false,
    body: 'What the author wrote.',
  })

/*
 * The author rewrites the head and force-pushes; the remote forgets everything no ref
 * holds; the reviewer clones only afterwards, so the old head reaches them through the
 * record's ref or not at all.
 */
function forcePushed(h: ReturnType<typeof hosted>, edit: (old: string[]) => string[]): string {
  const dir = writeRecord(path.join(tmpDir('record'), 'r'))
  pushRecord({ repo: h.author, dir, pr: PR, remote: 'origin', head: h.head, base: h.base })
  const app = path.join(h.author, 'src/app.ts')
  fs.writeFileSync(
    app,
    `${edit(fs.readFileSync(app, 'utf8').split('\n').slice(0, -1)).join('\n')}\n`,
  )
  git(h.author, ['commit', '-q', '-a', '--amend', '-m', 'feature, amended'])
  const amended = git(h.author, ['rev-parse', 'HEAD'])
  git(h.author, ['push', '-q', '--force', 'origin', 'feature'])
  git(h.remote, ['update-ref', `refs/pull/${PR}/head`, amended])
  git(h.remote, ['reflog', 'expire', '--expire=now', '--all'])
  git(h.remote, ['gc', '-q', '--prune=now'])
  return amended
}

function lateClone(h: ReturnType<typeof hosted>): string {
  const clone = path.join(tmpDir('late'), 'clone')
  git(h.author, ['clone', '-q', h.remote, clone])
  return clone
}

describe('transport', () => {
  it('pushes a record to refs/margin/<n> that another clone fetches and reads back', () => {
    const h = hosted()
    const dir = writeRecord(path.join(tmpDir('record'), 'r'))
    const first = pushRecord({
      repo: h.author,
      dir,
      pr: PR,
      remote: 'origin',
      head: h.head,
      base: h.base,
    })
    assert.equal(first.pushed, true)
    const again = pushRecord({
      repo: h.author,
      dir,
      pr: PR,
      remote: 'origin',
      head: h.head,
      base: h.base,
    })
    assert.equal(again.pushed, false, 'an unchanged record is not pushed twice')

    const fetched = fetchRecord(h.reviewer, 'origin', PR, 'main')
    assert.equal(fetched.stamp.commit, first.stamp.commit)
    assert.equal(fetched.stamp.head, h.head)
    assert.equal(fetched.stamp.base, h.base)
    assert.equal(fetched.head, h.head)
    const loaded = loadRecord(commitFiles(h.reviewer, fetched.stamp.commit))
    assert.equal(loaded.ok, true)
  })

  it('stacks each push on the last, so earlier records stay readable', () => {
    const h = hosted()
    const dir = writeRecord(path.join(tmpDir('record'), 'r'))
    const first = pushRecord({
      repo: h.author,
      dir,
      pr: PR,
      remote: 'origin',
      head: h.head,
      base: h.base,
    })
    writeRecord(dir, {
      ...RECORD,
      'index.md': RECORD['index.md']?.replace('introduced', 'retold') ?? '',
    })
    const second = pushRecord({
      repo: h.author,
      dir,
      pr: PR,
      remote: 'origin',
      head: h.head,
      base: h.base,
    })
    assert.ok(second.pushed)
    assert.equal(second.parent, first.stamp.commit)
    assert.equal(git(h.remote, ['rev-parse', `refs/margin/${PR}^`]), first.stamp.commit)
  })

  it('refuses a pull request with no record', () => {
    const h = hosted()
    assert.throws(() => fetchRecord(h.reviewer, 'origin', PR, 'main'), /has no record for #7/)
  })

  it('builds the review the page draws: every group, reason, note and concern, then Other', async () => {
    const h = hosted()
    const dir = writeRecord(path.join(tmpDir('record'), 'r'))
    pushRecord({ repo: h.author, dir, pr: PR, remote: 'origin', head: h.head, base: h.base })
    const gh = fakeGh({ 'pr view': prJson(h.head), 'api user': 'reviewer\n' })
    const review = await buildReview({ repo: h.reviewer, gh, pr: PR, remote: 'origin' })
    assert.deepEqual(review.freshness, { fresh: true })
    assert.equal(review.own, false)
    assert.equal(review.title, 'Change the app')
    assert.deepEqual(
      review.groups.map((g) => [g.id, g.pieces.map((p) => p.reason)]),
      [
        ['core', ['Where the change lives.', 'A new file.']],
        ['tidy', ['Drops a line.', 'The same line, from another angle.']],
        ['other', [null]],
      ],
    )
    const core = review.groups[0]
    assert.deepEqual(
      core?.notes.map((n) => n.text),
      ['Line five changes.'],
    )
    assert.deepEqual(
      core.concerns.map((c) => c.text),
      ['Is this added line right?'],
    )
    const line = core.pieces[0]?.rows.find((r) => r.kind === 'line' && r.sign === '+')
    assert.ok(line?.kind === 'line' && line.runs !== undefined, 'lines carry syntax runs')
  })

  it('serves a stale record with its reasons and no groups, and flags the reviewer’s own PR', async () => {
    const h = hosted()
    const dir = writeRecord(path.join(tmpDir('record'), 'r'))
    pushRecord({ repo: h.author, dir, pr: PR, remote: 'origin', head: h.head, base: h.base })
    const moved = commitEdit(h.author, 'src/app.ts', (old) =>
      old.map((l) => (l === 'added 2' ? 'added 2!' : l)),
    )
    git(h.author, ['push', '-q', 'origin', 'feature'])
    git(h.remote, ['update-ref', `refs/pull/${PR}/head`, moved])
    const gh = fakeGh({ 'pr view': prJson(moved, 'author'), 'api user': 'author\n' })
    const review = await buildReview({ repo: h.reviewer, gh, pr: PR, remote: 'origin' })
    assert.equal(review.own, true)
    assert.equal(review.freshness.fresh, false)
    assert.deepEqual(review.groups, [])
  })

  it('refuses a pull request from a fork', async () => {
    const h = hosted()
    const fork = JSON.stringify({ ...JSON.parse(prJson(h.head)), isCrossRepository: true })
    const gh = fakeGh({ 'pr view': fork, 'api user': 'reviewer\n' })
    await assert.rejects(
      buildReview({ repo: h.reviewer, gh, pr: PR, remote: 'origin' }),
      /comes from a fork/,
    )
  })

  it('keeps a record fresh after a same-tree amend is force-pushed and the remote collected', async () => {
    const h = hosted()
    const amended = forcePushed(h, (old) => old)
    assert.notEqual(amended, h.head)
    const repo = lateClone(h)
    const gh = fakeGh({ 'pr view': prJson(amended), 'api user': 'reviewer\n' })
    const review = await buildReview({ repo, gh, pr: PR, remote: 'origin' })
    assert.deepEqual(review.freshness, { fresh: true })
    assert.equal(review.pr.head, amended)
    assert.equal(review.record.head, h.head)
  })

  it('reports an edited named line stale after a force-push, rather than failing', async () => {
    const h = hosted()
    const amended = forcePushed(h, (old) =>
      old.map((l) => (l === 'added 1' ? 'added 1, edited' : l)),
    )
    const repo = lateClone(h)
    const gh = fakeGh({ 'pr view': prJson(amended), 'api user': 'reviewer\n' })
    const review = await buildReview({ repo, gh, pr: PR, remote: 'origin' })
    assert.ok(!review.freshness.fresh)
    assert.deepEqual(
      review.freshness.reasons.map((r) => r.where),
      ['core.md:6', 'core.md:14'],
    )
  })

  it('makes the head and merge base parents of the record, after the previous record', () => {
    const h = hosted()
    const dir = writeRecord(path.join(tmpDir('record'), 'r'))
    const first = pushRecord({
      repo: h.author,
      dir,
      pr: PR,
      remote: 'origin',
      head: h.head,
      base: h.base,
    })
    assert.equal(
      git(h.remote, ['rev-list', '--parents', '-n', '1', `refs/margin/${PR}`]),
      `${first.stamp.commit} ${h.head} ${h.base}`,
    )
    writeRecord(dir, {
      ...RECORD,
      'index.md': RECORD['index.md']?.replace('introduced', 'retold') ?? '',
    })
    const second = pushRecord({
      repo: h.author,
      dir,
      pr: PR,
      remote: 'origin',
      head: h.head,
      base: h.base,
    })
    assert.equal(
      git(h.remote, ['rev-list', '--parents', '-n', '1', `refs/margin/${PR}`]),
      `${second.stamp.commit} ${first.stamp.commit} ${h.head} ${h.base}`,
    )
  })
})
