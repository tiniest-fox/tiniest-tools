import fs from 'node:fs'
import path from 'node:path'
import { git } from '@tiniestfox/kit/git'
import { CONFIG, EXPERIMENTS_DIR, NAME } from './format.ts'
import { hashText } from './hash.ts'

/*
 * Where experiments live: `.experiments/` at the repository root, found from wherever a
 * command is run so an agent inside a subdirectory reaches the same folder. Outside a
 * repository the working directory stands in for the root. `run` executes from the same
 * root, which is why one function answers both.
 */

export function rootOf(cwd: string): string {
  return git(cwd, ['rev-parse', '--show-toplevel']) ?? path.resolve(cwd)
}

/** Where `open` starts looking for a port, and how many ports past it an experiment may get. */
const FIRST_PORT = 4870
const PORTS = 1000

/**
 * The port `open` serves an experiment on first: the same for that name every time, so an
 * agent can print a link to a take without the page being open. Two experiments may share
 * one, and `open` moves on to the next free port, which is the one case where the link
 * printed is not the page's.
 */
export const portOf = (name: string): number =>
  FIRST_PORT + (Number.parseInt(hashText(name).slice(0, 8), 16) % PORTS)

/**
 * Where `open` with no name, the index of every experiment, starts looking for a port: just
 * below the experiments' own, so it is the same on every `open` and takes none of theirs first.
 */
export const INDEX_PORT = FIRST_PORT - 1

/** A take's address on its experiment's page, at the port `open` tries first. */
export const takeUrl = (name: string, hash: string): string =>
  `http://127.0.0.1:${portOf(name)}/${hash}`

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
 * The one exception is the config file, which is how a teammate's checkout finds the archive.
 * Written once and never rewritten, so a person who chose to commit some of it keeps that.
 */
export function ensureIgnored(root: string): void {
  const dir = experimentsDir(root)
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, '.gitignore')
  if (!fs.existsSync(file)) {
    fs.writeFileSync(
      file,
      `# Written by stillroom: nothing under .experiments/ is committed by default but its config.\n*\n!${CONFIG}\n`,
    )
  }
}
