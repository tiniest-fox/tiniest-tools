import fs from 'node:fs'
import path from 'node:path'
import { isObject } from '@tiniestfox/kit/json'
import { portFor } from './port.ts'

/**
 * Finding the gallery that is already running, so a second one is not started.
 *
 * `atelier dev` gets run by the user and kept around; the agent tends to start
 * one too. Until this existed the second one simply *worked* — `server.strictPort`
 * is false, so it took the next port and printed a banner as confident as the
 * first one's, and nothing in either process knew the other existed. Two complete
 * galleries over the same directory, and no way to tell which one a URL meant.
 *
 * `atelier read` has a second reason to want this. Getting a page open costs about
 * 700 ms of fixed overhead — Vite import, Playwright import, boot, first
 * transform — which is noise for a command you run deliberately and is the
 * difference between a habit and a chore for one meant to be reached for
 * constantly.
 *
 * `atelier shot` deliberately does *not* use this. See the comment at its
 * `startServer` call: it is the only guard on the shipped examples, and a
 * long-lived server can serve a stale module where a fresh one cannot.
 */
const RECORD = 'server.json'

const recordPath = (dir: string): string => path.join(dir, '.cache', RECORD)

/**
 * Note the record down for the next process. Best-effort: a gallery that cannot
 * write this still works, it is just not findable, and failing to start `dev`
 * over a cache file would be a worse trade than the one being made here.
 */
export function noteRunning(dir: string, port: number): void {
  try {
    fs.mkdirSync(path.dirname(recordPath(dir)), { recursive: true })
    fs.writeFileSync(recordPath(dir), JSON.stringify({ port, pid: process.pid }) + '\n')
  } catch {
    // Not findable is survivable; not starting is not.
  }
}

export function clearRunning(dir: string): void {
  try {
    fs.rmSync(recordPath(dir), { force: true })
  } catch {
    // Same trade as above, on the way out.
  }
}

/**
 * The URL of a live gallery serving *this* directory, or null.
 *
 * **The record is a hint and never truth.** A crash strands it and the OS reuses
 * ports freely, so liveness alone is not enough — attaching to another repo's
 * gallery and reading its designs is far worse than any boot cost, and it is
 * exactly the silent-failure class: everything works, the answers come back, and
 * they are about the wrong thing. So the probe confirms *identity*, by asking the
 * server which directory it serves and comparing.
 *
 * **`localhost`, never `127.0.0.1`.** Vite is not configured with a host, so it
 * binds whatever the name resolves to — here, the IPv6 loopback alone, where
 * `http://[::1]:4321` answers 200 and `http://127.0.0.1:4321` is refused outright.
 * Browsers paper over this invisibly, which is why nothing has ever noticed. A
 * probe written against the IPv4 literal would conclude "nothing is running" every
 * single time, and this whole mechanism would silently do nothing while appearing
 * to work.
 */
export async function findRunning(dir: string): Promise<string | null> {
  const noted = portFrom(recordPath(dir))
  if (noted !== null) {
    const found = await probe(noted, dir)
    if (found !== null) return found
  }

  /*
   * No record, or one that led nowhere — ask this checkout's own port anyway.
   *
   * Only worth doing since the port became a property of the checkout. A gallery
   * that crashed hard left its record behind and its port occupied, and `dev`
   * would then boot a second one *next door* to it; now the obvious place to look
   * is somewhere the answer can actually be. Costs nothing when nothing is there:
   * a closed port refuses immediately rather than waiting out the timeout.
   *
   * Still the same probe, so a collision — another checkout that happens to hash
   * here — is rejected on identity rather than attached to.
   */
  const pinned = portFor(dir)
  return pinned === noted ? null : probe(pinned, dir)
}

async function probe(port: number, dir: string): Promise<string | null> {
  const url = `http://localhost:${port}`
  // Short: this is on the critical path of a command whose whole argument is that
  // it is cheap, and a stranded record pointing at something that is listening but
  // not answering must not cost more than the boot it was trying to save.
  const signal = AbortSignal.timeout(500)
  const answer: unknown = await fetch(`${url}/__atelier/whoami`, { signal })
    .then((res) => (res.ok ? res.json() : null))
    .catch(() => null)

  if (!isObject(answer) || answer['atelier'] !== true) return null
  // `fs.realpathSync` on both sides, because a repo reached through a symlink
  // would otherwise fail to match itself.
  return sameDir(answer['dir'], dir) ? url : null
}

function portFrom(file: string): number | null {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (!isObject(parsed)) return null
    const port = parsed['port']
    return typeof port === 'number' && port > 0 ? port : null
  } catch {
    // No record, or one written by a version that wrote something else.
    return null
  }
}

function sameDir(theirs: unknown, ours: string): boolean {
  if (typeof theirs !== 'string') return false
  try {
    return fs.realpathSync(theirs) === fs.realpathSync(ours)
  } catch {
    return false
  }
}
