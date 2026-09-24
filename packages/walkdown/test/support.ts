import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import YAML from 'yaml'
import { PKG_ROOT } from '../src/lib/paths.ts'
import type { Screen, View } from '../src/view/model.ts'

export const FIXTURE_78 = path.join(PKG_ROOT, 'fixtures', '78', 'record.yaml')

export function tmpDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), `walkdown-${prefix}-`))
}

/** A record written to a temporary file, so the loader is exercised the way the CLI does. */
export function writeRecord(dir: string, record: unknown): string {
  const file = path.join(dir, 'record.yaml')
  fs.writeFileSync(file, YAML.stringify(record))
  return file
}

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
 * A repository with two commits and, in the second, three files changed in ways that
 * make several hunks: a spread edit, a new file and a deleted file.
 */
const lines = (n: number, tag: string): string =>
  `${Array.from({ length: n }, (_, i) => `${tag} line ${i + 1}`).join('\n')}\n`

export function fixtureRepo(): { repo: string; commit: string } {
  const repo = tmpDir('repo')
  git(repo, ['init', '-q', '-b', 'main'])
  fs.writeFileSync(path.join(repo, 'a.txt'), lines(40, 'a'))
  fs.writeFileSync(path.join(repo, 'gone.txt'), lines(3, 'gone'))
  fs.mkdirSync(path.join(repo, 'src'))
  fs.writeFileSync(path.join(repo, 'src', 'b.txt'), lines(5, 'b'))
  git(repo, ['add', '.'])
  git(repo, ['commit', '-q', '-m', 'first'])

  const a = lines(40, 'a').split('\n')
  a[4] = 'a line 5 changed'
  a[30] = 'a line 31 changed'
  fs.writeFileSync(path.join(repo, 'a.txt'), a.join('\n'))
  fs.rmSync(path.join(repo, 'gone.txt'))
  fs.writeFileSync(path.join(repo, 'new.txt'), lines(2, 'new'))
  fs.writeFileSync(path.join(repo, 'src', 'b.txt'), `${lines(5, 'b')}b line 6\n`)
  git(repo, ['add', '-A'])
  git(repo, ['commit', '-q', '-m', 'second'])
  return { repo, commit: git(repo, ['rev-parse', 'HEAD']).trim() }
}

/*
 * A record the tests can bend: every field a test edits is declared, so an edit is typed
 * and needs no assertion. It is deliberately looser than the schema — a test writes what
 * the schema must refuse.
 */
export interface LooseItem {
  id: string
  title: string
  kind?: string
  items?: LooseItem[]
  hunks?: string[]
  when?: Record<string, string>
  detail?: Record<string, unknown>[]
  figure?: Record<string, unknown>
  here?: string
}

export interface LooseNote {
  id: string
  kind: string
  on: string[]
  title: string
  body?: string
  chosen?: string
  plan?: string
  settles?: string
}

export interface LooseRecord {
  walkdown: number
  id: string
  commit: string
  title: string
  headline: { before: string; after: string }
  kind: string
  items: LooseItem[]
  notes: LooseNote[]
  edges?: [string, string][]
  axes?: Record<string, string[]>
  exposes?: Record<string, unknown>[]
}

/** The smallest record `check` accepts, with room to break it. */
export function minimalRecord(commit: string): LooseRecord {
  return {
    walkdown: 1,
    id: 'r',
    commit,
    title: 'A change',
    headline: { before: 'was', after: 'is' },
    kind: 'flow',
    items: [
      {
        id: 'one',
        title: 'Stage one',
        kind: 'sections',
        items: [{ id: 'one.a', title: 'Step a', hunks: ['a.txt#1'] }],
      },
      {
        id: 'two',
        title: 'Stage two',
        kind: 'sections',
        items: [{ id: 'two.a', title: 'Step b', hunks: ['a.txt#2:1-3'] }],
      },
    ],
    notes: [{ id: 'n1', kind: 'info', on: ['one.a'], title: 'Note', body: 'Body.' }],
  }
}

export const ZERO_SHA = '0'.repeat(40)

/** The element at `index`, or a failure that names it — never `undefined` and never `!`. */
export function at<T>(list: readonly T[], index: number): T {
  const found = list[index]
  if (found === undefined) throw new Error(`nothing at index ${index}`)
  return found
}

export function screen(view: View, id: string): Screen {
  const found = view.screens.find((s) => s.id === id)
  if (found === undefined)
    throw new Error(`no screen ${id}; have ${view.screens.map((s) => s.id).join(', ')}`)
  return found
}
