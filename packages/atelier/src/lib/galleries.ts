/**
 * Starting a gallery for another checkout, and owning it afterwards.
 *
 * The counterpart to `running.ts`: that file finds a gallery, this one makes
 * sure there is one to find. Only `atelier dev` wires this up, because it is the
 * only command that stays alive long enough to be responsible for a child.
 *
 * **Attaching is tried first, and that is what keeps this honest.** A gallery the
 * user started in a terminal is theirs — it is reused, never duplicated, and
 * never killed here. `findRunning` confirms identity before we believe a record,
 * so "already up" cannot quietly mean another repository's server.
 *
 * `notes/2026-08/who-owns-the-server.md` argued against a shared server and for
 * an idempotent `dev`, on the grounds that a second server is nearly free and the
 * real cost was not knowing which URL meant what. Nothing here contradicts that:
 * every gallery is still one process over one `.atelier`, still findable by the
 * same record, still idempotent. What is new is only who can press start.
 */
import { spawn, type ChildProcess } from 'node:child_process'
import path from 'node:path'
import { DIR, PKG_ROOT } from './paths.ts'
import { findRunning } from './running.ts'

/** The CLI this process is, run again somewhere else. */
const BIN = path.join(PKG_ROOT, 'bin', 'atelier.ts')

/**
 * Generous, because the wait is only ever paid on the failure path — a child
 * that is going to work has written its record within a second or two, and the
 * poll returns the moment it does.
 */
const START_TIMEOUT = 30_000
const POLL = 150
/** Enough of the child's stderr to say why it died, and not enough to fill a log. */
const KEEP_STDERR = 2000

const delay = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms))

const because = (noise: string): string => (noise.trim() === '' ? '' : `\n${noise.trim()}`)

export type Galleries = {
  /** The URL of the gallery for this checkout, starting one if there is none. */
  open: (root: string) => Promise<string>
  /** Stop the ones this process started. Anything it attached to is left alone. */
  closeAll: () => void
}

export function galleries(log: (line: string) => void): Galleries {
  /** Only what we spawned — the thing we are allowed to kill. */
  const started = new Map<string, ChildProcess>()
  /** One start per checkout, however many times the switcher is clicked. */
  const pending = new Map<string, Promise<string>>()

  async function start(root: string, dir: string): Promise<string> {
    log(`  starting a gallery for ${root}`)

    // `execArgv` goes through so the child runs the way this process was run —
    // same Node, same flags, same entry. Not detached: at a terminal, Ctrl-C
    // reaches the whole process group and the child runs its own shutdown.
    const child = spawn(process.execPath, [...process.execArgv, BIN, 'dev'], {
      cwd: root,
      stdio: ['ignore', 'ignore', 'pipe'],
    })
    started.set(root, child)

    // Drained, not just captured: an unread pipe fills and blocks the child.
    let noise = ''
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk: string) => {
      noise = (noise + chunk).slice(-KEEP_STDERR)
    })

    /*
     * The child dying, as something to wait on rather than a flag to poll.
     *
     * A rejected promise carries the reason with it, which a boolean cannot, and
     * it covers the second way this goes wrong: spawn itself failing — no Node at
     * that path, no permission — arrives as an `error` event, and an unhandled
     * one throws out of the event loop and takes this server down with it.
     *
     * The bare `catch` is what makes that safe. It marks the rejection observed,
     * so a start that succeeds before the child is ever waited on does not leave
     * an unhandled rejection behind; the `race` below still sees the rejection.
     */
    const ended = new Promise<never>((_, fail) => {
      child.on('exit', () =>
        fail(new Error(`the gallery for ${root} exited before it listened${because(noise)}`)),
      )
      child.on('error', (err) =>
        fail(new Error(`the gallery for ${root} could not be started — ${err.message}`)),
      )
    })
    ended.catch(() => {})

    const deadline = Date.now() + START_TIMEOUT
    for (;;) {
      // Asked before the child's death is, and the order is the point: `dev` is
      // idempotent, so a child that found a gallery already up prints its URL and
      // exits successfully. Reading the exit first would call that a failure.
      // oxlint-disable-next-line eslint/no-await-in-loop -- polling for the child's record
      const url = await findRunning(dir)
      if (url !== null) {
        log(`  gallery for ${root} at ${url}`)
        return url
      }
      if (Date.now() > deadline) {
        child.kill()
        throw new Error(`the gallery for ${root} did not start in 30s${because(noise)}`)
      }
      // oxlint-disable-next-line eslint/no-await-in-loop -- see above
      await Promise.race([delay(POLL), ended])
    }
  }

  return {
    async open(root) {
      const dir = path.join(root, DIR)

      // Someone else's gallery, or one of ours from earlier. Either way it is the
      // answer, and starting a second over the same directory is the thing
      // `who-owns-the-server.md` exists to prevent.
      const already = await findRunning(dir)
      if (already !== null) return already

      const inflight = pending.get(root)
      if (inflight !== undefined) return inflight

      const promise = start(root, dir).finally(() => pending.delete(root))
      pending.set(root, promise)
      return promise
    },

    closeAll() {
      for (const child of started.values()) child.kill()
      started.clear()
    },
  }
}
