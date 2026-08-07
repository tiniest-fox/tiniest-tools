import { exported } from './exported'
import { isRecord } from './json'

/**
 * The other checkouts of this repository, as the chrome sees them.
 *
 * **One gallery per checkout, and the switcher navigates between them.** A design
 * that imports the branch's own components only renders truthfully under a server
 * booted in that branch's worktree — the aliases, the Tailwind sources and the
 * bare-specifier fallback are all derived from one checkout — so switching means
 * leaving this origin for another one rather than loading anything in here. See
 * `src/lib/worktrees.ts` for the half that knows why.
 */
export type Worktree = {
  /** The checkout's root. Also the handle `open` takes — the server validates it. */
  root: string
  /** The branch checked out there, or a short sha when detached. */
  branch: string
  /** True for the checkout this gallery is serving. */
  current: boolean
  /**
   * The gallery serving it, or null for one that is not running.
   *
   * Always null for `current`, whose URL is `location.origin` and does not need
   * asking for. Stale the moment it arrives — a gallery can be started or
   * stopped in a terminal — and that is affordable because it only ever changes
   * what the row *says*: `open` re-checks on the server, so a stale "start"
   * attaches to what is already there rather than duplicating it.
   */
  url: string | null
}

function parse(raw: unknown): Worktree[] {
  if (!isRecord(raw)) return []
  const list = raw['worktrees']
  if (!Array.isArray(list)) return []

  return list.flatMap((entry: unknown) => {
    if (!isRecord(entry)) return []
    const root = entry['root']
    const branch = entry['branch']
    if (typeof root !== 'string' || typeof branch !== 'string') return []
    const url = entry['url']
    return [
      {
        root,
        branch,
        current: entry['current'] === true,
        url: typeof url === 'string' ? url : null,
      },
    ]
  })
}

/**
 * Every checkout worth going to, freshly probed. An empty list on any failure,
 * which the cell reads as "nothing to switch between" and hides itself over.
 *
 * The server decides which those are — a checkout repeating main's designs
 * unchanged never arrives here — so this list is short by construction and the
 * chrome does no filtering of its own.
 *
 * An export has no server to ask — and holds one round of one checkout, so there
 * would be nothing to answer.
 */
export async function fetchWorktrees(): Promise<Worktree[]> {
  if (exported !== null) return []
  return fetch('/__atelier/worktrees')
    .then((res) => (res.ok ? (res.json() as Promise<unknown>) : null))
    .then(parse)
    .catch(() => [])
}

/**
 * The URL of that checkout's gallery, starting one if it has none.
 *
 * Rejects with what the server said rather than a generic failure: the two ways
 * this goes wrong — no `.atelier` there, or a child that died on the way up —
 * are both things the message can name and the caller cannot guess.
 */
export async function openWorktree(root: string): Promise<string> {
  const answer: unknown = await fetch('/__atelier/open', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ root }),
  }).then((res) => res.json())

  if (!isRecord(answer)) throw new Error('the gallery answered with something unreadable')
  const url = answer['url']
  if (answer['ok'] !== true || typeof url !== 'string') {
    const said = answer['error']
    throw new Error(typeof said === 'string' ? said : 'could not open that worktree')
  }
  return url
}
