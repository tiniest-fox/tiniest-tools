import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/*
 * A scratch git checkout for the server's and the commands' tests: `main` with a first commit,
 * then a branch off it, so a change measured from the merge base has something to show.
 */

const ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: 'longhand',
  GIT_AUTHOR_EMAIL: 'longhand@example.com',
  GIT_COMMITTER_NAME: 'longhand',
  GIT_COMMITTER_EMAIL: 'longhand@example.com',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
}

export interface Repo {
  readonly dir: string
  readonly git: (...args: string[]) => string
  readonly write: (file: string, text: string) => void
  readonly remove: () => void
}

/** A checkout holding `files` committed on `main`, its real path so the watcher's paths match. */
export function scratchRepo(files: Readonly<Record<string, string>>): Repo {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'longhand-repo-')))
  const git = (...args: string[]): string =>
    execFileSync('git', args, { cwd: dir, env: ENV, encoding: 'utf8' })
  const write = (file: string, text: string): void => {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
    fs.writeFileSync(path.join(dir, file), text)
  }
  git('init', '-q', '-b', 'main')
  for (const [file, text] of Object.entries(files)) write(file, text)
  git('add', '-A')
  git('commit', '-q', '-m', 'first')
  return { dir, git, write, remove: () => fs.rmSync(dir, { recursive: true, force: true }) }
}
