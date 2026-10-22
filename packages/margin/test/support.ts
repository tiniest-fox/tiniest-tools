import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { Review } from '../src/record/model.ts'
import type { Gh } from '../src/ref/gh.ts'

const IDENTITY = {
  GIT_AUTHOR_NAME: 't',
  GIT_AUTHOR_EMAIL: 't@example.com',
  GIT_COMMITTER_NAME: 't',
  GIT_COMMITTER_EMAIL: 't@example.com',
}

// margin's own git calls (`commit-tree` in `push`) inherit the environment, so the tests
// name a committer there rather than leaning on the machine's git config.
Object.assign(process.env, IDENTITY)

export function git(repo: string, args: readonly string[]): string {
  return execFileSync('git', ['-C', repo, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim()
}

export const tmpDir = (name: string): string =>
  fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `margin-${name}-`)))

/** `n` numbered lines, each ending in a newline. */
export const lines = (n: number, word: string): string[] =>
  Array.from({ length: n }, (_, i) => `${word} ${i + 1}`)

const write = (repo: string, rel: string, text: readonly string[]): void => {
  fs.mkdirSync(path.dirname(path.join(repo, rel)), { recursive: true })
  fs.writeFileSync(path.join(repo, rel), `${text.join('\n')}\n`)
}

/** The feature branch's version of `src/app.ts`, over the lines main has. */
export function featureApp(main: readonly string[]): string[] {
  const app = [...main]
  const at = (line: string): number => app.indexOf(line)
  app[at('app 5')] = 'app 5 changed'
  app.splice(at('app 20') + 1, 0, 'added 1', 'added 2')
  return app
}

export interface Scratch {
  readonly repo: string
  /** The merge base: main as the branch left it. */
  readonly base: string
  readonly head: string
}

/**
 * A repository with `main`, and `feature` off it: `src/app.ts` gets one line changed and
 * two added, `src/util.ts` loses line 3, `docs/gone.md` is deleted and `src/new.ts` added.
 * main moves on after the branch, with a file the pull request's diff must not show.
 */
export function scratchRepo(): Scratch {
  const repo = tmpDir('repo')
  git(repo, ['init', '-q', '-b', 'main'])
  write(repo, 'src/app.ts', lines(60, 'app'))
  write(repo, 'src/util.ts', lines(10, 'util'))
  write(repo, 'docs/gone.md', lines(3, 'gone'))
  git(repo, ['add', '-A'])
  git(repo, ['commit', '-q', '-m', 'first'])
  const base = git(repo, ['rev-parse', 'HEAD'])
  git(repo, ['checkout', '-q', '-b', 'feature'])
  write(repo, 'src/app.ts', featureApp(lines(60, 'app')))
  write(
    repo,
    'src/util.ts',
    lines(10, 'util').filter((l) => l !== 'util 3'),
  )
  fs.rmSync(path.join(repo, 'docs/gone.md'))
  write(repo, 'src/new.ts', lines(4, 'new'))
  git(repo, ['add', '-A'])
  git(repo, ['commit', '-q', '-m', 'feature'])
  const head = git(repo, ['rev-parse', 'HEAD'])
  git(repo, ['checkout', '-q', 'main'])
  write(repo, 'src/other.ts', lines(2, 'other'))
  git(repo, ['add', '-A'])
  git(repo, ['commit', '-q', '-m', 'main moves on'])
  git(repo, ['checkout', '-q', 'feature'])
  return { repo, base, head }
}

/** Commits `edit` to one file, made if it is missing, on the branch checked out; returns the new head. */
export function commitEdit(repo: string, rel: string, edit: (old: string[]) => string[]): string {
  const file = path.join(repo, rel)
  const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').slice(0, -1) : []
  write(repo, rel, edit(old))
  git(repo, ['add', '-A'])
  git(repo, ['commit', '-q', '-m', `edit ${rel}`])
  return git(repo, ['rev-parse', 'HEAD'])
}

export const RECORD: Readonly<Record<string, string>> = {
  'index.md': `---
title: Change the app
groups: [core, tidy]
---
The change, introduced.
`,
  'core.md': `---
title: The core change
pieces:
  - path: src/app.ts
    reason: Where the change lives.
    lines: [3-7, 19-24]
  - path: src/new.ts
    reason: A new file.
notes:
  - path: src/app.ts
    lines: 5-6
    text: Line five changes.
concerns:
  - path: src/app.ts
    line: 21
    text: Is this added line right?
---
The core group's text.
`,
  'tidy.md': `---
title: Tidying
pieces:
  - path: src/util.ts
    reason: Drops a line.
    lines: [old 3]
  - path: src/app.ts
    reason: The same line, from another angle.
    lines: [5]
---
Tidying up.
`,
}

export function writeRecord(dir: string, files: Readonly<Record<string, string>> = RECORD): string {
  fs.mkdirSync(dir, { recursive: true })
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), text)
  return dir
}

/** A stand-in for `gh`, answering the calls margin makes from `answers`, by their first words. */
export function fakeGh(answers: Readonly<Record<string, string>>): Gh & { calls: string[][] } {
  const calls: string[][] = []
  const gh = (args: readonly string[], input?: string): Promise<string> => {
    calls.push([...args, ...(input === undefined ? [] : [input])])
    const key = Object.keys(answers).find((k) => args.join(' ').startsWith(k))
    if (key === undefined) return Promise.reject(new Error(`no answer for gh ${args.join(' ')}`))
    return Promise.resolve(answers[key] ?? '')
  }
  return Object.assign(gh, { calls })
}

/** A review as the server sends it, for what reads one without git. */
export const REVIEW: Review = {
  pr: {
    number: 7,
    title: 'Change the app',
    body: 'What the author wrote.',
    url: 'https://github.com/o/r/pull/7',
    author: 'author',
    baseBranch: 'main',
    headBranch: 'feature',
    head: 'h'.repeat(40),
    base: 'b'.repeat(40),
  },
  remote: 'origin',
  viewer: 'reviewer',
  own: false,
  record: { commit: 'c'.repeat(40), head: 'h'.repeat(40) },
  freshness: { fresh: true },
  title: 'Change the app',
  text: '',
  groups: [],
  glossary: [],
}
