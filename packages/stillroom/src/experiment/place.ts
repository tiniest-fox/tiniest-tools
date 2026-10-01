import fs from 'node:fs'
import path from 'node:path'
import { git } from '@tiniestfox/kit/git'
import { EXPERIMENTS_DIR, NAME } from './format.ts'

/*
 * Where experiments live: `.experiments/` at the repository root, found from wherever a
 * command is run so an agent inside a subdirectory reaches the same folder. Outside a
 * repository the working directory stands in for the root. `run` executes from the same
 * root, which is why one function answers both.
 */

export function rootOf(cwd: string): string {
  return git(cwd, ['rev-parse', '--show-toplevel']) ?? path.resolve(cwd)
}

export const experimentsDir = (root: string): string => path.join(root, EXPERIMENTS_DIR)

/** The folders under `dir` a name could address: no files, nothing hidden. */
export function foldersIn(dir: string): string[] {
  if (!fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && NAME.test(e.name))
    .map((e) => e.name)
    .toSorted()
}

/**
 * Nothing under `.experiments/` is committed by default: the folder ignores itself, so a
 * repository that never mentions stillroom in its own `.gitignore` still commits none of it.
 * Written once and never rewritten, so a person who chose to commit some of it keeps that.
 */
export function ensureIgnored(root: string): void {
  const dir = experimentsDir(root)
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, '.gitignore')
  if (!fs.existsSync(file)) {
    fs.writeFileSync(
      file,
      '# Written by stillroom: nothing under .experiments/ is committed by default.\n*\n',
    )
  }
}
