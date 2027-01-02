// # A library to open
//
// Made-up studies for the tests of what a gallery prepares and pictures: each worked on a
// little longer ago than the one before, so which are likely to be opened is known.

import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { isObject } from '@tiniestfox/kit/json'
import { ensureInit } from '../src/cli/init.ts'
import type { Started } from '../src/vite/server.ts'
import { tmpDir } from './support.ts'

/** How long a test waits for something before saying it never happened. */
const PATIENCE = 60_000

/** A page design that says `text`, with whatever it imports and draws besides. */
export function design(text: string, imports = '', body = ''): string {
  return `import { defineMeta } from 'atelier'
${imports}

export const meta = defineMeta({
  name: '${text}',
  claim: 'A fixture for a library',
  why: 'Not a design: one of many, so what is prepared and what is not can be told apart.',
})

export default function Page() {
  return <main style={{ height: 800, background: '#dfe8d8' }}><h1>${text}</h1>${body}</main>
}
`
}

/** A library on disk. */
export type Library = {
  dir: string
  /** The app's file that every design imports, when asked for. */
  app: string
  /** Write a file under `.atelier`, as if that many minutes ago. */
  write: (file: string, text: string, ago: number) => string
}

/** The id of the one round of the nth study. */
export const roundId = (n: number): string => `2026-02/study-${n}/v1`

/** A library of so many studies, the first worked on last, each with one round of one design. */
export function library(
  name: string,
  { studies, imports = false }: { studies: number; imports?: boolean },
): Library {
  const root = tmpDir(name)
  ensureInit(root)
  const dir = path.join(root, '.atelier')
  // The seeded examples, which would be studies nobody asked for.
  fs.rmSync(path.join(dir, '2026-01'), { recursive: true, force: true })
  const write = (file: string, text: string, ago: number): string => {
    const at = path.join(dir, file)
    fs.mkdirSync(path.dirname(at), { recursive: true })
    fs.writeFileSync(at, text)
    const when = new Date(Date.now() - ago * 60_000)
    fs.utimesSync(at, when, when)
    return at
  }
  const app = path.join(root, 'src', 'label.ts')
  fs.mkdirSync(path.dirname(app), { recursive: true })
  fs.writeFileSync(app, `export const label = 'Before'\n`)
  const line = imports ? `import { label } from '../../../../src/label'` : ''
  for (let n = 1; n <= studies; n++) {
    const text = design(`Study ${n}`, line, imports ? '<p>{label}</p>' : '')
    write(`2026-02/study-${n}/2026-02-01-v1/a.tsx`, text, n * 10)
  }
  return { dir, app, write }
}

/**
 * A workspace package `@acme/ui` linked into the library's `node_modules`, as pnpm links one,
 * which exports `word` from a file behind its entry. Answers that file.
 */
export function linked({ dir }: Library): string {
  const root = path.dirname(dir)
  const home = path.join(root, 'packages', 'ui')
  fs.mkdirSync(path.join(home, 'src'), { recursive: true })
  const named = { name: '@acme/ui', type: 'module', exports: { '.': './src/index.ts' } }
  fs.writeFileSync(path.join(home, 'package.json'), JSON.stringify(named))
  fs.writeFileSync(path.join(home, 'src', 'index.ts'), `export { word } from './word'\n`)
  const word = path.join(home, 'src', 'word.ts')
  fs.writeFileSync(word, `export const word = 'Linked'\n`)
  fs.mkdirSync(path.join(root, 'node_modules', '@acme'), { recursive: true })
  fs.symlinkSync(home, path.join(root, 'node_modules', '@acme', 'ui'), 'dir')
  return word
}

/** Write a file now, as an editor would. */
export const edit = (file: string, text: string): void => fs.writeFileSync(file, text)

/** Poll until it holds, or fail saying what never did. */
export async function until(what: string, holds: () => boolean | Promise<boolean>): Promise<void> {
  const deadline = Date.now() + PATIENCE
  // oxlint-disable-next-line eslint/no-await-in-loop -- polling, one look at a time
  while (!(await holds())) {
    assert.ok(Date.now() < deadline, `never happened: ${what}`)
    // oxlint-disable-next-line eslint/no-await-in-loop -- polling, one look at a time
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
}

/** Post to a gallery's route, as its page does. */
export async function post({ url }: Started, route: string, body: unknown): Promise<void> {
  const answer = await fetch(`${url}${route}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  assert.equal(answer.status, 200)
}

/** Every unit's build, off the state a built gallery's page is sent. */
export async function builtState({ url }: Started): Promise<Record<string, unknown>> {
  const state: unknown = await fetch(`${url}/__atelier/built/state`).then((res) => res.json())
  return isObject(state) && isObject(state['units']) ? state['units'] : {}
}
