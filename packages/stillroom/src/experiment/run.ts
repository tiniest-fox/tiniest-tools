import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import type { Writable } from 'node:stream'
import { UsageError } from '@tiniestfox/kit/errors'
import { git } from '@tiniestfox/kit/git'
import { FILES, type RunFile, type TakeAddress } from './format.ts'
import { ensureIgnored, experimentsDir, foldersIn } from './place.ts'

/*
 * `run` executes the agent's own command for a take and keeps what it did: the command, the
 * commit and whether the tree was dirty, when it started and finished, how it exited, and
 * its stdout and stderr, each in `runs/<n>/`. A take may be run again; every run keeps its
 * record, and `exhibits/` is emptied first, so what is there is always the latest run's.
 *
 * The command runs from the repository root, so `bin/rails runner` works unchanged, and is
 * told its take, inputs and exhibits folders by absolute path. Python buffers stdout when it is not
 * a terminal, which would hold every line until the end; `PYTHONUNBUFFERED` stops that.
 *
 * A killed stillroom forwards the signal and records how the child ended, so a run is left
 * with no finish only when stillroom itself could not write one.
 */

export interface RunOptions {
  readonly root: string
  readonly at: TakeAddress
  readonly argv: readonly string[]
  /** Where the child's output is passed through as it arrives. */
  readonly stdout: Writable
  readonly stderr: Writable
}

export interface RunResult {
  readonly n: number
  readonly dir: string
  readonly record: RunFile
}

/** An argument as a shell would need it written, so the recorded command can be pasted. */
function quoted(arg: string): string {
  return /^[\w@%+=:,./-]+$/.test(arg) ? arg : `'${arg.replaceAll("'", `'\\''`)}'`
}

/**
 * Empties the take's `exhibits/`. The folder comes from the take's path, resolved once and
 * held inside the take before anything is removed: a wrong path here deletes someone's files.
 */
function emptyExhibits(takeDir: string): string {
  const dir = path.resolve(takeDir, FILES.exhibits)
  if (path.dirname(dir) !== path.resolve(takeDir)) throw new Error(`refusing to empty ${dir}`)
  fs.rmSync(dir, { recursive: true, force: true })
  fs.mkdirSync(dir)
  return dir
}

function nextRun(takeDir: string): number {
  const ns = foldersIn(path.join(takeDir, FILES.runs))
    .filter((n) => /^\d+$/.test(n))
    .map(Number)
  return Math.max(0, ...ns) + 1
}

export function runTake(options: RunOptions): Promise<RunResult> {
  const { root, at, argv } = options
  const [cmd, ...args] = argv
  if (cmd === undefined) throw new UsageError('nothing to run: put the command after --')
  const takeDir = path.join(experimentsDir(root), at.experiment, at.phase, at.take)
  if (!fs.existsSync(path.join(takeDir, FILES.take))) {
    throw new UsageError(
      `no take ${at.experiment}/${at.phase}/${at.take} — \`stillroom take\` makes one`,
    )
  }
  // Before the dirty check: an experiment written by hand, never through `take`, would
  // otherwise make every run's tree dirty with its own files.
  ensureIgnored(root)
  const exhibits = emptyExhibits(takeDir)
  const n = nextRun(takeDir)
  const dir = path.join(takeDir, FILES.runs, String(n))
  fs.mkdirSync(dir, { recursive: true })
  const commit = git(root, ['rev-parse', 'HEAD'])
  const record: RunFile = {
    command: argv.map(quoted).join(' '),
    commit,
    // `.experiments/` ignores itself, so the run's own files never make the tree dirty.
    dirty: commit === null ? null : git(root, ['status', '--porcelain']) !== '',
    started: new Date().toISOString(),
    finished: null,
    exit: null,
    signal: null,
  }
  const write = (r: RunFile): void =>
    fs.writeFileSync(path.join(dir, FILES.run), `${JSON.stringify(r, null, 2)}\n`)
  write(record)
  const env = {
    ...process.env,
    STILLROOM_TAKE: takeDir,
    STILLROOM_INPUTS: path.join(takeDir, FILES.inputs),
    STILLROOM_EXHIBITS: exhibits,
    PYTHONUNBUFFERED: '1',
  }
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd: root, env, stdio: ['inherit', 'pipe', 'pipe'] })
    const out = fs.createWriteStream(path.join(dir, FILES.stdout))
    const err = fs.createWriteStream(path.join(dir, FILES.stderr))
    child.stdout.on('data', (chunk: Buffer) => {
      out.write(chunk)
      options.stdout.write(chunk)
    })
    child.stderr.on('data', (chunk: Buffer) => {
      err.write(chunk)
      options.stderr.write(chunk)
    })
    const forward = (signal: NodeJS.Signals): void => {
      if (child.exitCode === null) child.kill(signal)
    }
    process.on('SIGINT', forward)
    process.on('SIGTERM', forward)
    const finish = (exit: number | null, signal: string | null): void => {
      process.off('SIGINT', forward)
      process.off('SIGTERM', forward)
      const done = { ...record, finished: new Date().toISOString(), exit, signal }
      write(done)
      let open = 2
      const closed = (): void => {
        if (--open === 0) resolve({ n, dir, record: done })
      }
      out.end(closed)
      err.end(closed)
    }
    // A command that cannot start (not found, not executable) is a run that failed, kept.
    child.on('error', (e) => {
      err.write(`stillroom: ${e.message}\n`)
      options.stderr.write(`stillroom: could not start ${cmd}: ${e.message}\n`)
    })
    child.on('close', (code, signal) => finish(code, signal))
  })
}
