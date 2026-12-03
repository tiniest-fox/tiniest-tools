/**
 * # The fixture repository
 *
 * The repository the fixture records under `fixtures/` name their commits in, built from the
 * snapshot folders under `fixtures/repo/`. The tests build it once per file, and the Orkestra
 * walkdown process builds it before serving the fixtures against it:
 * `node scripts/fixture-repo.ts <dir>` makes `<dir>` that repository.
 *
 * The records once named this repository's own commits, and broke the day its history was
 * rewritten. A repository built here is never rewritten: each snapshot folder is the whole
 * tree of its commit, committed in order with a fixed author and date, so every commit has
 * the same SHA on every machine.
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PKG_ROOT } from '../src/lib/paths.ts'

/** Each commit the fixture records name, by the snapshot folder it is made from. */
export const FIXTURE_COMMITS = {
  // walkdown's first commit, the snapshot the atlas, compare, decision and evidence records read
  first: 'b42d74b1c550d491c6ea73646fb60aa13b3d369f',
  // a change to `check`: the diff the gallery and invented-flow records leave uncovered
  galleryBase: '7e5ebfaaae5c5e7bf72f390e8e4d36c3672627a2',
  galleryHead: '0d3b641ff1a35cea751be4dd6c9c6ce0a8b67315',
  // the change that gave stillroom `stillroom note`, which the guide records walk
  guideBase: 'a70380174a2fd4aa2696f9f96cf060f8893cb47d',
  guideHead: 'ed521a715135ee6896b28e3d97480a5218797f44',
} as const

const SNAPSHOTS: readonly (readonly [keyof typeof FIXTURE_COMMITS, string])[] = [
  ['first', '1-first'],
  ['galleryBase', '2-gallery-base'],
  ['galleryHead', '3-gallery-head'],
  ['guideBase', '4-guide-base'],
  ['guideHead', '5-guide-head'],
]

/** `git` in `repo` with a fixed identity and date, and no user or system config to vary them. */
export function git(repo: string, args: readonly string[]): string {
  return execFileSync('git', ['-C', repo, ...args], {
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'walkdown test',
      GIT_AUTHOR_EMAIL: 'test@example.invalid',
      GIT_COMMITTER_NAME: 'walkdown test',
      GIT_COMMITTER_EMAIL: 'test@example.invalid',
      GIT_AUTHOR_DATE: '2026-01-01T00:00:00Z',
      GIT_COMMITTER_DATE: '2026-01-01T00:00:00Z',
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_CONFIG_SYSTEM: '/dev/null',
    },
  })
}

/**
 * Makes the empty folder `repo` the fixture repository. It fails rather than leave one whose
 * commits the records do not name, which is what an edit to a snapshot folder does until
 * `FIXTURE_COMMITS` follows it.
 */
export function buildFixtureRepo(repo: string): void {
  git(repo, ['init', '-q', '-b', 'main'])
  for (const [key, folder] of SNAPSHOTS) {
    // Each folder is a whole tree, so what the last one held and this one does not is deleted.
    for (const entry of fs.readdirSync(repo)) {
      if (entry !== '.git') fs.rmSync(path.join(repo, entry), { recursive: true })
    }
    fs.cpSync(path.join(PKG_ROOT, 'fixtures', 'repo', folder), repo, { recursive: true })
    git(repo, ['add', '-A'])
    git(repo, ['commit', '-q', '-m', folder])
    const sha = git(repo, ['rev-parse', 'HEAD']).trim()
    if (sha !== FIXTURE_COMMITS[key]) {
      throw new Error(`fixtures/repo/${folder} commits as ${sha}; update FIXTURE_COMMITS.${key}`)
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2]
  if (dir === undefined) throw new Error('usage: node scripts/fixture-repo.ts <dir>')
  fs.rmSync(dir, { recursive: true, force: true })
  fs.mkdirSync(dir, { recursive: true })
  buildFixtureRepo(dir)
}
