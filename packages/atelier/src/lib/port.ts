import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

/**
 * The port a checkout's gallery lives on, derived from where that checkout is.
 *
 * Before this, every gallery asked for 4321 and `strictPort` is false, so the
 * order you started them in decided who got it. Two checkouts open — the repo and
 * a worktree, or two repos — and the answer to "which one is on 4321" changed
 * every time either was restarted. Nothing was broken by that; it just meant the
 * port carried no information, so a URL had to be read off a banner or a record
 * rather than known.
 *
 * Deriving it from the path makes the port a *property of the checkout* instead
 * of a property of the boot order: this repo is on the same port tomorrow, whether
 * or not the worktree beside it happens to be running, and starting them in the
 * other order changes nothing.
 *
 * **The whole realpath, not the directory's name.** The name is what you would
 * pick if you wanted to guess the port by eye, and this deliberately gives that
 * up: two clones of the same repo in different places are the case the pinning
 * exists for, and they share a basename. `realpath` so a checkout reached through
 * a symlink hashes to the same port as itself — the same reason `findRunning`
 * compares realpaths before believing a record.
 *
 * A hash means collisions, and they are survivable rather than prevented. Two
 * checkouts landing on one port is a one-in-`SPAN` event, and when it happens the
 * second one bumps to the next free port exactly as it always did — the identity
 * probe in `running.ts` is what stops it attaching to the wrong gallery, not the
 * arithmetic here.
 */
const BASE = 4321
/**
 * Wide enough that a handful of checkouts rarely collide, narrow enough that
 * every atelier is inside one recognisable band starting at the port this tool
 * has always used.
 */
const SPAN = 100

/** The port `atelier dev` asks for when serving this `.atelier` directory. */
export function portFor(dir: string): number {
  const digest = crypto.createHash('sha256').update(identity(dir)).digest()
  return BASE + (digest.readUInt16BE(0) % SPAN)
}

/**
 * The checkout, as a string to hash. The host root rather than the `.atelier`
 * directory inside it, because that is the thing a person names.
 */
function identity(dir: string): string {
  const root = path.dirname(path.resolve(dir))
  try {
    return fs.realpathSync(root)
  } catch {
    // Not there yet, or unreadable. The resolved path is still stable, which is
    // all this needs; it just will not agree with the same directory reached
    // through a symlink.
    return root
  }
}
