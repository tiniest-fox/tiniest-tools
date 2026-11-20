import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'
import { scratchDir } from '@tiniestfox/kit/scratch'
import { PKG_ROOT } from '../src/lib/paths.ts'
import type { Page, View } from '../src/view/model.ts'

export const FIXTURE_78 = path.join(PKG_ROOT, 'fixtures', 'orkestra-ts-78')
export const FIXTURE_INVENTED = path.join(PKG_ROOT, 'fixtures', 'orkestra-ts-91')
export const FIXTURE_GALLERY = path.join(PKG_ROOT, 'fixtures', 'gallery')
export const FIXTURE_DECISION = path.join(PKG_ROOT, 'fixtures', 'decision')
export const FIXTURE_EVIDENCE = path.join(PKG_ROOT, 'fixtures', 'evidence')
export const FIXTURE_COMPARE = path.join(PKG_ROOT, 'fixtures', 'compare')
export const FIXTURE_ATLAS = path.join(PKG_ROOT, 'fixtures', 'atlas')
export const FIXTURE_GUIDE = path.join(PKG_ROOT, 'fixtures', 'guide')
export const FIXTURE_GUIDE_SNAPSHOT = path.join(PKG_ROOT, 'fixtures', 'guide-snapshot')

/** A fresh folder under the OS temp dir, deleted when the test file's process ends. */
export function tmpDir(prefix: string): string {
  return scratchDir(`walkdown-${prefix}`)
}

/**
 * A record laid out as its folder, `<dir>/<root id>`, so the loader is exercised the way
 * the CLI does; returns the folder. A claim with supporting claims becomes `<id>/index.md`
 * and one without becomes `<id>.md`. Every field but `id`, `body` and `claims` goes into the
 * header as written, so a test can write what the loader must refuse. `comment` opens the
 * root header, as YAML comments.
 */
export function writeRecord(dir: string, record: LooseRecord, comment = ''): string {
  const root = path.join(dir, record.id)
  writeClaim(root, record, comment)
  return root
}

// Record fields first, then a claim's in the order the reference lists them.
const HEADER_ORDER = [
  'walkdown',
  'slug',
  'base',
  'head',
  'prs',
  'change',
  'motivation',
  'before',
  'after',
  'kind',
  'context',
  'title',
  'line',
  'questions',
  'code',
]

function writeClaim(folder: string, claim: LooseClaim, comment = ''): void {
  const { body, claims, sections = [] } = claim
  const rank = (key: string): number => {
    const i = HEADER_ORDER.indexOf(key)
    return i < 0 ? HEADER_ORDER.length : i
  }
  const header: Record<string, unknown> = Object.fromEntries(
    Object.entries(claim)
      .filter(([key]) => !['id', 'body', 'claims', 'sections'].includes(key))
      .toSorted(([a], [b]) => rank(a) - rank(b)),
  )
  if (claims !== undefined) {
    // Each section marker goes before the claim listed at its `at`, as the loader counts.
    const markers = (i: number): unknown[] =>
      sections.filter((s) => s.at === i).map((s) => ({ section: s.heading }))
    header['claims'] = claims
      .flatMap((c, i) => markers(i).concat(c.id))
      .concat(markers(claims.length))
  }
  const text = `---\n${comment}${YAML.stringify(header, { lineWidth: 0 })}---\n${(body ?? []).map(block).join('')}`
  const file = claims === undefined ? `${folder}.md` : path.join(folder, 'index.md')
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, text)
  for (const child of claims ?? []) writeClaim(path.join(folder, child.id), child)
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/** A block as the markdown that loads back to it: prose as itself, a figure as its fence. */
function block(b: unknown): string {
  if (!isObject(b) || typeof b['type'] !== 'string') return `\n${String(b)}\n`
  const { type, ...rest } = b
  const yaml = YAML.stringify(rest, { lineWidth: 0, aliasDuplicateObjects: false })
  // A line of backticks in the YAML, as an excerpt quoting markdown has, would close a
  // fence no longer than it.
  const longest = Math.max(
    0,
    ...[...yaml.matchAll(/^ {0,3}(`{3,})/gm)].map((m) => m[1]?.length ?? 0),
  )
  const fence = '`'.repeat(Math.max(3, longest + 1))
  return `\n${fence}yaml ${type}\n${yaml}${fence}\n`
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

/**
 * The fixture repository's first commit, which every record `minimalRecord` writes names as
 * its `base`. The commits are made with a fixed author and date, so its SHA is the same on
 * every machine; `fixtureRepo` fails rather than let a record silently miss it.
 */
export const FIXTURE_BASE = '0c710ad0ffb81b8ac6ab2bb3caa9744ca5fc10f8'

export function fixtureRepo(): { repo: string; commit: string } {
  const repo = tmpDir('repo')
  git(repo, ['init', '-q', '-b', 'main'])
  fs.writeFileSync(path.join(repo, 'a.txt'), lines(40, 'a'))
  fs.writeFileSync(path.join(repo, 'gone.txt'), lines(3, 'gone'))
  fs.mkdirSync(path.join(repo, 'src'))
  fs.writeFileSync(path.join(repo, 'src', 'b.txt'), lines(5, 'b'))
  git(repo, ['add', '.'])
  git(repo, ['commit', '-q', '-m', 'first'])
  const first = git(repo, ['rev-parse', 'HEAD']).trim()
  if (first !== FIXTURE_BASE) {
    throw new Error(`the fixture repository's first commit is ${first}; update FIXTURE_BASE`)
  }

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
export interface LooseClaim {
  id: string
  kind?: string
  context?: string[]
  title: string
  line?: string
  body?: unknown[]
  code?: string[]
  /** Section markers among `claims`, each before the claim at its `at`. */
  sections?: { heading: string; at: number }[]
  claims?: LooseClaim[]
}

export interface LooseRecord extends LooseClaim {
  walkdown: number
  slug?: string
  base?: string
  head: string
  prs?: string[]
  change?: string
  motivation?: string
  before?: string
  after?: string
  questions?: string[]
  claims: LooseClaim[]
  notes?: unknown
}

/**
 * The smallest diff record `check` accepts, with room to break it: `base..head`, where
 * `head` is the fixture repository's second commit and `base` its first.
 */
export function minimalRecord(head: string, base: string = FIXTURE_BASE): LooseRecord {
  return {
    walkdown: 1,
    id: 'r',
    slug: 'r',
    base,
    head,
    prs: ['https://github.com/owner/repo/pull/1'],
    motivation: 'Why it was made.',
    before: 'How it was.',
    after: 'How it is.',
    title: 'A change',
    line: 'What it does.',
    claims: [
      {
        id: 'one',
        title: 'Claim one',
        line: 'Why one.',
        claims: [
          { id: 'one.a', title: 'Step a', line: 'Why a.', code: ['a.txt#1'] },
          { id: 'one.r', kind: 'risk', title: 'A risk', line: 'Where.', body: ['How.'] },
        ],
      },
      {
        id: 'two',
        title: 'Claim two',
        line: 'Why two.',
        claims: [{ id: 'two.a', title: 'Step b', line: 'Why b.', code: ['a.txt#2:1-3'] }],
      },
    ],
  }
}

export const ZERO_SHA = '0'.repeat(40)

/** The element at `index`, or a failure that names it — never `undefined` and never `!`. */
export function at<T>(list: readonly T[], index: number): T {
  const found = list[index]
  if (found === undefined) throw new Error(`nothing at index ${index}`)
  return found
}

/** The top page, whose id is the central claim's. */
export const topPage = (view: View): Page => page(view, view.outline.page)

export function page(view: View, id: string): Page {
  const found = view.pages.find((p) => p.id === id)
  if (found === undefined)
    throw new Error(`no page ${id}; have ${view.pages.map((p) => p.id).join(', ')}`)
  return found
}

/**
 * A snippet of `read`'s text as it prints inside a page: every line after the first four
 * spaces in — two for the report, two for the page's section — and a blank line blank.
 */
export const inPage = (snippet: string): string => snippet.replaceAll(/\n(?=[^\n])/g, '\n    ')

/**
 * `read`'s text with the report's layout taken off — two spaces from a heading, four from a
 * line in a section's body — so a test about what a page says reads it as written.
 */
export const flat = (text: string): string =>
  text
    .split('\n')
    .map((l) => (l.startsWith('    ') ? l.slice(4) : l.startsWith('  ') ? l.slice(2) : l))
    .join('\n')
