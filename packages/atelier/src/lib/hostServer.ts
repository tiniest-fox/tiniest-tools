/**
 * The host server behind a `RemoteComponent`: found if it is running, started if
 * it is not, and stopped on the way out when this process was the one to start it.
 *
 * One function, because every command that renders needs the same three things
 * and none of them should have to know how a Rails process is brought up. The
 * dev server calls it as it boots and the forwarding route waits on `up`; a
 * command that photographs or checks waits on `up` before it opens a page, so a
 * slow boot does not eat the frame's ready timeout; an export calls it around
 * its capture pass. A repo with no `remoteComponent` gets a server that is up
 * already and stops nothing.
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { Socket } from 'node:net'
import { readUserConfig, type RemoteComponentConfig } from './hostConfig.ts'
import { hostRoot } from './paths.ts'

/**
 * How the host came to be up, for the one caller that says so out loud. `reused`
 * is something already answering at `url`; `started` is `command` run here;
 * `unreachable` is nothing answering and no command to run, which is not an error
 * at this level — a design that never renders a `RemoteComponent` is unaffected,
 * and one that does fails inside the frame, naming the URL, where `check` and
 * `shot` already report a render failure.
 */
export type HostStatus = 'none' | 'reused' | 'started' | 'unreachable'

export type HostServer = {
  /** Settles when the host answers, or when there is nothing more to wait for. */
  up: Promise<HostStatus>
  /** Kills the process this started, if it started one. Safe to call twice, or never. */
  stop: () => void
}

/** One probe. A server that is up answers well inside this; a closed port refuses at once. */
const PROBE_MS = 1000
const POLL_MS = 250
/** A Rails app on a cold cache takes tens of seconds; a minute is past any honest boot. */
const BOOT_MS = 60_000
/** Enough of the command's output to say why it died, and no more. */
const TAIL_LINES = 20

const nothing = (): void => {}

export function hostServer(dir: string): HostServer {
  const config = readUserConfig(dir).remoteComponent
  if (config === null) return { up: Promise.resolve('none'), stop: nothing }

  let child: ChildProcess | null = null
  let stopped = false
  let release = nothing

  const stop = (): void => {
    stopped = true
    release()
    release = nothing
    if (child !== null) killGroup(child)
  }

  const up = bring(config, hostRoot(dir), {
    halted: () => stopped,
    spawned: (started) => {
      child = started
      release = untilExit(stop)
    },
  })
  // `dev` does not wait on this, and a rejection nobody is listening to takes
  // the whole process down. The caller's own `await` still sees the rejection.
  up.catch(() => {})

  return { up, stop }
}

type Watch = { halted: () => boolean; spawned: (child: ChildProcess) => void }

async function bring(
  config: RemoteComponentConfig,
  cwd: string,
  watch: Watch,
): Promise<HostStatus> {
  if (await answers(config.url)) return 'reused'
  if (config.command === null) return 'unreachable'
  if (watch.halted()) throw new Error(`stopped before ${config.url} answered`)

  /*
   * Its own process group, and through a shell. `bin/rails s` and `bin/dev` fork
   * — a shell, then Ruby, then Puma — and killing the parent alone leaves the
   * port and `tmp/pids/server.pid` held by an orphan every later boot trips
   * over. A group can be signalled as one. `detached` is what gives it one on
   * POSIX; on Windows it opens a console instead, so the plain kill is used there.
   */
  const child = spawn(config.command, {
    cwd,
    shell: true,
    detached: process.platform !== 'win32',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  // Neither the child nor its pipes may hold this process open: a command that
  // has finished exits, and `stop` on the way out is what ends the child.
  child.unref()
  // Typed as plain streams; at runtime a pipe is a socket, and it is the socket
  // that holds a reference.
  for (const pipe of [child.stdout, child.stderr]) if (pipe instanceof Socket) pipe.unref()
  watch.spawned(child)

  const tail = tailOf(child)
  const gone = ended(child)
  const deadline = Date.now() + BOOT_MS

  for (;;) {
    // oxlint-disable-next-line eslint/no-await-in-loop
    if (await answers(config.url)) return 'started'
    // oxlint-disable-next-line eslint/no-await-in-loop
    const next = await Promise.race([gone, tick()])
    if (next !== 'tick') {
      // One more look before blaming the command: a second `atelier` racing this
      // one may have brought the same server up, and the loser's port clash is
      // then not a failure.
      // oxlint-disable-next-line eslint/no-await-in-loop
      if (await answers(config.url)) return 'reused'
      throw new Error(
        `\`${config.command}\` ${next} before ${config.url} answered\n${tail()}`.trimEnd(),
      )
    }
    if (Date.now() > deadline) {
      throw new Error(
        `\`${config.command}\` is running but ${config.url} has not answered in ${BOOT_MS / 1000} s\n${tail()}`.trimEnd(),
      )
    }
  }
}

/**
 * Any response at all is an answer — a 404 or a 405 on a POST-only endpoint says
 * the server is up as plainly as a 200 would. Only a refused or hung connection
 * is "nothing there". Redirects are not followed, so an app that bounces
 * unauthenticated requests to a login page still counts as up.
 */
async function answers(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(PROBE_MS) })
    await res.body?.cancel()
    return true
  } catch {
    return false
  }
}

const tick = (): Promise<'tick'> =>
  new Promise((resolve) => setTimeout(() => resolve('tick'), POLL_MS))

/** How the child stopped, in words that fit after the command's name. */
function ended(child: ChildProcess): Promise<string> {
  return new Promise((resolve) => {
    child.once('exit', (code, signal) => {
      resolve(signal !== null ? `was killed by ${signal}` : `exited with ${code ?? 'no code'}`)
    })
    // `spawn` failing outright — no shell to run — is an `error`, not an `exit`.
    child.once('error', (err) => resolve(`could not start: ${err.message}`))
  })
}

/** The command's last lines, kept only to explain a boot that did not happen. */
function tailOf(child: ChildProcess): () => string {
  const lines: string[] = []
  const keep = (chunk: Buffer): void => {
    for (const line of chunk.toString().split('\n')) {
      if (line.trim() !== '') lines.push(line)
    }
    while (lines.length > TAIL_LINES) lines.shift()
  }
  child.stdout?.on('data', keep)
  child.stderr?.on('data', keep)
  return () => lines.map((line) => `    ${line}`).join('\n')
}

/**
 * The group, not the shell. `child` is the shell the command ran in, and a shell
 * that has exited says nothing about what it left behind — `bin/rails s` that
 * failed after forking Puma, or a `&` in the command — so the group is signalled
 * whenever its id is known. A group with nobody left in it refuses the signal,
 * and the catch absorbs that. Windows has no group to reach, so there the shell
 * is all that can be killed and a shell already gone is left alone.
 */
function killGroup(child: ChildProcess): void {
  if (child.pid === undefined) return
  try {
    if (process.platform === 'win32') {
      if (child.exitCode === null && child.signalCode === null) child.kill()
    } else {
      process.kill(-child.pid, 'SIGTERM')
    }
  } catch {
    // Already gone, which is the outcome wanted.
  }
}

/** The signals that end this process without an `exit` event, and the code a shell reports for each. */
const SIGNALS: Record<'SIGHUP' | 'SIGINT' | 'SIGTERM', number> = {
  SIGHUP: 129,
  SIGINT: 130,
  SIGTERM: 143,
}
const HANDLED: (keyof typeof SIGNALS)[] = ['SIGHUP', 'SIGINT', 'SIGTERM']

/**
 * Whatever ends this process ends the child. `exit` covers a normal return and a
 * crash; the signals cover Ctrl-C, a `kill`, and the terminal closing, each of
 * which Node would otherwise answer by dying without emitting `exit`. The hangup
 * matters because the child is detached: `setsid` took it out of the terminal's
 * session, so the terminal that hangs up on `atelier dev` never reaches it, and
 * only this process can pass the hangup on. Attaching a signal listener also
 * suppresses Node's default, so when this is the only listener it has to do the
 * dying itself; when a command has its own — `dev` closes its browser and
 * servers first — that handler decides how the process ends, and the child is
 * already down by the time it runs. Returns the hand that takes the listeners
 * off again, so a process that starts several servers does not accumulate them.
 */
function untilExit(stop: () => void): () => void {
  const onExit = (): void => stop()
  const onSignal = (signal: keyof typeof SIGNALS): void => {
    const alone = process.listenerCount(signal) === 1
    stop()
    if (alone) process.exit(SIGNALS[signal])
  }
  const listeners = HANDLED.map((signal) => {
    const listener = (): void => onSignal(signal)
    process.on(signal, listener)
    return () => process.off(signal, listener)
  })
  process.on('exit', onExit)
  return () => {
    process.off('exit', onExit)
    for (const off of listeners) off()
  }
}
