import { exported } from './exported'
import { isObject } from '@tiniestfox/kit/json'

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
  /** The checkout's root. Also what `openHref` names — the server validates it. */
  root: string
  /** The branch checked out there, or a short sha when detached. */
  branch: string
  /** True for the checkout this gallery is serving. */
  current: boolean
  /**
   * How many files are in that checkout's `.atelier/proof/`.
   *
   * Not decoration: holding any is one of the two reasons a checkout is on this
   * list at all — see `switchable` in `src/lib/worktrees.ts` — so a row with
   * proofs and no round differences is a row that would otherwise have looked
   * unexplained. It is marked for that reason rather than counted for interest.
   */
  proofs: number
  /**
   * The gallery serving it, or null for one that is not running.
   *
   * Always null for `current`, whose URL is `location.origin` and does not need
   * asking for. Stale the moment it arrives — a gallery can be started or
   * stopped in a terminal — and that is affordable because it only ever changes
   * what the row *says*, never where it goes: the row links to `openHref`, and
   * the server behind that re-checks, so a stale "start" attaches to what is
   * already there and a stale "live" is not a link to a port nobody is on.
   */
  url: string | null
}

function parse(raw: unknown): Worktree[] {
  if (!isObject(raw)) return []
  const list = raw['worktrees']
  if (!Array.isArray(list)) return []

  return list.flatMap((entry: unknown) => {
    if (!isObject(entry)) return []
    const root = entry['root']
    const branch = entry['branch']
    if (typeof root !== 'string' || typeof branch !== 'string') return []
    const url = entry['url']
    const proofs = entry['proofs']
    return [
      {
        root,
        branch,
        current: entry['current'] === true,
        // Zero for anything that is not a number, including a server older than
        // this field: a missing count reads as "no proofs", which is the answer
        // that draws nothing rather than the one that draws a wrong mark.
        proofs: typeof proofs === 'number' && Number.isFinite(proofs) ? proofs : 0,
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
 * The address a checkout's row links to: this gallery's own route, which attaches
 * to that checkout's gallery or starts one and then redirects.
 *
 * Never the other gallery's URL, even when `url` says it is up. This list is
 * allowed to be stale, and a stale URL in an `href` is a link to a dead port —
 * where a stale word beside it is only briefly wrong. The route re-checks at
 * the moment of the click, which is the only moment that matters.
 */
export function openHref(root: string): string {
  return `/__atelier/open?root=${encodeURIComponent(root)}`
}
